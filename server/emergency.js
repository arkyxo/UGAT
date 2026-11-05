import { collection, auditEvent } from "./db.js";
import { callModel, hasKey } from "./llm.js";
import { emergencyPrompt } from "./prompts.js";
import { publish } from "./events.js";
import { coordsFor, mapsLink, parseCoords } from "./geo.js";
import { nearestEligible, stationsByDistance } from "./stations.js";
import { hasPermission, canAccessStation, maskPhones, roundCoord } from "./permissions.js";

export const incidents = collection("incidents", { nextId: 0, items: [] });

export const EMERGENCY_TYPES = {
  fire: "Fire",
  medical: "Medical emergency",
  accident: "Road accident",
  flood: "Flash flood",
  crime: "Crime / security incident",
  other: "Other urgent situation",
};

export const SEVERITIES = ["critical", "high", "medium", "low"];

export const STATUSES = [
  "pending_verification", "verification_required", "confirmed", "dispatched",
  "acknowledged", "responding", "on_scene", "resolved", "false_alarm",
];

const EMERGENCY_WORDS = {
  fire: ["sunog", "nasusunog", "nagliliyab", "apoy", "fire", "burning", "sinusunog", "nag-aapoy", "usok"],
  medical: ["medical", "hinga", "hirap huminga", "atake", "heart attack", "stroke", "nahimatay", "unconscious", "walang malay", "dumudugo", "bleeding", "ambulansya", "ambulance", "nagbubuntis", "mangananak"],
  accident: ["accident", "aksidente", "bangga", "nabangga", "binangga", "nasagasaan", "collision", "nasiraan", "sumemplang"],
  flood: ["flash flood", "baha", "binabaha", "umaakyat na tubig", "lumulubog", "flashflood"],
  crime: ["holdap", "hold-up", "akyat bahay", "nakawan", "robber", "armed", "may baril", "barilan", "shooting", "rape", "kidnap", "snatcher"],
};

export function emergencyTypeByKeywords(text) {
  const t = String(text ?? "").toLowerCase();
  for (const [type, words] of Object.entries(EMERGENCY_WORDS)) {
    if (words.some((w) => t.includes(w))) return type;
  }
  return null;
}

export function parseEmergency(text) {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end < 0) throw new Error("No JSON object in reply");
  const o = JSON.parse(text.slice(start, end + 1));
  return {
    type: EMERGENCY_TYPES[o.type] ? o.type : "other",
    severity: SEVERITIES.includes(String(o.severity).toLowerCase()) ? String(o.severity).toLowerCase() : "high",
    address: typeof o.address === "string" ? o.address.trim().slice(0, 200) : "",
    summary: typeof o.summary === "string" ? o.summary.trim().slice(0, 300) : "",
  };
}

export async function assessEmergency(text) {
  if (hasKey()) {
    try {
      const reply = await callModel(emergencyPrompt(Object.keys(EMERGENCY_TYPES).join(", "), text), 300);
      return { ...parseEmergency(reply), via: "ai" };
    } catch (e) {
      console.error(`Emergency assessment fell back to keywords: ${e.message}`);
    }
  }
  return {
    type: emergencyTypeByKeywords(text) ?? "other",
    severity: "high",
    address: "",
    summary: "",
    via: "keywords",
  };
}

const PHONE = /(?:\+?63|0)\s?9\d{2}[\s-]?\d{3}[\s-]?\d{4}/;

const ref = (id) => `INC-${String(id).padStart(4, "0")}`;

const OPEN = ["dispatched", "acknowledged", "responding", "on_scene"];

const publicIncident = (i) => ({ ...i, ref: ref(i.id) });

const pendingHandoff = (i) => (i.handoffs ?? []).find((h) => h.status === "pending") ?? null;

export function viewIncident(i, user) {
  if (!i) return null;
  const exact = hasPermission(user, "data:gps_exact");
  const lat = exact ? i.lat : roundCoord(i.lat);
  const lng = exact ? i.lng : roundCoord(i.lng);
  return {
    ...i,
    ref: ref(i.id),
    lat, lng,
    mapsLink: mapsLink(lat, lng),
    gpsPrecision: exact ? "exact" : "approximate",
    text: maskPhones(i.text),
    summary: maskPhones(i.summary),
    from: hasPermission(user, "data:identity") ? i.from : null,
    identityHidden: !hasPermission(user, "data:identity") && Boolean(i.from),
    contact: null,
    contactOnFile: Boolean(i.contact),
    handoffs: i.handoffs ?? [],
    pendingHandoff: pendingHandoff(i),
  };
}

export const canSeeIncident = (user, i) =>
  Boolean(i) && (canAccessStation(user, i.stationId) || (user?.role === "station" && pendingHandoff(i)?.to === user.stationId));

export async function incidentsFor(user) {
  return (await incidents.all()).filter((i) => canSeeIncident(user, i)).map((i) => viewIncident(i, user));
}

export async function contactFor(id, user) {
  const i = await incidents.get(Number(id));
  if (!i) return { error: "not_found" };
  await auditEvent("contact.viewed", user.username, ref(i.id), { onFile: Boolean(i.contact) });
  return { contact: i.contact ?? null };
}

const brief = (i) => ({ id: i.id, ref: ref(i.id), status: i.status, stationId: i.stationId ?? null });

function broadcast(i, type = "incident.update", stations = []) {
  const data = { incident: brief(i) };
  publish("operators", type, data);
  publish("all", type, data);
  for (const s of new Set([i.stationId, ...stations].filter(Boolean))) publish(`station:${s}`, type, data);
}

export async function createIncident({ text, from = null, contact = null, location = null, lat = null, lng = null, photoFileId = null, source = "telegram" }) {
  const coords = lat != null && lng != null ? { lat, lng } : coordsFor(location);
  const ai = await assessEmergency(location ? `Location: ${location}\nReport: ${text}` : text);
  const foundContact = contact ?? (PHONE.test(text) ? text.match(PHONE)[0] : null);
  const address = ai.address || location || "";
  const incident = await incidents.add({
    type: ai.type,
    status: coords || address ? "pending_verification" : "verification_required",
    severity: "high",
    aiProposedSeverity: ai.via === "ai" ? ai.severity : null,
    approvedSeverity: null,
    routingSeverity: "high",
    severityStatus: ai.via === "ai" ? "pending_approval" : "keyword_only",
    severityReview: null,
    summary: ai.summary || null,
    text, from, contact: foundContact,
    address: address || null,
    lat: coords?.lat ?? null,
    lng: coords?.lng ?? null,
    photoFileId,
    source,
    reportedAt: new Date().toISOString(),
    via: ai.via,
    verifiedBy: null, verifiedAt: null,
    stationId: null, dispatchedAt: null, acknowledgedAt: null,
    rolledAt: null, arrivedAt: null, resolvedAt: null, resolution: null,
    notes: [],
  });
  await auditEvent("incident.created", "citizen", ref(incident.id), { source, type: incident.type, severity: incident.severity });
  broadcast(incident, "incident.new");
  return publicIncident(incident);
}

export async function createVerifiedIncident({ type = "other", severity = "high", summary = "", text, from = null, contact = null, address = null, lat = null, lng = null, source = "api", escRef = null, user = null }) {
  const coords = lat != null && lng != null ? { lat, lng } : coordsFor(address);
  const now = new Date().toISOString();
  const incident = await incidents.add({
    type, status: "confirmed", severity,
    summary: summary || null,
    text, from, contact,
    address: address || null,
    lat: coords?.lat ?? null,
    lng: coords?.lng ?? null,
    photoFileId: null, source, escRef,
    reportedAt: now, via: "human",
    verifiedBy: user?.username ?? source, verifiedAt: now,
    stationId: null, dispatchedAt: null, acknowledgedAt: null,
    rolledAt: null, arrivedAt: null, resolvedAt: null, resolution: null,
    notes: [],
  });
  await auditEvent("incident.created", user?.username ?? source, ref(incident.id), { type, severity, source, escRef });
  broadcast(incident, "incident.new");
  return autoDispatch(incident.id, user);
}

export async function getIncident(id) {
  const i = await incidents.get(Number(id));
  return i ? publicIncident(i) : null;
}

export async function confirmIncident(id, user) {
  const i = await incidents.get(Number(id));
  if (!i) return { error: "not_found" };
  if (!["pending_verification", "verification_required"].includes(i.status)) {
    return { error: "bad_state", detail: `already ${i.status}` };
  }
  const updated = await incidents.update(i.id, {
    status: "confirmed",
    verifiedBy: user.username,
    verifiedAt: new Date().toISOString(),
  });
  await auditEvent("incident.verified", user.username, ref(i.id), { verdict: "confirmed" });
  broadcast(updated);
  if (updated.type === "fire") {
    return { incident: await autoDispatch(updated.id, user) };
  }
  return { incident: publicIncident(updated) };
}

export async function rejectIncident(id, user, reason = "") {
  const i = await incidents.get(Number(id));
  if (!i) return { error: "not_found" };
  if (["resolved", "false_alarm"].includes(i.status)) return { error: "bad_state" };
  if (["dispatched", "acknowledged", "responding", "on_scene"].includes(i.status)) {
    return { error: "bad_state", detail: "already dispatched; resolve it with a note instead" };
  }
  const updated = await incidents.update(i.id, {
    status: "false_alarm",
    verifiedBy: user.username,
    verifiedAt: new Date().toISOString(),
    resolution: reason || "Rejected during verification",
  });
  await auditEvent("incident.verified", user.username, ref(i.id), { verdict: "false_alarm", reason });
  broadcast(updated);
  return { incident: publicIncident(updated) };
}

export async function autoDispatch(id, user, excludeIds = []) {
  const i = await incidents.get(Number(id));
  if (!i) return null;
  const coords = i.lat != null ? { lat: i.lat, lng: i.lng } : coordsFor(i.address);
  const station = await nearestEligible(coords, excludeIds);
  if (!station) return publicIncident(i);
  const out = await dispatchTo(id, station.id, user, { automatic: true });
  return out.incident ?? out;
}

export async function dispatchTo(id, stationId, user, { automatic = false } = {}) {
  const i = await incidents.get(Number(id));
  if (!i) return { error: "not_found" };
  const station = (await stationsByDistance(null)).find((s) => s.id === Number(stationId));
  if (!station) return { error: "station_not_found" };
  if (!station.active) return { error: "station_inactive" };
  if (!automatic && i.stationId) return { error: "already_assigned", detail: "use a handoff to move an assigned incident" };
  const updated = await incidents.update(i.id, (cur) => ({
    status: "dispatched",
    stationId: station.id,
    stationName: station.name,
    dispatchedAt: cur.dispatchedAt ?? new Date().toISOString(),
    acknowledgedAt: null,
  }));
  await auditEvent(automatic ? "incident.auto_dispatched" : "incident.dispatched", user?.username ?? "system", ref(i.id), { station: station.name });
  publish(`station:${station.id}`, "incident.dispatched", { incident: brief(updated) });
  publish("operators", "incident.update", { incident: brief(updated) });
  publish("all", "incident.update", { incident: brief(updated) });
  return { incident: publicIncident(updated) };
}

export async function requestHandoff(id, toStationId, user, reason) {
  const why = String(reason ?? "").trim().slice(0, 300);
  if (!why) return { error: "reason_required" };
  const to = (await stationsByDistance(null)).find((s) => s.id === Number(toStationId));
  if (!to) return { error: "station_not_found" };
  if (!to.active) return { error: "station_inactive" };
  const now = new Date().toISOString();
  const out = await incidents.mutate(Number(id), (i) => {
    if (!canAccessStation(user, i.stationId)) return { error: "forbidden" };
    if (!i.stationId || !OPEN.includes(i.status)) return { error: "bad_state", detail: `a ${i.status} incident cannot be handed off` };
    if (i.stationId === to.id) return { error: "same_station" };
    if (pendingHandoff(i)) return { error: "handoff_pending", detail: "another handoff is waiting for a decision" };
    const list = i.handoffs ?? [];
    const h = {
      id: list.length + 1, from: i.stationId, fromName: i.stationName ?? null, to: to.id, toName: to.name,
      initiatedBy: user.username, initiatedAt: now, reason: why, status: "pending",
      decidedBy: null, decidedAt: null, note: null, previousResponse: null,
    };
    return { patch: { handoffs: [...list, h] } };
  });
  if (out.error) return out;
  const h = out.item.handoffs.at(-1);
  await auditEvent("incident.handoff_requested", user.username, ref(out.item.id), { from: h.from, to: h.to, reason: why });
  broadcast(out.item, "incident.handoff", [h.to]);
  return { incident: publicIncident(out.item), handoff: h };
}

const DECISIONS = { accept: "accepted", reject: "rejected", cancel: "cancelled" };

export async function decideHandoff(id, handoffId, user, decision, note = "") {
  const status = DECISIONS[decision];
  if (!status) return { error: "bad_decision" };
  const why = String(note ?? "").trim().slice(0, 300);
  if (status === "rejected" && !why) return { error: "reason_required" };
  const now = new Date().toISOString();
  const out = await incidents.mutate(Number(id), (i) => {
    const h = (i.handoffs ?? []).find((x) => x.id === Number(handoffId));
    if (!h) return { error: "not_found" };
    const allowed = status === "cancelled"
      ? (user.role === "station" ? user.stationId === h.from : hasPermission(user, "incidents:dispatch"))
      : user.role === "station" && user.stationId === h.to;
    if (!allowed) return { error: "forbidden" };
    if (h.status !== "pending") return { error: "handoff_closed", detail: `this handoff was already ${h.status}` };
    if (status === "accepted" && !OPEN.includes(i.status)) return { error: "bad_state", detail: `the incident is ${i.status}` };
    const decided = {
      ...h, status, decidedBy: user.username, decidedAt: now, note: why || null,
      previousResponse: status === "accepted" ? { status: i.status, acknowledgedAt: i.acknowledgedAt, rolledAt: i.rolledAt, arrivedAt: i.arrivedAt } : null,
    };
    const patch = { handoffs: i.handoffs.map((x) => (x.id === h.id ? decided : x)) };
    if (status === "accepted") Object.assign(patch, { stationId: h.to, stationName: h.toName, status: "acknowledged", acknowledgedAt: now, rolledAt: null, arrivedAt: null });
    return { patch };
  });
  if (out.error) return out;
  const h = out.item.handoffs.find((x) => x.id === Number(handoffId));
  await auditEvent(`incident.handoff_${status}`, user.username, ref(out.item.id), { from: h.from, to: h.to, note: why || null });
  broadcast(out.item, "incident.handoff", [h.from, h.to]);
  return { incident: publicIncident(out.item), handoff: h };
}

const FLOW = {
  acknowledged: { from: ["dispatched"], set: { acknowledgedAt: true } },
  responding: { from: ["acknowledged"], set: { rolledAt: true } },
  on_scene: { from: ["responding"], set: { arrivedAt: true } },
  resolved: { from: ["dispatched", "acknowledged", "responding", "on_scene"], set: { resolvedAt: true } },
};

export async function stationAction(id, action, user, note = "") {
  const i = await incidents.get(Number(id));
  if (!i) return { error: "not_found" };
  if (!canAccessStation(user, i.stationId)) return { error: "forbidden" };
  const step = FLOW[action];
  if (!step) return { error: "unknown_action" };
  if (action === "resolved" && pendingHandoff(i)) return { error: "handoff_pending", detail: "accept, reject or cancel the pending handoff first" };
  if (!step.from.includes(i.status)) return { error: "bad_state", detail: `cannot ${action} from ${i.status}` };
  const patch = { status: action };
  for (const key of Object.keys(step.set)) patch[key] = new Date().toISOString();
  if (action === "resolved") patch.resolution = note || "Resolved by station";
  const notes = note && action !== "resolved" ? [...i.notes, { at: new Date().toISOString(), by: user.username, text: note }] : i.notes;
  const updated = await incidents.update(i.id, { ...patch, notes });
  await auditEvent(`incident.${action}`, user.username, ref(i.id), { note });
  broadcast(updated);
  return { incident: publicIncident(updated) };
}

export async function addNote(id, user, text) {
  const i = await incidents.get(Number(id));
  if (!i) return { error: "not_found" };
  if (!canAccessStation(user, i.stationId)) return { error: "forbidden" };
  const updated = await incidents.update(i.id, { notes: [...i.notes, { at: new Date().toISOString(), by: user.username, text: String(text).slice(0, 500) }] });
  await auditEvent("incident.note", user.username, ref(i.id));
  broadcast(updated);
  return { incident: publicIncident(updated) };
}

export async function attachToIncident(id, { lat, lng, photoFileId, contact }) {
  const patch = {};
  if (lat != null && lng != null) { patch.lat = lat; patch.lng = lng; }
  if (photoFileId) patch.photoFileId = photoFileId;
  if (contact) patch.contact = contact;
  if (!Object.keys(patch).length) return null;
  if (patch.lat != null) {
    const i = await incidents.get(id);
    if (i?.status === "verification_required") patch.status = "pending_verification";
  }
  const updated = await incidents.update(id, patch);
  if (updated) broadcast(updated);
  return updated;
}

export async function latestOpenIncidentBy(from) {
  const all = await incidents.all();
  const open = new Set(["pending_verification", "verification_required", "confirmed", "dispatched", "acknowledged"]);
  return [...all].reverse().find((i) => i.from === from && open.has(i.status)) ?? null;
}

export { parseCoords };

export async function reviewIncidentSeverity(id, user, { decision, severity, reason = "" }) {
  if (!["approve", "override", "reject"].includes(decision)) return { error: "bad_decision" };
  const why = String(reason ?? "").trim().slice(0, 300);
  if (decision !== "approve" && !why) return { error: "reason_required" };
  if (decision === "override" && !SEVERITIES.includes(severity)) return { error: "bad_status", detail: `severity must be one of ${SEVERITIES.join(", ")}` };
  const now = new Date().toISOString();
  const out = await incidents.mutate(Number(id), (i) => {
    if (i.severityStatus !== "pending_approval") return { error: "bad_state", detail: `severity is ${i.severityStatus ?? "not reviewable"}` };
    const approved = decision === "approve" ? i.aiProposedSeverity : decision === "override" ? severity : null;
    const routing = approved ?? i.routingSeverity;
    return { patch: {
      approvedSeverity: approved, routingSeverity: routing, severity: routing,
      severityStatus: decision === "approve" ? "approved" : decision === "override" ? "overridden" : "rejected",
      severityReview: { decision, aiProposedSeverity: i.aiProposedSeverity, approvedSeverity: approved, previousRoutingSeverity: i.routingSeverity, by: user.username, at: now, reason: why || null },
    } };
  });
  if (out.error) return out;
  await auditEvent(`incident.severity_${out.item.severityStatus}`, user.username, ref(out.item.id), { aiProposedSeverity: out.item.aiProposedSeverity, approvedSeverity: out.item.approvedSeverity, reason: why || null });
  broadcast(out.item);
  return { incident: publicIncident(out.item) };
}
