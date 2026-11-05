import React, { useState } from "react";
import { api } from "./api.js";

const SEV = { critical: "red", high: "orange", medium: "yellow", low: "mute" };
const ST = {
  notified: ["yellow", "NOTIFIED"], acknowledged: ["blue", "ACKNOWLEDGED"],
  in_progress: ["orange", "IN PROGRESS"], resolved: ["green", "RESOLVED"],
};
const NEXT = { notified: "acknowledged", acknowledged: "in_progress", in_progress: "resolved" };
const NEXT_LABEL = { acknowledged: "Acknowledge", in_progress: "Start work", resolved: "Resolve" };
const dt = (s) => (s ? new Date(s).toLocaleString("en-PH", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "—");

export default function Escalations({ items, user, onChanged }) {
  const [open, setOpen] = useState(null);
  const [note, setNote] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const canAct = (e) => ["admin", "executive"].includes(user.role) || (user.role === "dept" && user.dept === e.department);

  async function act(id, status) {
    setBusy(true); setErr("");
    try { await api.escStatus(id, status, note); setNote(""); onChanged(); }
    catch (e) { setErr(e.detail || e.code || "Update failed"); }
    setBusy(false);
  }

  if (!items?.length) return <div className="empty">No escalations yet — flagged problems escalated from UGAT's Issues screen appear here.</div>;
  return (
    <div>
      {err && <div className="err" role="alert">{err}</div>}
      {items.map((e) => (
        <div className="panel" key={e.id} style={{ cursor: "pointer" }} onClick={() => setOpen(open === e.id ? null : e.id)}>
          <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
            <strong>{e.ref}</strong>
            <span>{e.problem} — {e.a}</span>
            <span className={`badge ${SEV[e.severity] ?? "mute"}`}>{e.severity}</span>
            <span className={`badge ${ST[e.status]?.[0] ?? "mute"}`}>{ST[e.status]?.[1] ?? e.status}</span>
            <span style={{ marginLeft: "auto", color: "var(--mute)", fontSize: 12 }}>{e.departmentName} · {dt(e.createdAt)}</span>
          </div>
          {open === e.id && (
            <div style={{ marginTop: 12 }} onClick={(ev) => ev.stopPropagation()}>
              <p style={{ margin: "0 0 8px", color: "var(--mute)", fontSize: 13.5 }}>
                {e.summary} · <b>Suggested:</b> {e.resolution} · <b>Notified:</b> {e.notified?.join(", ") || "—"}
              </p>
              <ul className="timeline">
                {e.updates?.map((u, i2) => <li key={i2}><span className="t">{dt(u.at)}</span><span>{u.status} — {u.by}{u.note ? ` · ${u.note}` : ""}</span></li>)}
              </ul>
              {canAct(e) && NEXT[e.status] && (
                <div style={{ display: "flex", gap: 10, marginTop: 10, flexWrap: "wrap" }}>
                  <input className="pick" style={{ flex: 1, minWidth: 180 }} value={note} onChange={(ev) => setNote(ev.target.value)} placeholder="Optional note" />
                  <button className="btn sm" disabled={busy} onClick={() => act(e.id, NEXT[e.status])}>{NEXT_LABEL[NEXT[e.status]]}</button>
                </div>
              )}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
