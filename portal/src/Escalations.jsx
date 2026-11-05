import React, { useState } from "react";
import { api } from "./api.js";

const SEV = { critical: "red", high: "orange", medium: "yellow", low: "mute" };
const ST = {
  notified: ["yellow", "NOTIFIED"], acknowledged: ["blue", "ACKNOWLEDGED"],
  in_progress: ["orange", "IN PROGRESS"], resolved: ["green", "RESOLVED"], reopened: ["red", "REOPENED"],
};
const NEXT = { notified: "acknowledged", acknowledged: "in_progress", in_progress: "resolved", resolved: "reopened", reopened: "acknowledged" };
const NEXT_LABEL = { acknowledged: "Acknowledge", in_progress: "Start work", resolved: "Resolve", reopened: "Reopen (problem returned)" };
const dt = (s) => (s ? new Date(s).toLocaleString("en-PH", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "—");

export default function Escalations({ items, user, onChanged }) {
  const [open, setOpen] = useState(null);
  const [note, setNote] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const [sevPick, setSevPick] = useState("");
  const canReview = (user.permissions ?? []).includes("escalations:severity");
  async function review(id, decision) {
    setBusy(true); setErr("");
    try { await api.escSeverity(id, decision, sevPick || undefined, note); setNote(""); setSevPick(""); onChanged(); }
    catch (e) { setErr(e.detail || e.code || "Severity review failed"); }
    setBusy(false);
  }
  const canAct = (e) => (user.permissions ?? []).includes("escalations:update") && (user.role !== "dept" || user.dept === e.department);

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
            <span className={`badge ${SEV[e.routingSeverity ?? e.severity] ?? "mute"}`}>{e.routingSeverity ?? e.severity}</span>
            {e.severityStatus === "pending_approval" && <span className="badge mute">AI suggests {e.aiProposedSeverity}, awaiting approval</span>}
            <span className={`badge ${ST[e.status]?.[0] ?? "mute"}`}>{ST[e.status]?.[1] ?? e.status}</span>
            <span style={{ marginLeft: "auto", color: "var(--mute)", fontSize: 12 }}>{e.departmentName} · {dt(e.createdAt)}</span>
          </div>
          {open === e.id && (
            <div style={{ marginTop: 12 }} onClick={(ev) => ev.stopPropagation()}>
              <p style={{ margin: "0 0 8px", color: "var(--mute)", fontSize: 13.5 }}>
                {e.summary} · <b>Suggested:</b> {e.resolution} · <b>Notified:</b> {e.notified?.join(", ") || "—"}
              </p>
              {e.reopenings?.length > 0 && (
                <p style={{ margin: "0 0 8px", fontSize: 13.5 }}><b>Reopened {e.reopenings.length} time{e.reopenings.length > 1 ? "s" : ""}.</b> Previous resolutions are kept below.</p>
              )}
              <p style={{ margin: "0 0 8px", fontSize: 13.5 }}>
                <b>Severity:</b> routing uses <b>{e.routingSeverity ?? e.severity}</b>
                {e.aiProposedSeverity ? <> · AI Suggestion: {e.aiProposedSeverity}</> : <> · keyword rule only</>}
                {e.severityReview && <> · {e.severityStatus} by {e.severityReview.by} {dt(e.severityReview.at)}{e.severityReview.reason ? `: ${e.severityReview.reason}` : ""}</>}
              </p>
              {canReview && e.severityStatus === "pending_approval" && (
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "0 0 10px" }}>
                  <button className="btn sm" disabled={busy} onClick={() => review(e.id, "approve")}>Approve AI severity ({e.aiProposedSeverity})</button>
                  <select className="pick" value={sevPick} onChange={(ev) => setSevPick(ev.target.value)} aria-label="Override severity">
                    <option value="">Override to…</option>
                    {["low", "medium", "high", "critical"].map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                  <button className="btn ghost sm" disabled={busy || !sevPick || !note.trim()} onClick={() => review(e.id, "override")}>Override</button>
                  <button className="btn ghost sm" disabled={busy || !note.trim()} onClick={() => review(e.id, "reject")}>Reject AI severity</button>
                </div>
              )}
              <ul className="timeline">
                {e.updates?.map((u, i2) => <li key={i2}><span className="t">{dt(u.at)}</span><span>{u.status} — {u.by}{u.note ? ` · ${u.note}` : ""}</span></li>)}
              </ul>
              {canAct(e) && NEXT[e.status] && (
                <div style={{ display: "flex", gap: 10, marginTop: 10, flexWrap: "wrap" }}>
                  <input className="pick" style={{ flex: 1, minWidth: 180 }} value={note} onChange={(ev) => setNote(ev.target.value)} placeholder={NEXT[e.status] === "reopened" ? "Why is it being reopened? (required)" : "Optional note"} />
                  <button className="btn sm" disabled={busy || (NEXT[e.status] === "reopened" && !note.trim())} onClick={() => act(e.id, NEXT[e.status])}>{NEXT_LABEL[NEXT[e.status]]}</button>
                </div>
              )}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
