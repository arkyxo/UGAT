import { randomBytes } from "crypto";
import { userStore } from "./seed.js";
import { auditEvent, collection } from "./db.js";
import { digest, hashPin, isModernHash, verifyPin } from "./pin.js";
import { canWatch } from "./permissions.js";

export const SESSION_TTL = 12 * 60 * 60 * 1000;
export const IDLE_TTL = 2 * 60 * 60 * 1000;
export const TICKET_TTL = 60 * 1000;
const TOUCH_EVERY = 5 * 60 * 1000;

const sessions = collection("sessions", { nextId: 0, items: [] });
const tickets = new Map();

export function publicUser(u) {
  const { pin, pinHash, ...rest } = u;
  return rest;
}

export async function login(username, pin, ip = null) {
  const name = String(username ?? "").trim().toLowerCase();
  const u = (await userStore.all()).find((x) => x.username === name);
  if (!verifyPin(u, pin)) {
    await auditEvent("login.failed", name || "(blank)", "session", { ip, reason: u ? "wrong_pin" : "unknown_user" });
    return null;
  }
  if (!isModernHash(u.pinHash)) await userStore.update(u.id, { pinHash: hashPin(pin), pin: undefined });
  const token = randomBytes(32).toString("hex");
  const now = Date.now();
  await sessions.add({ tokenHash: digest(token), userId: u.id, created: now, seen: now });
  await auditEvent("login", u.username, "session", { role: u.role, ip });
  return { token, user: publicUser(u), expiresAt: new Date(now + SESSION_TTL).toISOString() };
}

async function findSession(token) {
  if (!token) return null;
  const h = digest(token);
  return (await sessions.all()).find((s) => s.tokenHash === h) ?? null;
}

export async function sessionFor(token) {
  if (!token) return { error: "sign_in_required" };
  const s = await findSession(token);
  if (!s) return { error: "session_expired" };
  const now = Date.now();
  if (now - s.created > SESSION_TTL || now - s.seen > IDLE_TTL) {
    await sessions.remove(s.id);
    return { error: "session_expired" };
  }
  const u = await userStore.get(s.userId);
  if (!u) {
    await sessions.remove(s.id);
    return { error: "session_expired" };
  }
  if (now - s.seen > TOUCH_EVERY) await sessions.update(s.id, { seen: now });
  return { user: publicUser(u) };
}

export async function userForToken(token) {
  return (await sessionFor(token)).user ?? null;
}

export async function logout(token) {
  const s = await findSession(token);
  if (!s) return false;
  await sessions.remove(s.id);
  const u = await userStore.get(s.userId);
  await auditEvent("logout", u?.username ?? "unknown", "session");
  return true;
}

export function tokenFrom(req) {
  const h = req.headers.authorization;
  return h?.startsWith("Bearer ") ? h.slice(7).trim() || null : null;
}

export async function optionalAuth(req, _res, next) {
  const t = tokenFrom(req);
  req.user = null;
  req.authError = "sign_in_required";
  if (t) {
    const out = await sessionFor(t);
    req.user = out.user ?? null;
    req.authError = out.error ?? null;
  }
  next();
}

export const requireRole = (...roles) => async (req, res, next) => {
  if (req.user === undefined) await optionalAuth(req, res, () => {});
  if (!req.user) return res.status(401).json({ error: req.authError ?? "sign_in_required" });
  if (!roles.includes(req.user.role) && req.user.role !== "admin") return res.status(403).json({ error: "forbidden" });
  next();
};

export function issueTicket(u, audience) {
  const now = Date.now();
  for (const [k, v] of tickets) if (now > v.expires) tickets.delete(k);
  const ticket = randomBytes(24).toString("hex");
  tickets.set(ticket, { userId: u.id, audience, expires: now + TICKET_TTL });
  return ticket;
}

export async function redeemTicket(ticket) {
  const t = tickets.get(ticket);
  tickets.delete(ticket);
  if (!t || Date.now() > t.expires) return null;
  const u = await userStore.get(t.userId);
  return u && canWatch(u, t.audience) ? { user: publicUser(u), audience: t.audience } : null;
}
