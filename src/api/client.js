import { CONCEPTS } from "../engine/lexicon.js";
import { iso } from "../engine/format.js";
import { POBLACION_STREETS } from "../data/reports.js";
import { reportVerdict } from "../engine/verdict.js";

export function getStaff() {
  try { return JSON.parse(localStorage.getItem("ugat-staff") || "null"); } catch { return null; }
}
export function setStaff(s) {
  try { s ? localStorage.setItem("ugat-staff", JSON.stringify(s)) : localStorage.removeItem("ugat-staff"); } catch {}
}
const authHeaders = () => {
  const t = getStaff()?.token;
  return t ? { authorization: `Bearer ${t}` } : {};
};

const SESSION_ERRORS = new Set(["sign_in_required", "session_expired"]);

function signedOut(reason) {
  if (!getStaff()) return;
  setStaff(null);
  window.dispatchEvent(new CustomEvent("ugat:signedout", { detail: reason }));
}

async function call(path, { method = "GET", body } = {}) {
  const res = await fetch(path, {
    method,
    headers: { ...(body !== undefined ? { "content-type": "application/json" } : {}), ...authHeaders() },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && SESSION_ERRORS.has(data.error)) signedOut(data.error);
    throw Object.assign(new Error(data.error || "request_failed"), { code: data.error, status: res.status, detail: data.detail, retryAfterSec: data.retryAfterSec });
  }
  return data;
}

const post = (path, body) => call(path, { method: "POST", body });
const get = (path) => call(path);

export const DASHBOARD_ROLES = ["admin", "operator", "executive"];
export const ROLE_LABEL = { admin: "Admin", operator: "Operator", executive: "Executive", dept: "Department staff", station: "Station personnel" };
const ALIAS = { confirm: "inbox:confirm", resolve: "inbox:resolve", clear: "inbox:clear", escalate: "issues:escalate", ai: "ai:use" };
export const can = (user, permission) => Boolean(user?.permissions?.includes(ALIAS[permission] ?? permission));

export async function fetchPhoto(id) {
  const res = await fetch(`/api/photo/${id}`, { headers: authHeaders() });
  if (!res.ok) throw Object.assign(new Error("photo_failed"), { status: res.status });
  return URL.createObjectURL(await res.blob());
}

export const fetchInbox = () => get("/api/inbox");

export function inboxToDataset(items) {
  const chronological = items.filter((i) => i.confirmedAt).map((i) => ({ ...i, date: new Date(i.date), resolvedAt: i.resolvedAt ? new Date(i.resolvedAt) : null }))
    .sort((a, b) => a.date - b.date);
  const reports = chronological.map((i, n) => ({ id: n + 1, date: i.date, text: i.text, resolvedAt: i.resolvedAt, lat: i.lat ?? i.photo?.gps?.lat ?? null, lng: i.lng ?? i.photo?.gps?.lng ?? null, labeledByAI: i.via === "ai" && Boolean(i.c), verdict: reportVerdict(i).level }));
  const labels = {};
  chronological.forEach((i, n) => { if (i.c) labels[n + 1] = { c: i.c, a: i.a }; });
  return { reports, labels };
}


export const resolveInboxItem = (id) => post(`/api/inbox/${id}/resolve`, {});
export const confirmInboxItem = (id, confirmed = true) => post(`/api/inbox/${id}/confirm`, { confirmed });
export const correctInboxItem = (id, body) => post(`/api/inbox/${id}/correct`, body);

export async function staffLogin(username, pin) {
  const d = await post("/api/login", { username, pin });
  setStaff(d);
  return d;
}
export async function staffLogout() {
  try { await post("/api/logout", {}); } catch {}
  setStaff(null);
}
export const fetchMe = () => get("/api/me");

const staffPost = post;
const staffGet = get;

export const fetchIncidents = () => staffGet("/api/incidents");
export const verifyIncident = (id) => staffPost(`/api/incidents/${id}/verify`, {});
export const rejectIncident = (id, reason) => staffPost(`/api/incidents/${id}/reject`, { reason });
export const dispatchIncident = (id, stationId) => staffPost(`/api/incidents/${id}/dispatch`, { stationId });
export const reassignIncident = (id, stationId, reason) => staffPost(`/api/incidents/${id}/reassign`, { stationId, reason });
export const incidentAction = (id, action, note) => staffPost(`/api/incidents/${id}/action`, { action, note });
export const fetchStations = () => staffGet("/api/stations");

export const createEscalation = (body) => staffPost("/api/escalations", body);
export const fetchEscalations = () => staffGet("/api/escalations");
export const reviewEscalationSeverity = (id, decision, severity, reason) => staffPost(`/api/escalations/${id}/severity`, { decision, severity, reason });
export const updateEscalation = (id, status, note) => staffPost(`/api/escalations/${id}/status`, { status, note });

export function staffStream(audience, handlers, { onOpen, onError } = {}) {
  let es = null, stopped = false, timer = null, lastId = null;
  const connect = async () => {
    try {
      const { ticket } = await post("/api/stream-ticket", { audience });
      if (stopped) return;
      es = new EventSource(`/api/stream?ticket=${encodeURIComponent(ticket)}${lastId === null ? "" : `&lastId=${lastId}`}`);
      es.addEventListener("hello", (ev) => {
        const seq = Number(JSON.parse(ev.data).seq);
        if (lastId === null || seq < lastId) lastId = seq;
      });
      for (const [type, fn] of Object.entries(handlers)) {
        es.addEventListener(type, (ev) => {
          if (ev.lastEventId) lastId = Math.max(lastId ?? 0, Number(ev.lastEventId));
          fn(ev);
        });
      }
      es.onopen = () => onOpen?.();
      es.onerror = () => { es.close(); onError?.(); if (!stopped) timer = setTimeout(connect, 3000); };
    } catch (e) {
      onError?.(e);
      if (!stopped && !SESSION_ERRORS.has(e.code) && e.code !== "forbidden") timer = setTimeout(connect, 5000);
    }
  };
  connect();
  return { close() { stopped = true; clearTimeout(timer); es?.close(); } };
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
    : SESSION_ERRORS.has(e.code)
    ? "Your session ended. Sign in again."
    : e.code === "forbidden"
    ? "Your account's role is not allowed to do this."
    : e.code === "no_credits"
    ? "OpenRouter says this account has no credits for the chosen model. Set OPENROUTER_MODEL=openrouter/free in .env, or add credits, then restart."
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

export const unverifiedOf = (r) => (r?.citations?.sentences ?? []).filter((s) => s.status === "unverified");

export const explainFlag = (flag) => post("/api/explain", {
  problem: CONCEPTS[flag.c], place: flag.a,
  reports: flag.reports.map(slim),
});

export const suggestAction = (flag) => post("/api/suggest", {
  problem: CONCEPTS[flag.c], place: flag.a,
  reports: flag.reports.map(slim),
});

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

export const askUgat = (question, items, flagged) => post("/api/ask", { question, context: buildAskContext(question, items, flagged) });