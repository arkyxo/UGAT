import { CONCEPTS } from "../engine/lexicon.js";
import { iso } from "../engine/format.js";
import { POBLACION_STREETS } from "../data/reports.js";
import { reportVerdict } from "../engine/verdict.js";

async function post(path, body) {
  const res = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = new Error(data.error || "request_failed");
    e.code = data.error;
    e.status = res.status;
    throw e;
  }
  return data;
}

async function get(path) {
  const res = await fetch(path);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = new Error(data.error || "request_failed");
    e.code = data.error;
    throw e;
  }
  return data;
}

export const fetchInbox = () => get("/api/inbox");

export function inboxToDataset(items) {
  const chronological = items.filter((i) => i.confirmedAt).map((i) => ({ ...i, date: new Date(i.date), resolvedAt: i.resolvedAt ? new Date(i.resolvedAt) : null }))
    .sort((a, b) => a.date - b.date);
  const reports = chronological.map((i, n) => ({ id: n + 1, date: i.date, text: i.text, resolvedAt: i.resolvedAt, labeledByAI: i.via === "ai" && Boolean(i.c), verdict: reportVerdict(i).level }));
  const labels = {};
  chronological.forEach((i, n) => { if (i.c) labels[n + 1] = { c: i.c, a: i.a }; });
  return { reports, labels };
}

export async function clearInbox() {
  const res = await fetch("/api/inbox", { method: "DELETE" });
  if (!res.ok) throw new Error("clear_failed");
  return res.json();
}

export const resolveInboxItem = (id) => post(`/api/inbox/${id}/resolve`, {});
export const confirmInboxItem = (id, confirmed = true) => post(`/api/inbox/${id}/confirm`, { confirmed });

export function getStaff() {
  try { return JSON.parse(localStorage.getItem("ugat-staff") || "null"); } catch { return null; }
}
export function setStaff(s) {
  try { s ? localStorage.setItem("ugat-staff", JSON.stringify(s)) : localStorage.removeItem("ugat-staff"); } catch {}
}
const staffHeaders = () => ({ authorization: `Bearer ${getStaff()?.token ?? ""}` });

export async function staffLogin(username, pin) {
  const d = await post("/api/login", { username, pin });
  setStaff(d);
  return d;
}
export async function staffLogout() {
  try { await post("/api/logout", {}); } catch {}
  setStaff(null);
}

async function staffPost(path, body) {
  const res = await fetch(path, {
    method: "POST",
    headers: { "content-type": "application/json", ...staffHeaders() },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = new Error(data.error || "request_failed");
    e.code = data.error; e.detail = data.detail;
    throw e;
  }
  return data;
}

async function staffGet(path) {
  const res = await fetch(path, { headers: staffHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = new Error(data.error || "request_failed");
    e.code = data.error;
    throw e;
  }
  return data;
}

export const fetchIncidents = () => staffGet("/api/incidents");
export const verifyIncident = (id) => staffPost(`/api/incidents/${id}/verify`, {});
export const rejectIncident = (id, reason) => staffPost(`/api/incidents/${id}/reject`, { reason });
export const dispatchIncident = (id, stationId) => staffPost(`/api/incidents/${id}/dispatch`, { stationId });
export const reassignIncident = (id, stationId, reason) => staffPost(`/api/incidents/${id}/reassign`, { stationId, reason });
export const incidentAction = (id, action, note) => staffPost(`/api/incidents/${id}/action`, { action, note });
export const fetchStations = () => staffGet("/api/stations");

export const createEscalation = (body) => post("/api/escalations", body);
export const fetchEscalations = () => staffGet("/api/escalations");
export const updateEscalation = (id, status, note) => staffPost(`/api/escalations/${id}/status`, { status, note });

export function staffStream(audience, handlers) {
  const url = `/api/stream?audience=${encodeURIComponent(audience)}&token=${encodeURIComponent(getStaff()?.token ?? "")}`;
  const es = new EventSource(url);
  for (const [type, fn] of Object.entries(handlers)) es.addEventListener(type, fn);
  return es;
}

export const friendlyError = (e) =>
  e.code === "ollama_down"
    ? "Ollama isn't running. Start the Ollama app, then try again."
    : e.code === "model_timeout"
    ? "The local model took too long. Try again, ask a shorter question, or use a faster model."
    : e.code === "bad_key"
    ? "The API key was rejected. Create a new key, update .env, and restart the server."
    : e.code === "model_missing"
    ? "Model not found. Open http://localhost:8787/api/health to see the model names available to you, set the model name in .env, and restart."
    : e.code === "model_busy"
    ? "The AI model is busy right now. Wait a minute and try again."
    : e.code === "no_api_key"
    ? "No API key found. Add your key to the .env file (see README) and restart the server."
    : "Could not reach the AI model. Check that the server is running and try again.";

export async function labelReports(reports) {
  const categories = Object.entries(CONCEPTS).map(([k, v]) => `${k} = ${v}`).join("; ");
  const { labels } = await post("/api/label", { categories, reports: reports.map((r) => ({ id: r.id, text: r.text })) });
  const out = {};
  for (const l of labels) if (CONCEPTS[l.c]) out[l.id] = { c: l.c, a: String(l.a) };
  if (!Object.keys(out).length) throw Object.assign(new Error("empty"), { code: "empty" });
  return out;
}

const slim = (r) => ({ id: r.id, date: iso(r.date), text: r.text, resolved: r.resolvedAt ? iso(r.resolvedAt) : null });

export async function explainFlag(flag) {
  const { text } = await post("/api/explain", {
    problem: CONCEPTS[flag.c], place: flag.a,
    reports: flag.reports.map(slim),
  });
  return text;
}

export async function suggestAction(flag) {
  const { text } = await post("/api/suggest", {
    problem: CONCEPTS[flag.c], place: flag.a,
    reports: flag.reports.map(slim),
  });
  return text;
}

const STOP = new Set(["the","and","are","did","does","what","which","who","how","many","come","came","back","happened","area","problem","problems","keep","coming","has","have","most","report","reports","with","for","from","that","this"]);
const terms = (q) => (q.toLowerCase().match(/[a-z0-9.]+/g) ?? []).filter((w) => w.length > 2 && !STOP.has(w));
const zone = (r) => (POBLACION_STREETS.includes(r.a) ? "Poblacion" : r.a);
const line = (r) => `#${r.id} | ${iso(r.date)} | ${r.c ? CONCEPTS[r.c] : "?"} | ${r.a} | ${r.text} | ${r.resolvedAt ? "resolved " + iso(r.resolvedAt) : "not resolved"}`;

export function buildAskContext(question, items, flagged) {
  const t = terms(question);
  const flaggedIds = new Set(flagged.flatMap((f) => f.reports.map((r) => r.id)));
  const rel = (r) => { const h = `${r.text} ${r.a}`.toLowerCase(); return t.filter((w) => h.includes(w)).length; };
  const related = items.filter((r) => !flaggedIds.has(r.id) && rel(r) > 0).sort((a, b) => rel(b) - rel(a)).slice(0, 12);
  const counts = {};
  for (const r of items) counts[zone(r)] = (counts[zone(r)] || 0) + 1;
  const top = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, v]) => `${k}: ${v}`).join("; ");
  const flaggedText = flagged.map((f) => `- ${CONCEPTS[f.c]} at ${f.a}: ${f.reports.length} reports, returned ${f.returns.length} times (ids ${f.reports.map((r) => r.id).join(", ")})`).join("\n");
  return `Total reports: ${items.length}.\nAreas with the most reports: ${top}.\n\nProblems flagged by UGAT as returning after resolution:\n${flaggedText}\n\nReports (id | date | problem | place | text | status):\n${[...items.filter((r) => flaggedIds.has(r.id)), ...related].map(line).join("\n")}`;
}

export async function askUgat(question, items, flagged) {
  const { text } = await post("/api/ask", { question, context: buildAskContext(question, items, flagged) });
  return text;
}