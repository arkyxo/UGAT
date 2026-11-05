import "dotenv/config";
import express from "express";
import { GoogleGenAI } from "@google/genai";
import { callModel, NoKeyError, BusyError, OllamaDownError, ModelMissingError, BadKeyError, TimeoutError2, CreditsError, geminiModels, geminiAvailable, parseLabels, provider, hasKey, ollamaModels } from "./llm.js";
import { labelPrompt, explainPrompt, askPrompt, suggestPrompt } from "./prompts.js";
import { inboxItems, markResolved, clearItems, setConfirmed, updateItem, findItem } from "./store.js";
import { checkCitations, looksLikeInjection, sanitizeUntrusted } from "./aiSafety.js";
import { CONCEPTS } from "../src/engine/lexicon.js";
import { ingestReport } from "./intake.js";
import { startTelegramBot, botInfo } from "./telegram.js";
import { createCameraApp } from "./camera.js";
import { photosEnabled, publicUrl, readPhotoFile, clearPhotoFiles } from "./photo.js";
import { ensureSeed } from "./seed.js";
import { login, logout, tokenFrom, optionalAuth, issueTicket, redeemTicket } from "./auth.js";
import { requirePermission, hasPermission, canWatch, withPermissions, maskPhones, roundCoord, PERMISSIONS } from "./permissions.js";
import { subscribe, publish } from "./events.js";
import { audit, auditEvent } from "./db.js";
import { listStations, setStationActive } from "./stations.js";
import {
  incidentsFor, getIncident, createIncident, confirmIncident, rejectIncident,
  dispatchTo, stationAction, addNote, reviewIncidentSeverity, viewIncident, canSeeIncident, contactFor, requestHandoff, decideHandoff,
} from "./emergency.js";
import { createEscalation, escalationsFor, getEscalation, updateEscalation, reviewSeverity } from "./escalation.js";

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

const limit = (max, windowMs) => {
  const hits = new Map();
  return (req, res, next) => {
    const now = Date.now();
    let b = hits.get(req.ip);
    if (!b || now > b.reset) { b = { n: 0, reset: now + windowMs }; hits.set(req.ip, b); }
    if (++b.n > max) return res.status(429).json({ error: "too_many_requests", retryAfterSec: Math.ceil((b.reset - now) / 1000) });
    next();
  };
};
const CITIZEN = limit(10, 60_000);

const can = requirePermission;
const SIGNED_IN = (req, res, next) => (req.user ? next() : res.status(401).json({ error: req.authError ?? "sign_in_required" }));

const PRIVATE_FIELDS = ["chatId", "userId", "username", "contact", "phone"];
const inboxView = (item, user) => {
  const out = { ...item };
  for (const k of PRIVATE_FIELDS) delete out[k];
  if (!hasPermission(user, "data:identity")) {
    out.fromHidden = Boolean(item.from);
    delete out.from;
  }
  if (!hasPermission(user, "data:contact")) out.text = maskPhones(item.text);
  if (!hasPermission(user, "data:gps_exact")) {
    if (out.lat != null) out.lat = roundCoord(out.lat);
    if (out.lng != null) out.lng = roundCoord(out.lng);
    if (out.photo?.gps) out.photo = { ...out.photo, gps: { ...out.photo.gps, lat: roundCoord(out.photo.gps.lat), lng: roundCoord(out.photo.gps.lng) } };
    out.gpsPrecision = "approximate";
  }
  return out;
};

const STATUS_FOR = { not_found: 404, forbidden: 403, reason_required: 400, bad_status: 400, bad_decision: 400, station_not_found: 400, station_inactive: 409 };
const fail = (res, out) => res.status(STATUS_FOR[out.error] ?? 409).json(out);
const sendIncident = (req, res, out) => (out?.error ? fail(res, out) : res.json({ ...out, incident: viewIncident(out.incident, req.user) }));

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
    if (e instanceof CreditsError) { console.error(e.message); return res.status(503).json({ error: "no_credits" }); }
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

app.post("/api/label", can("ai:use"), wrap(async ({ categories, reports }) => {
  const local = provider() === "ollama";
  const size = local ? 12 : provider() === "openrouter" ? 25 : 50;
  const batches = [];
  for (let i = 0; i < Math.min(reports.length, 500); i += size) batches.push(reports.slice(i, i + size));
  const free = provider() === "openrouter" && /(:free|^openrouter\/free)$/.test(process.env.OPENROUTER_MODEL || "");
  const parallel = local || free ? 1 : 4;
  const results = [];
  for (let i = 0; i < batches.length; i += parallel) {
    const texts = await Promise.all(batches.slice(i, i + parallel).map((b) => callModel(labelPrompt(categories, b, local), Math.min(4000, 200 + b.length * 40))));
    texts.forEach((t, k) => results.push(...validLabels(parseSafe(parseLabels, t), batches[i + k], categories)));
  }
  return { labels: results, rejected: Math.max(0, Math.min(reports.length, 500) - results.length) };
}));

const parseSafe = (fn, t) => { try { return fn(String(t ?? "")); } catch { return []; } };
function validLabels(labels, batch, categories) {
  const ids = new Set(batch.map((r) => Number(r.id)));
  const keys = new Set([...String(categories ?? "").matchAll(/([a-z_]+)\s*=/g)].map((m) => m[1]).concat(Object.keys(CONCEPTS), ["other"]));
  const seen = new Set();
  const out = [];
  for (const l of Array.isArray(labels) ? labels : []) {
    const id = Number(l?.id);
    const c = String(l?.c ?? "").toLowerCase().trim();
    if (!ids.has(id) || seen.has(id) || (keys.size > 1 && !keys.has(c))) continue;
    const a = String(l?.a ?? "").trim();
    seen.add(id);
    out.push({ id, c, a: a && a.length <= 120 && !looksLikeInjection(a) ? a : "Unknown" });
  }
  return out;
}

const reportIds = (reports) => (Array.isArray(reports) ? reports.map((r) => Number(r?.id)).filter(Number.isFinite) : []);
const contextIds = (context) => [...String(context ?? "").matchAll(/(?:^|\n)#(\d+) \|/g)].map((m) => Number(m[1]))
  .concat([...String(context ?? "").matchAll(/\(ids ([\d, ]+)\)/g)].flatMap((m) => m[1].split(",").map(Number)));

async function grounded(prompt, tokens, ids, opts) {
  const text = String(await callModel(prompt, tokens) ?? "").trim();
  if (!text) throw new BusyError("empty AI reply");
  const check = checkCitations(text, ids, opts);
  return { text, label: "ai_suggestion", citations: check, verified: check.verified };
}

app.post("/api/explain", can("ai:use"), wrap(async (body) => grounded(explainPrompt(body), 400, reportIds(body?.reports))));

app.post("/api/ask", can("ai:use"), wrap(async (body) => grounded(askPrompt(body), 500, contextIds(body?.context), { requireCitation: false })));

app.post("/api/suggest", can("ai:use"), wrap(async (body) => grounded(suggestPrompt(body), 400, reportIds(body?.reports))));

app.post("/api/inbox/:id/correct", can("reports:correct"), async (req, res) => {
  const reason = String(req.body?.reason ?? "").trim().slice(0, 300);
  if (reason.length < 5) return res.status(400).json({ error: "reason_required", detail: "give a reason of at least 5 characters" });
  const hasC = req.body?.c != null, hasA = req.body?.a != null;
  if (!hasC && !hasA) return res.status(400).json({ error: "nothing_to_correct" });
  const c = hasC ? String(req.body.c).toLowerCase().trim() : null;
  if (hasC && !(c in CONCEPTS)) return res.status(400).json({ error: "bad_category" });
  const a = hasA ? sanitizeUntrusted(req.body.a, 120).trim() : null;
  if (hasA && !a) return res.status(400).json({ error: "bad_location" });
  const id = Number(req.params.id);
  if (!(await findItem(id))) return res.status(404).json({ error: "not_found" });
  const at = new Date().toISOString();
  let entry;
  const item = await updateItem(id, (it) => {
    entry = { at, by: req.user.username, reason, from: { c: it.c ?? null, a: it.a ?? null }, to: { c: hasC ? c : it.c ?? null, a: hasA ? a : it.a ?? null } };
    return {
      original: it.original ?? { c: it.c ?? null, a: it.a ?? null, via: it.via ?? null },
      c: entry.to.c, a: entry.to.a, via: "human",
      corrections: [...(it.corrections ?? []), entry],
    };
  });
  await auditEvent("report.corrected", req.user.username, `report #${id}`, { from: entry.from, to: entry.to, reason });
  publish("operators", "inbox.update", { id });
  res.json({ item: inboxView(item, req.user) });
});

app.get("/api/inbox", can("inbox:view"), async (req, res) => {
  const items = (await inboxItems()).map((i) => inboxView(i, req.user));
  res.json({ configured: Boolean(process.env.TELEGRAM_BOT_TOKEN), photos: photosEnabled(), bot: botInfo(), items });
});

app.get("/api/photo/:id", can("inbox:view"), async (req, res) => {
  try {
    const buf = await readPhotoFile(req.params.id);
    res.set({ "content-type": "image/jpeg", "cache-control": "private, max-age=3600" }).send(buf);
  } catch {
    res.status(404).json({ error: "not_found" });
  }
});

app.post("/api/ingest", CITIZEN, async (req, res) => {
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

app.post("/api/inbox/:id/resolve", can("inbox:resolve"), async (req, res) => {
  const item = await markResolved(Number(req.params.id));
  if (!item) return res.status(404).json({ error: "not_found" });
  await auditEvent("inbox.resolved", req.user.username, `report #${item.id}`);
  res.json({ item });
});

app.post("/api/inbox/:id/confirm", can("inbox:confirm"), async (req, res) => {
  const confirmed = req.body?.confirmed !== false;
  const item = await setConfirmed(Number(req.params.id), confirmed);
  if (!item) return res.status(404).json({ error: "not_found" });
  await auditEvent(confirmed ? "inbox.confirmed" : "inbox.unconfirmed", req.user.username, `report #${item.id}`);
  res.json({ item });
});

app.delete("/api/inbox", can("inbox:clear"), async (req, res) => {
  const removed = await clearItems();
  await clearPhotoFiles();
  await auditEvent("inbox.cleared", req.user.username, "live inbox", { removed });
  res.json({ removed });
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

app.get("/api/incidents", can("incidents:view"), async (req, res) => {
  res.json({ items: await incidentsFor(req.user), stations: await listStations() });
});

app.get("/api/incidents/:id", can("incidents:view"), async (req, res) => {
  const i = await getIncident(req.params.id);
  if (!i) return res.status(404).json({ error: "not_found" });
  if (!canSeeIncident(req.user, i)) return res.status(403).json({ error: "forbidden" });
  res.json({ incident: viewIncident(i, req.user) });
});

app.get("/api/incidents/:id/contact", can("data:contact"), async (req, res) => {
  const out = await contactFor(req.params.id, req.user);
  if (out.error) return fail(res, out);
  res.setHeader("cache-control", "no-store");
  res.json(out);
});

app.post("/api/incidents", CITIZEN, async (req, res) => {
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
    res.json({ incident: { id: incident.id, ref: incident.ref, status: incident.status } });
  } catch (e) {
    console.error(e.message);
    res.status(500).json({ error: "ingest_failed" });
  }
});

app.post("/api/incidents/:id/verify", can("incidents:verify"), async (req, res) => {
  sendIncident(req, res, await confirmIncident(req.params.id, req.user));
});

app.post("/api/incidents/:id/reject", can("incidents:verify"), async (req, res) => {
  sendIncident(req, res, await rejectIncident(req.params.id, req.user, String(req.body?.reason ?? "")));
});

app.post("/api/incidents/:id/dispatch", can("incidents:dispatch"), async (req, res) => {
  sendIncident(req, res, await dispatchTo(req.params.id, req.body?.stationId, req.user));
});

const handoff = async (req, res) => {
  const toStationId = req.body?.toStationId ?? req.body?.stationId;
  sendIncident(req, res, await requestHandoff(req.params.id, toStationId, req.user, req.body?.reason));
};
app.post("/api/incidents/:id/handoffs", can("incidents:handoff"), handoff);
app.post("/api/incidents/:id/reassign", can("incidents:handoff"), handoff);

app.post("/api/incidents/:id/handoffs/:hid/:decision", can("incidents:handoff"), async (req, res) => {
  sendIncident(req, res, await decideHandoff(req.params.id, req.params.hid, req.user, req.params.decision, req.body?.note));
});

app.post("/api/incidents/:id/severity", can("escalations:severity"), async (req, res) => {
  sendIncident(req, res, await reviewIncidentSeverity(req.params.id, req.user, { decision: req.body?.decision, severity: req.body?.severity, reason: req.body?.reason }));
});

app.post("/api/incidents/:id/action", can("incidents:respond"), async (req, res) => {
  sendIncident(req, res, await stationAction(req.params.id, String(req.body?.action ?? ""), req.user, String(req.body?.note ?? "")));
});

app.post("/api/incidents/:id/notes", can("incidents:respond"), async (req, res) => {
  sendIncident(req, res, await addNote(req.params.id, req.user, String(req.body?.text ?? "").trim()));
});

app.get("/api/incidents/:id/photo", can("incidents:view"), async (req, res) => {
  const i = await getIncident(req.params.id);
  if (!i) return res.status(404).json({ error: "not_found" });
  if (!canSeeIncident(req.user, i)) return res.status(403).json({ error: "forbidden" });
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

app.get("/api/stations", can("stations:view"), async (_req, res) => {
  res.json({ items: await listStations() });
});

app.post("/api/stations/:id/active", can("stations:manage"), async (req, res) => {
  const s = await setStationActive(Number(req.params.id), Boolean(req.body?.active));
  if (!s) return res.status(404).json({ error: "not_found" });
  await auditEvent("station.toggled", req.user.username, s.name, { active: s.active });
  publish("operators", "station.update", { station: s });
  res.json({ station: s });
});

app.post("/api/escalations", can("issues:escalate"), async (req, res) => {
  const { c, a, reports } = req.body ?? {};
  if (!c || !a || !Array.isArray(reports) || !reports.length) {
    return res.status(400).json({ error: "c, a and non-empty reports[] are required" });
  }
  try {
    res.json({ escalation: await createEscalation({ c, a, reports: reports.slice(0, 30), createdBy: req.user.username }) });
  } catch (e) {
    console.error(e.message);
    res.status(500).json({ error: "escalation_failed" });
  }
});

app.get("/api/escalations", can("escalations:view"), async (req, res) => {
  res.json({ items: await escalationsFor(req.user) });
});

app.get("/api/escalations/:id", can("escalations:view"), async (req, res) => {
  const e = await getEscalation(req.params.id);
  if (!e) return res.status(404).json({ error: "not_found" });
  if (req.user.role === "dept" && e.department !== req.user.dept) return res.status(403).json({ error: "forbidden" });
  res.json({ escalation: e });
});

app.post("/api/escalations/:id/status", can("escalations:update"), async (req, res) => {
  const out = await updateEscalation(req.params.id, req.user, { status: req.body?.status, note: req.body?.note });
  if (out?.error) return fail(res, out);
  res.json(out);
});

app.post("/api/escalations/:id/severity", can("escalations:severity"), async (req, res) => {
  const out = await reviewSeverity(req.params.id, req.user, { decision: req.body?.decision, severity: req.body?.severity, reason: req.body?.reason });
  if (out?.error) return fail(res, out);
  res.json(out);
});

app.get("/api/audit", can("audit:view"), async (req, res) => {
  const items = await audit.all();
  res.json({ items: items.slice(-Number(req.query.limit || 200)) });
});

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
