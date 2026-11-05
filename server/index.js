import "dotenv/config";
import express from "express";
import { GoogleGenAI } from "@google/genai";
import { geminiModels, geminiAvailable, provider, hasKey, ollamaModels } from "./llm.js";
import { startTelegramBot } from "./telegram.js";
import { createCameraApp } from "./camera.js";
import { photosEnabled, publicUrl } from "./photo.js";
import { ensureSeed } from "./seed.js";
import { login, logout, tokenFrom, optionalAuth, issueTicket, redeemTicket } from "./auth.js";
import { canWatch, withPermissions, PERMISSIONS } from "./permissions.js";
import { subscribe } from "./events.js";
import { auditEvent } from "./db.js";
import { citizenRoutes } from "./citizenRoutes.js";
import { problemRoutes } from "./problemRoutes.js";
import { actionRoutes } from "./actionRoutes.js";

const app = express();
app.set("trust proxy", "loopback");
app.use(express.json({ limit: "1mb" }));
app.use("/api", optionalAuth);

const PORTAL_ORIGINS = new Set(
  (process.env.PORTAL_ORIGIN || "")
    .split(",").map((s) => s.trim()).filter(Boolean)
);
const isLocalOrigin = (o) => /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(o);
app.use("/api", (req, res, next) => {
  const o = req.headers.origin;
  if (o && (PORTAL_ORIGINS.has(o) || isLocalOrigin(o))) {
    res.setHeader("access-control-allow-origin", o);
    res.setHeader("access-control-allow-headers", "content-type, authorization");
    res.setHeader("access-control-allow-methods", "GET,POST,DELETE,OPTIONS");
    res.setHeader("vary", "origin");
  }
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

const buckets = new Map();
app.use("/api", (req, res, next) => {
  const key = req.ip + " " + req.path;
  const now = Date.now();
  let b = buckets.get(key);
  if (!b || now > b.reset) { b = { n: 0, reset: now + 60_000 }; buckets.set(key, b); }
  if (++b.n > 60) return res.status(429).json({ error: "too_many_requests" });
  next();
});

const SIGNED_IN = Object.assign((req, res, next) => (req.user ? next() : res.status(401).json({ error: req.authError ?? "sign_in_required" })), { guard: "signed-in" });

const ai = process.env.GEMINI_API_KEY ? new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY }) : null;

app.get("/api/health", async (_req, res) => {
  const info = { ok: true, provider: provider(), hasKey: hasKey() };
  if (provider() === "ollama") {
    info.model = process.env.OLLAMA_MODEL || null;
    info.installedModels = await ollamaModels();
  }
  if (provider() === "gemini") {
    info.model = geminiModels();
    if (info.hasKey) info.availableModels = await geminiAvailable();
  }
  if (provider() === "openrouter") {
    info.model = process.env.OPENROUTER_MODEL || "openrouter/auto";
  }
  res.json(info);
});

const loginFails = new Map();
app.post("/api/login", async (req, res) => {
  const name = String(req.body?.username ?? "").trim().toLowerCase();
  const keys = [[`${req.ip}|${name}`, 5, 5 * 60_000], [`*|${name}`, 10, 15 * 60_000]];
  const now = Date.now();
  for (const [key, max] of keys) {
    const rec = loginFails.get(key);
    if (rec && rec.n >= max && now < rec.until) {
      await auditEvent("login.blocked", name || "(blank)", "session", { ip: req.ip });
      return res.status(429).json({ error: "too_many_attempts", retryAfterSec: Math.ceil((rec.until - now) / 1000) });
    }
  }
  const out = await login(name, req.body?.pin, req.ip);
  if (!out) {
    for (const [key, , windowMs] of keys) {
      const rec = loginFails.get(key);
      const cur = rec && now < rec.until ? rec : { n: 0, until: now + windowMs };
      cur.n++;
      loginFails.set(key, cur);
    }
    return res.status(401).json({ error: "bad_credentials" });
  }
  for (const [key] of keys) loginFails.delete(key);
  res.json({ ...out, user: withPermissions(out.user) });
});

app.post("/api/logout", async (req, res) => {
  await logout(tokenFrom(req));
  res.json({ ok: true });
});

app.get("/api/me", async (req, res) => {
  if (!req.user && tokenFrom(req)) return res.status(401).json({ error: req.authError });
  res.json({ user: withPermissions(req.user) });
});

app.post("/api/stream-ticket", SIGNED_IN, async (req, res) => {
  const audience = String(req.body?.audience ?? "");
  if (!canWatch(req.user, audience)) return res.status(403).json({ error: "forbidden" });
  if (audience === "all") await auditEvent("stream.all_opened", req.user.username, "all-events feed");
  res.json({ ticket: issueTicket(req.user, audience) });
});

app.get("/api/stream", async (req, res) => {
  const t = typeof req.query.ticket === "string" ? await redeemTicket(req.query.ticket) : null;
  if (!t) return res.status(401).json({ error: "sign_in_required" });
  subscribe(req, res, t.audience);
});

app.get("/api/permissions", (_req, res) => {
  res.json({ permissions: PERMISSIONS });
});

app.use(citizenRoutes);
app.use(problemRoutes);
app.use(actionRoutes);

export { app };

const port = process.env.PORT || 8787;
if (!process.env.VITEST) ensureSeed().then(({ stations, users }) => {
  app.listen(port, () => {
    console.log(`UGAT API on http://localhost:${port} (provider ${provider()}, key ${hasKey() ? "found" : "missing"})`);
    console.log(`Phase 2: ${stations.length} stations, ${users.length} staff accounts (sign-in PIN: DEMO_PIN or "ugat-demo")`);
    if (process.env.TELEGRAM_BOT_TOKEN) startTelegramBot();
    else console.log("No TELEGRAM_BOT_TOKEN in .env; Telegram intake is off (see README).");
  });
});

const publicPort = Number(process.env.PUBLIC_PORT) || 8788;
if (process.env.TELEGRAM_BOT_TOKEN && !process.env.VITEST) {
  createCameraApp().listen(publicPort, () => {
    if (photosEnabled()) console.log(`Camera page on http://localhost:${publicPort}/camera, public at ${publicUrl()}/camera`);
    else console.log(`Camera page on http://localhost:${publicPort}. Set PUBLIC_URL to your https tunnel link to turn on Telegram photos (see README).`);
  });
}
