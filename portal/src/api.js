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

async function req(path, opts = {}) {
  const res = await fetch(base + path, {
    ...opts,
    headers: { "content-type": "application/json", authorization: `Bearer ${getToken()}`, ...(opts.headers || {}) },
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
      if (!r.ok) throw Object.assign(new Error(d.error || "login_failed"), { code: d.error });
      return d;
    }),
  me: () => req("/api/me"),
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
  escStatus: (id, status, note) => req(`/api/escalations/${id}/status`, { method: "POST", body: JSON.stringify({ status, note }) }),
  photoUrl: (id) => `${base}/api/incidents/${id}/photo?token=${encodeURIComponent(getToken())}`,
};

export function stream(audience, handlers) {
  const url = `${base}/api/stream?audience=${encodeURIComponent(audience)}&token=${encodeURIComponent(getToken())}`;
  const es = new EventSource(url);
  for (const [type, fn] of Object.entries(handlers)) es.addEventListener(type, fn);
  return es;
}
