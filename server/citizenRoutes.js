import express from "express";
import { callModel, parseLabels, provider } from "./llm.js";
import { labelPrompt } from "./prompts.js";
import { inboxItems, markResolved, clearItems, setConfirmed, updateItem, findItem } from "./store.js";
import { looksLikeInjection, sanitizeUntrusted } from "./aiSafety.js";
import { CONCEPTS } from "../src/engine/lexicon.js";
import { ingestReport } from "./intake.js";
import { botInfo } from "./telegram.js";
import { photosEnabled, readPhotoFile, clearPhotoFiles } from "./photo.js";
import { requirePermission as can, hasPermission, maskPhones, roundCoord } from "./permissions.js";
import { publish } from "./events.js";
import { auditEvent } from "./db.js";
import { createIncident } from "./emergency.js";
import { limit, wrap } from "./http.js";

export const citizenRoutes = express.Router();
const routes = citizenRoutes;

const CITIZEN = Object.assign(limit(10, 60_000), { guard: "citizen-limit" });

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

routes.post("/api/label", can("ai:use"), wrap(async ({ categories, reports }) => {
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

routes.post("/api/inbox/:id/correct", can("reports:correct"), async (req, res) => {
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

routes.get("/api/inbox", can("inbox:view"), async (req, res) => {
  const items = (await inboxItems()).map((i) => inboxView(i, req.user));
  res.json({ configured: Boolean(process.env.TELEGRAM_BOT_TOKEN), photos: photosEnabled(), bot: botInfo(), items });
});

routes.get("/api/photo/:id", can("inbox:view"), async (req, res) => {
  try {
    const buf = await readPhotoFile(req.params.id);
    res.set({ "content-type": "image/jpeg", "cache-control": "private, max-age=3600" }).send(buf);
  } catch {
    res.status(404).json({ error: "not_found" });
  }
});

routes.post("/api/ingest", CITIZEN, async (req, res) => {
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

routes.post("/api/inbox/:id/resolve", can("inbox:resolve"), async (req, res) => {
  const item = await markResolved(Number(req.params.id));
  if (!item) return res.status(404).json({ error: "not_found" });
  await auditEvent("inbox.resolved", req.user.username, `report #${item.id}`);
  res.json({ item });
});

routes.post("/api/inbox/:id/confirm", can("inbox:confirm"), async (req, res) => {
  const confirmed = req.body?.confirmed !== false;
  const item = await setConfirmed(Number(req.params.id), confirmed);
  if (!item) return res.status(404).json({ error: "not_found" });
  await auditEvent(confirmed ? "inbox.confirmed" : "inbox.unconfirmed", req.user.username, `report #${item.id}`);
  res.json({ item });
});

routes.get("/api/admin/inbox", can("admin:inbox"), async (req, res) => {
  const items = (await inboxItems()).map((i) => inboxView(i, req.user));
  res.json({ configured: Boolean(process.env.TELEGRAM_BOT_TOKEN), items });
});

routes.delete("/api/admin/inbox", can("inbox:clear"), async (req, res) => {
  const removed = await clearItems();
  await clearPhotoFiles();
  await auditEvent("inbox.cleared", req.user.username, "live inbox", { removed });
  res.json({ removed });
});

routes.post("/api/incidents", CITIZEN, async (req, res) => {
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
