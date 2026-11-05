const base = import.meta.env.VITE_API_BASE || "";

export function getToken() {
  try { return localStorage.getItem("ugat-erp-token") || ""; } catch { return ""; }
}
export function setSession(token, user) {
  try {
    localStorage.setItem("ugat-erp-token", token);
    localStorage.setItem("ugat-erp-user", JSON.stringify(user));
  } catch { }
}
export function getUser() {
  try { return JSON.parse(localStorage.getItem("ugat-erp-user") || "null"); } catch { return null; }
}
export function clearSession() {
  try { localStorage.removeItem("ugat-erp-token"); localStorage.removeItem("ugat-erp-user"); } catch {}
}

const SESSION_ERRORS = new Set(["sign_in_required", "session_expired"]);
export const isSessionError = (e) => SESSION_ERRORS.has(e?.code);

const authHeader = () => (getToken() ? { authorization: `Bearer ${getToken()}` } : {});

async function req(path, opts = {}) {
  const res = await fetch(base + path, {
    ...opts,
    headers: { "content-type": "application/json", ...authHeader(), ...(opts.headers || {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = new Error(data.error || "request_failed");
    e.code = data.error;
    e.detail = data.detail;
    throw e;
  }
  return data;
}

export const api = {
  login: (username, pin) =>
    fetch(base + "/api/login", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ username, pin }),
    }).then(async (r) => {
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw Object.assign(new Error(d.error || "login_failed"), { code: d.error, retryAfterSec: d.retryAfterSec });
      return d;
    }),
  me: () => req("/api/me"),
  logout: () => req("/api/logout", { method: "POST", body: "{}" }).catch(() => {}),
  incidents: () => req("/api/incidents"),
  incident: (id) => req(`/api/incidents/${id}`),
  action: (id, action, note) => req(`/api/incidents/${id}/action`, { method: "POST", body: JSON.stringify({ action, note }) }),
  reassign: (id, stationId, reason) => req(`/api/incidents/${id}/reassign`, { method: "POST", body: JSON.stringify({ stationId, reason }) }),
  note: (id, text) => req(`/api/incidents/${id}/notes`, { method: "POST", body: JSON.stringify({ text }) }),
  stations: () => req("/api/stations"),
  verify: (id) => req(`/api/incidents/${id}/verify`, { method: "POST", body: "{}" }),
  reject: (id, reason) => req(`/api/incidents/${id}/reject`, { method: "POST", body: JSON.stringify({ reason }) }),
  dispatch: (id, stationId) => req(`/api/incidents/${id}/dispatch`, { method: "POST", body: JSON.stringify({ stationId }) }),
  escalations: () => req("/api/escalations"),
  handoff: (id, toStationId, reason) => req(`/api/incidents/${id}/handoffs`, { method: "POST", body: JSON.stringify({ toStationId, reason }) }),
  decideHandoff: (id, hid, decision, note) => req(`/api/incidents/${id}/handoffs/${hid}/${decision}`, { method: "POST", body: JSON.stringify({ note }) }),
  contact: (id) => req(`/api/incidents/${id}/contact`),
  adminInbox: () => req("/api/admin/inbox"),
  adminClear: () => req("/api/admin/inbox", { method: "DELETE" }),
  correctReport: (id, body) => req(`/api/inbox/${id}/correct`, { method: "POST", body: JSON.stringify(body) }),
  confirmReport: (id, confirmed) => req(`/api/inbox/${id}/confirm`, { method: "POST", body: JSON.stringify({ confirmed }) }),
  resolveReport: (id) => req(`/api/inbox/${id}/resolve`, { method: "POST", body: "{}" }),
  escSeverity: (id, decision, severity, reason) => req(`/api/escalations/${id}/severity`, { method: "POST", body: JSON.stringify({ decision, severity, reason }) }),
  incSeverity: (id, decision, severity, reason) => req(`/api/incidents/${id}/severity`, { method: "POST", body: JSON.stringify({ decision, severity, reason }) }),
  escStatus: (id, status, note) => req(`/api/escalations/${id}/status`, { method: "POST", body: JSON.stringify({ status, note }) }),
  photo: async (id) => {
    const res = await fetch(`${base}/api/incidents/${id}/photo`, { headers: authHeader() });
    if (!res.ok) throw Object.assign(new Error("photo_unavailable"), { status: res.status });
    return URL.createObjectURL(await res.blob());
  },
};

export function stream(audience, handlers, { onOpen, onError } = {}) {
  let es = null, stopped = false, timer = null, lastId = null;
  const connect = async () => {
    try {
      const { ticket } = await req("/api/stream-ticket", { method: "POST", body: JSON.stringify({ audience }) });
      if (stopped) return;
      es = new EventSource(`${base}/api/stream?ticket=${encodeURIComponent(ticket)}${lastId === null ? "" : `&lastId=${lastId}`}`);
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
      if (!stopped && !isSessionError(e) && e.code !== "forbidden") timer = setTimeout(connect, 5000);
    }
  };
  connect();
  return { close() { stopped = true; clearTimeout(timer); es?.close(); } };
}
