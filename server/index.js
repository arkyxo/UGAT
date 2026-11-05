import "dotenv/config";
import express from "express";
import { GoogleGenAI } from "@google/genai";
import { callModel, NoKeyError, BusyError, OllamaDownError, ModelMissingError, BadKeyError, TimeoutError2, geminiModels, geminiAvailable, parseLabels, provider, hasKey, ollamaModels } from "./llm.js";
import { labelPrompt, explainPrompt, askPrompt, suggestPrompt } from "./prompts.js";
import { inboxItems, markResolved, clearItems, setConfirmed } from "./store.js";
import { ingestReport } from "./intake.js";
import { startTelegramBot, botInfo } from "./telegram.js";
import { createCameraApp } from "./camera.js";
import { photosEnabled, publicUrl, readPhotoFile, clearPhotoFiles } from "./photo.js";
import { ensureSeed } from "./seed.js";
import { login, logout, tokenFrom, optionalAuth, requireRole, userForToken } from "./auth.js";
import { subscribe, publish } from "./events.js";
import { audit, auditEvent } from "./db.js";
import { listStations, setStationActive } from "./stations.js";
import {
  incidentsFor, getIncident, createIncident, confirmIncident, rejectIncident,
  dispatchTo, reassignIncident, stationAction, addNote, stationView,
} from "./emergency.js";
import { createEscalation, escalationsFor, getEscalation, updateEscalation } from "./escalation.js";

const app = express();
app.use(express.json({ limit: "1mb" }));
app.use(optionalAuth);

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

const ai = process.env.GEMINI_API_KEY ? new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY }) : null;

const wrap = (fn) => async (req, res) => {
  try {
    res.json(await fn(req.body));
  } catch (e) {
    if (e instanceof NoKeyError) return res.status(503).json({ error: "no_api_key" });
    if (e instanceof BadKeyError) return res.status(503).json({ error: "bad_key" });
    if (e instanceof TimeoutError2) return res.status(503).json({ error: "model_timeout" });
    if (e instanceof OllamaDownError) return res.status(503).json({ error: "ollama_down" });
    if (e instanceof ModelMissingError) return res.status(503).json({ error: "model_missing" });
    if (e instanceof BusyError) return res.status(503).json({ error: "model_busy" });
    console.error(e.message);
    res.status(500).json({ error: "model_failed", detail: e.message });
  }
};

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

app.post("/api/label", wrap(async ({ categories, reports }) => {
  const local = provider() === "ollama";
  const size = local ? 12 : 50;
  const batches = [];
  for (let i = 0; i < Math.min(reports.length, 500); i += size) batches.push(reports.slice(i, i + size));
  const parallel = local ? 1 : 4;
  const results = [];
  for (let i = 0; i < batches.length; i += parallel) {
    const texts = await Promise.all(batches.slice(i, i + parallel).map((b) => callModel(labelPrompt(categories, b, local), 4000)));
    results.push(...texts.flatMap(parseLabels));
  }
  return { labels: results };
}));

app.post("/api/explain", wrap(async (body) => ({ text: await callModel(explainPrompt(body), 400) })));

app.post("/api/ask", wrap(async (body) => ({ text: await callModel(askPrompt(body), 500) })));

app.post("/api/suggest", wrap(async (body) => ({ text: await callModel(suggestPrompt(body), 400) })));

app.get("/api/inbox", async (_req, res) => {
  res.json({ configured: Boolean(process.env.TELEGRAM_BOT_TOKEN), photos: photosEnabled(), bot: botInfo(), items: await inboxItems() });
});

app.get("/api/photo/:id", async (req, res) => {
  try {
    const buf = await readPhotoFile(req.params.id);
    res.set({ "content-type": "image/jpeg", "cache-control": "private, max-age=3600" }).send(buf);
  } catch {
    res.status(404).json({ error: "not_found" });
  }
});

app.post("/api/ingest", async (req, res) => {
  const text = String(req.body?.text ?? "").trim();
  if (!text) return res.status(400).json({ error: "text is required" });
  if (text.length > 4000) return res.status(400).json({ error: "text too long (max 4000 chars)" });
  const clip = (v) => (v == null ? null : String(v).slice(0, 200));
  try {
    res.json({ item: await ingestReport({ text, from: clip(req.body?.from), location: clip(req.body?.location), source: "api" }) });
  } catch (e) {
    console.error(e.message);
    res.status(500).json({ error: "ingest_failed", detail: e.message });
  }
});

app.post("/api/inbox/:id/resolve", async (req, res) => {
  const item = await markResolved(Number(req.params.id));
  if (!item) return res.status(404).json({ error: "not_found" });
  res.json({ item });
});

app.post("/api/inbox/:id/confirm", async (req, res) => {
  const item = await setConfirmed(Number(req.params.id), req.body?.confirmed !== false);
  if (!item) return res.status(404).json({ error: "not_found" });
  res.json({ item });
});

app.delete("/api/inbox", async (_req, res) => {
  const removed = await clearItems();
  await clearPhotoFiles();
  res.json({ removed });
});

const loginFails = new Map();
app.post("/api/login", async (req, res) => {
  const key = `${req.ip}|${String(req.body?.username ?? "").toLowerCase()}`;
  const rec = loginFails.get(key);
  if (rec && rec.n >= 5 && Date.now() < rec.until) {
    return res.status(429).json({ error: "too_many_attempts", retryAfterSec: Math.ceil((rec.until - Date.now()) / 1000) });
  }
  const out = await login(req.body?.username, req.body?.pin);
  if (!out) {
    const cur = rec && Date.now() < rec.until ? rec : { n: 0, until: Date.now() + 5 * 60_000 };
    cur.n++;
    loginFails.set(key, cur);
    return res.status(401).json({ error: "bad_credentials" });
  }
  loginFails.delete(key);
  res.json(out);
});

app.post("/api/logout", (req, res) => {
  logout(tokenFrom(req));
  res.json({ ok: true });
});

app.get("/api/me", async (req, res) => {
  res.json({ user: req.user ?? null });
});

app.get("/api/stream", async (req, res) => {
  const u = req.user ?? (await userForToken(tokenFrom(req)));
  if (!u) return res.status(401).json({ error: "sign_in_required" });
  const want = String(req.query.audience ?? "all");
  const ok =
    want === "all" ||
    (want === "operators" && ["operator", "admin", "executive"].includes(u.role)) ||
    (want.startsWith("station:") && (u.role === "admin" || u.role === "operator" || (u.role === "station" && want === `station:${u.stationId}`))) ||
    (want.startsWith("dept:") && (["admin", "executive", "operator"].includes(u.role) || (u.role === "dept" && want === `dept:${u.dept}`)));
  if (!ok) return res.status(403).json({ error: "forbidden" });
  subscribe(req, res, want);
});

const STAFF = requireRole("operator", "station", "executive", "dept");

app.get("/api/incidents", STAFF, async (req, res) => {
  res.json({ items: await incidentsFor(req.user), stations: await listStations() });
});

app.get("/api/incidents/:id", STAFF, async (req, res) => {
  const i = await getIncident(req.params.id);
  if (!i) return res.status(404).json({ error: "not_found" });
  if (req.user.role === "station" && i.stationId !== req.user.stationId) return res.status(403).json({ error: "forbidden" });
  res.json({ incident: req.user.role === "station" ? stationView(i) : i });
});

app.post("/api/incidents", async (req, res) => {
  const text = String(req.body?.text ?? "").trim();
  if (!text) return res.status(400).json({ error: "text is required" });
  if (text.length > 4000) return res.status(400).json({ error: "text too long" });
  const clip = (v) => (v == null ? null : String(v).slice(0, 200));
  const num = (v) => (v == null || Number.isNaN(Number(v)) ? null : Number(v));
  try {
    const incident = await createIncident({
      text, from: clip(req.body?.from), contact: clip(req.body?.contact),
      location: clip(req.body?.location), lat: num(req.body?.lat), lng: num(req.body?.lng),
      source: "api",
    });
    res.json({ incident });
  } catch (e) {
    console.error(e.message);
    res.status(500).json({ error: "ingest_failed", detail: e.message });
  }
});

const OPS = requireRole("operator", "executive");

app.post("/api/incidents/:id/verify", OPS, async (req, res) => {
  const out = await confirmIncident(req.params.id, req.user);
  if (out.error) return res.status(out.error === "not_found" ? 404 : 409).json(out);
  res.json(out);
});

app.post("/api/incidents/:id/reject", OPS, async (req, res) => {
  const out = await rejectIncident(req.params.id, req.user, String(req.body?.reason ?? ""));
  if (out.error) return res.status(out.error === "not_found" ? 404 : 409).json(out);
  res.json(out);
});

app.post("/api/incidents/:id/dispatch", OPS, async (req, res) => {
  const out = await dispatchTo(req.params.id, req.body?.stationId, req.user);
  if (out.error) return res.status(out.error === "not_found" ? 404 : 409).json(out);
  res.json(out);
});

app.post("/api/incidents/:id/reassign", STAFF, async (req, res) => {
  const i = await getIncident(req.params.id);
  if (!i) return res.status(404).json({ error: "not_found" });
  if (req.user.role === "station" && i.stationId !== req.user.stationId) return res.status(403).json({ error: "forbidden" });
  const out = await reassignIncident(req.params.id, req.body?.stationId, req.user, String(req.body?.reason ?? ""));
  if (out.error) return res.status(out.error === "not_found" ? 404 : 409).json(out);
  res.json(out);
});

app.post("/api/incidents/:id/action", STAFF, async (req, res) => {
  const out = await stationAction(req.params.id, String(req.body?.action ?? ""), req.user, String(req.body?.note ?? ""));
  if (out?.error) return res.status(out.error === "not_found" ? 404 : out.error === "forbidden" ? 403 : 409).json(out);
  res.json(out);
});

app.post("/api/incidents/:id/notes", STAFF, async (req, res) => {
  const out = await addNote(req.params.id, req.user, String(req.body?.text ?? "").trim());
  if (out?.error) return res.status(out.error === "not_found" ? 404 : out.error === "forbidden" ? 403 : 409).json(out);
  res.json(out);
});

app.get("/api/incidents/:id/photo", STAFF, async (req, res) => {
  const i = await getIncident(req.params.id);
  if (!i) return res.status(404).json({ error: "not_found" });
  if (req.user.role === "station" && i.stationId !== req.user.stationId) return res.status(403).json({ error: "forbidden" });
  if (!i.photoFileId || !process.env.TELEGRAM_BOT_TOKEN) return res.status(404).json({ error: "no_photo" });
  try {
    const meta = await (await fetch(`https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/getFile`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ file_id: i.photoFileId }),
    })).json();
    if (!meta.ok) return res.status(404).json({ error: "photo_unavailable" });
    const img = await fetch(`https://api.telegram.org/file/bot${process.env.TELEGRAM_BOT_TOKEN}/${meta.result.file_path}`);
    if (!img.ok) return res.status(404).json({ error: "photo_unavailable" });
    res.setHeader("content-type", img.headers.get("content-type") || "image/jpeg");
    res.setHeader("cache-control", "private, max-age=300");
    res.send(Buffer.from(await img.arrayBuffer()));
  } catch {
    res.status(404).json({ error: "photo_unavailable" });
  }
});

app.get("/api/stations", STAFF, async (_req, res) => {
  res.json({ items: await listStations() });
});

app.post("/api/stations/:id/active", requireRole("operator"), async (req, res) => {
  const s = await setStationActive(Number(req.params.id), Boolean(req.body?.active));
  if (!s) return res.status(404).json({ error: "not_found" });
  await auditEvent("station.toggled", req.user.username, s.name, { active: s.active });
  publish("operators", "station.update", { station: s });
  res.json({ station: s });
});

app.post("/api/escalations", async (req, res) => {
  const { c, a, reports } = req.body ?? {};
  if (!c || !a || !Array.isArray(reports) || !reports.length) {
    return res.status(400).json({ error: "c, a and non-empty reports[] are required" });
  }
  try {
    res.json({ escalation: await createEscalation({ c, a, reports: reports.slice(0, 30), createdBy: req.user?.username ?? "analyst" }) });
  } catch (e) {
    console.error(e.message);
    res.status(500).json({ error: "escalation_failed", detail: e.message });
  }
});

app.get("/api/escalations", requireRole("operator", "dept", "executive"), async (req, res) => {
  res.json({ items: await escalationsFor(req.user) });
});

app.get("/api/escalations/:id", requireRole("operator", "dept", "executive"), async (req, res) => {
  const e = await getEscalation(req.params.id);
  if (!e) return res.status(404).json({ error: "not_found" });
  if (req.user.role === "dept" && e.department !== req.user.dept) return res.status(403).json({ error: "forbidden" });
  res.json({ escalation: e });
});

app.post("/api/escalations/:id/status", requireRole("dept", "executive"), async (req, res) => {
  const out = await updateEscalation(req.params.id, req.user, { status: req.body?.status, note: req.body?.note });
  if (out?.error) return res.status(out.error === "not_found" ? 404 : out.error === "forbidden" ? 403 : 409).json(out);
  res.json(out);
});

app.get("/api/audit", requireRole("operator", "executive"), async (req, res) => {
  const items = await audit.all();
  res.json({ items: items.slice(-Number(req.query.limit || 200)) });
});

const port = process.env.PORT || 8787;
ensureSeed().then(({ stations, users }) => {
  app.listen(port, () => {
    console.log(`UGAT API on http://localhost:${port} (provider ${provider()}, key ${hasKey() ? "found" : "missing"})`);
    console.log(`Phase 2: ${stations.length} stations, ${users.length} staff accounts (sign-in PIN: DEMO_PIN or "ugat-demo")`);
    if (process.env.TELEGRAM_BOT_TOKEN) startTelegramBot();
    else console.log("No TELEGRAM_BOT_TOKEN in .env; Telegram intake is off (see README).");
  });
});

const publicPort = Number(process.env.PUBLIC_PORT) || 8788;
if (process.env.TELEGRAM_BOT_TOKEN) {
  createCameraApp().listen(publicPort, () => {
    if (photosEnabled()) console.log(`Camera page on http://localhost:${publicPort}/camera, public at ${publicUrl()}/camera`);
    else console.log(`Camera page on http://localhost:${publicPort}. Set PUBLIC_URL to your https tunnel link to turn on Telegram photos (see README).`);
  });
}
