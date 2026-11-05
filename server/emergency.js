import { collection, auditEvent } from "./db.js";
import { callModel, hasKey } from "./llm.js";
import { emergencyPrompt } from "./prompts.js";
import { publish } from "./events.js";
import { coordsFor, mapsLink, parseCoords } from "./geo.js";
import { nearestEligible, stationsByDistance } from "./stations.js";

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

function publicIncident(i, maskPII = false) {
  return {
    ...i,
    ref: ref(i.id),
    mapsLink: mapsLink(i.lat, i.lng),
    from: maskPII ? null : i.from,
    contact: maskPII ? (i.contact ? "Held by operator desk" : null) : i.contact,
  };
}

export const stationView = (i) => (i ? publicIncident(i, true) : null);

export async function incidentsFor(user) {
  const all = await incidents.all();
  if (user?.role === "station") {
    return all.filter((i) => i.stationId === user.stationId).map((i) => publicIncident(i, true));
  }
  return all.map((i) => publicIncident(i));
}

function broadcast(i, extra = {}) {
  const pub = publicIncident(i);
  publish("operators", "incident.update", { incident: pub, ...extra });
  publish("all", "incident.update", { incident: pub, ...extra });
  if (i.stationId) publish(`station:${i.stationId}`, "incident.update", { incident: publicIncident(i, true), ...extra });
}

export async function createIncident({ text, from = null, contact = null, location = null, lat = null, lng = null, photoFileId = null, source = "telegram" }) {
  const coords = lat != null && lng != null ? { lat, lng } : coordsFor(location);
  const ai = await assessEmergency(location ? `Location: ${location}\nReport: ${text}` : text);
  const foundContact = contact ?? (PHONE.test(text) ? text.match(PHONE)[0] : null);
  const address = ai.address || location || "";
  const incident = await incidents.add({
    type: ai.type,
    status: coords || address ? "pending_verification" : "verification_required",
    severity: ai.severity,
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
  await auditEvent("incident.created", incident.from ?? source, ref(incident.id), { type: incident.type, severity: incident.severity });
  publish("operators", "incident.new", { incident: publicIncident(incident) });
  publish("all", "incident.new", { incident: publicIncident(incident) });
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
  publish("operators", "incident.new", { incident: publicIncident(incident) });
  publish("all", "incident.new", { incident: publicIncident(incident) });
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
  const updated = await incidents.update(i.id, (cur) => ({
    status: "dispatched",
    stationId: station.id,
    stationName: station.name,
    dispatchedAt: cur.dispatchedAt ?? new Date().toISOString(),
    acknowledgedAt: null,
  }));
  await auditEvent(automatic ? "incident.auto_dispatched" : "incident.dispatched", user?.username ?? "system", ref(i.id), { station: station.name });
  const pub = publicIncident(updated);
  publish(`station:${station.id}`, "incident.dispatched", { incident: publicIncident(updated, true) });
  publish("operators", "incident.update", { incident: pub });
  publish("all", "incident.update", { incident: pub });
  return { incident: pub };
}

export async function reassignIncident(id, stationId, user, reason = "") {
  const i = await incidents.get(Number(id));
  if (!i) return { error: "not_found" };
  if (i.stationId === Number(stationId)) return { error: "same_station" };
  await auditEvent("incident.reassigned", user.username, ref(i.id), { from: i.stationId, to: Number(stationId), reason });
  return dispatchTo(id, stationId, user);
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
  if (user.role === "station" && i.stationId !== user.stationId) return { error: "forbidden" };
  const step = FLOW[action];
  if (!step) return { error: "unknown_action" };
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
  if (user.role === "station" && i.stationId !== user.stationId) return { error: "forbidden" };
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
