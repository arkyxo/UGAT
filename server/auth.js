import { createHash, randomBytes, timingSafeEqual } from "crypto";
import { userStore } from "./seed.js";
import { auditEvent } from "./db.js";

const sessions = new Map();
const SESSION_TTL = 12 * 60 * 60 * 1000;

const pinDigest = (p) => createHash("sha256").update(String(p)).digest("hex");

const safePin = (a, b) => {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
};

export function publicUser(u) {
  const { pin, pinHash, ...rest } = u;
  return rest;
}

export async function login(username, pin) {
  const u = (await userStore.all()).find((x) => x.username === String(username ?? "").trim().toLowerCase());
  const ok = u && (u.pinHash ? safePin(u.pinHash, pinDigest(pin)) : safePin(u.pin, pin));
  if (!ok) return null;
  const token = randomBytes(24).toString("hex");
  sessions.set(token, { userId: u.id, created: Date.now() });
  await auditEvent("login", u.username, "session", { role: u.role });
  return { token, user: publicUser(u) };
}

export async function userForToken(token) {
  const s = sessions.get(token);
  if (!s) return null;
  if (Date.now() - s.created > SESSION_TTL) { sessions.delete(token); return null; }
  const u = await userStore.get(s.userId);
  return u ? publicUser(u) : null;
}

export function logout(token) {
  sessions.delete(token);
}

export function tokenFrom(req) {
  const h = req.headers.authorization;
  if (h?.startsWith("Bearer ")) return h.slice(7);
  return typeof req.query.token === "string" ? req.query.token : null;
}

export async function optionalAuth(req, _res, next) {
  const t = tokenFrom(req);
  if (t) req.user = await userForToken(t);
  next();
}

export const requireRole = (...roles) => async (req, res, next) => {
  const u = req.user ?? (await userForToken(tokenFrom(req)));
  if (!u) return res.status(401).json({ error: "sign_in_required" });
  if (!roles.includes(u.role) && u.role !== "admin") return res.status(403).json({ error: "forbidden" });
  req.user = u;
  next();
};
