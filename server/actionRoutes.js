import express from "express";
import { requirePermission as can } from "./permissions.js";
import { publish } from "./events.js";
import { audit, auditEvent } from "./db.js";
import { listStations, setStationActive } from "./stations.js";
import {
  incidentsFor, getIncident, confirmIncident, rejectIncident,
  dispatchTo, stationAction, addNote, reviewIncidentSeverity, viewIncident, canSeeIncident, contactFor, requestHandoff, decideHandoff,
} from "./emergency.js";
import { createEscalation, escalationsFor, getEscalation, updateEscalation, reviewSeverity } from "./escalation.js";

export const actionRoutes = express.Router();
const routes = actionRoutes;

const STATUS_FOR = { not_found: 404, forbidden: 403, reason_required: 400, bad_status: 400, bad_decision: 400, station_not_found: 400, station_inactive: 409 };
const fail = (res, out) => res.status(STATUS_FOR[out.error] ?? 409).json(out);
const sendIncident = (req, res, out) => (out?.error ? fail(res, out) : res.json({ ...out, incident: viewIncident(out.incident, req.user) }));

routes.get("/api/incidents", can("incidents:view"), async (req, res) => {
  res.json({ items: await incidentsFor(req.user), stations: await listStations() });
});

routes.get("/api/incidents/:id", can("incidents:view"), async (req, res) => {
  const i = await getIncident(req.params.id);
  if (!i) return res.status(404).json({ error: "not_found" });
  if (!canSeeIncident(req.user, i)) return res.status(403).json({ error: "forbidden" });
  res.json({ incident: viewIncident(i, req.user) });
});

routes.get("/api/incidents/:id/contact", can("data:contact"), async (req, res) => {
  const out = await contactFor(req.params.id, req.user);
  if (out.error) return fail(res, out);
  res.setHeader("cache-control", "no-store");
  res.json(out);
});

routes.post("/api/incidents/:id/verify", can("incidents:verify"), async (req, res) => {
  sendIncident(req, res, await confirmIncident(req.params.id, req.user));
});

routes.post("/api/incidents/:id/reject", can("incidents:verify"), async (req, res) => {
  sendIncident(req, res, await rejectIncident(req.params.id, req.user, String(req.body?.reason ?? "")));
});

routes.post("/api/incidents/:id/dispatch", can("incidents:dispatch"), async (req, res) => {
  sendIncident(req, res, await dispatchTo(req.params.id, req.body?.stationId, req.user));
});

const handoff = async (req, res) => {
  const toStationId = req.body?.toStationId ?? req.body?.stationId;
  sendIncident(req, res, await requestHandoff(req.params.id, toStationId, req.user, req.body?.reason));
};
routes.post("/api/incidents/:id/handoffs", can("incidents:handoff"), handoff);
routes.post("/api/incidents/:id/reassign", can("incidents:handoff"), handoff);

routes.post("/api/incidents/:id/handoffs/:hid/:decision", can("incidents:handoff"), async (req, res) => {
  sendIncident(req, res, await decideHandoff(req.params.id, req.params.hid, req.user, req.params.decision, req.body?.note));
});

routes.post("/api/incidents/:id/severity", can("escalations:severity"), async (req, res) => {
  sendIncident(req, res, await reviewIncidentSeverity(req.params.id, req.user, { decision: req.body?.decision, severity: req.body?.severity, reason: req.body?.reason }));
});

routes.post("/api/incidents/:id/action", can("incidents:respond"), async (req, res) => {
  sendIncident(req, res, await stationAction(req.params.id, String(req.body?.action ?? ""), req.user, String(req.body?.note ?? "")));
});

routes.post("/api/incidents/:id/notes", can("incidents:respond"), async (req, res) => {
  sendIncident(req, res, await addNote(req.params.id, req.user, String(req.body?.text ?? "").trim()));
});

routes.get("/api/incidents/:id/photo", can("incidents:view"), async (req, res) => {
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

routes.get("/api/stations", can("stations:view"), async (_req, res) => {
  res.json({ items: await listStations() });
});

routes.post("/api/stations/:id/active", can("stations:manage"), async (req, res) => {
  const s = await setStationActive(Number(req.params.id), Boolean(req.body?.active));
  if (!s) return res.status(404).json({ error: "not_found" });
  await auditEvent("station.toggled", req.user.username, s.name, { active: s.active });
  publish("operators", "station.update", { station: s });
  res.json({ station: s });
});

routes.post("/api/escalations", can("issues:escalate"), async (req, res) => {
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

routes.get("/api/escalations", can("escalations:view"), async (req, res) => {
  res.json({ items: await escalationsFor(req.user) });
});

routes.get("/api/escalations/:id", can("escalations:view"), async (req, res) => {
  const e = await getEscalation(req.params.id);
  if (!e) return res.status(404).json({ error: "not_found" });
  if (req.user.role === "dept" && e.department !== req.user.dept) return res.status(403).json({ error: "forbidden" });
  res.json({ escalation: e });
});

routes.post("/api/escalations/:id/status", can("escalations:update"), async (req, res) => {
  const out = await updateEscalation(req.params.id, req.user, { status: req.body?.status, note: req.body?.note });
  if (out?.error) return fail(res, out);
  res.json(out);
});

routes.post("/api/escalations/:id/severity", can("escalations:severity"), async (req, res) => {
  const out = await reviewSeverity(req.params.id, req.user, { decision: req.body?.decision, severity: req.body?.severity, reason: req.body?.reason });
  if (out?.error) return fail(res, out);
  res.json(out);
});

routes.get("/api/audit", can("audit:view"), async (req, res) => {
  const items = await audit.all();
  res.json({ items: items.slice(-Number(req.query.limit || 200)) });
});
