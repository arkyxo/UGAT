import React, { useEffect, useState } from "react";
import { api } from "./api.js";
import { stopAlarm } from "./alarm.js";
import Map from "./Map.jsx";

const TYPES = { fire: "Fire", medical: "Medical emergency", accident: "Road accident", flood: "Flash flood", crime: "Crime / security", other: "Other urgent situation" };

const dt = (s) => (s ? new Date(s).toLocaleString("en-PH", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "—");
const tm = (s) => (s ? new Date(s).toLocaleTimeString("en-PH", { hour: "numeric", minute: "2-digit", second: "2-digit" }) : "—");

const ACTIONS = [
  { when: ["dispatched"], action: "acknowledged", label: "Acknowledge alert", cls: "danger" },
  { when: ["acknowledged"], action: "responding", label: "Units dispatched — en route", cls: "warn" },
  { when: ["responding"], action: "on_scene", label: "Arrived on scene", cls: "warn" },
  { when: ["dispatched", "acknowledged", "responding", "on_scene"], action: "resolved", label: "Mark resolved", cls: "ok" },
];

export default function IncidentDetail({ incident: i, station, user, stations, onBack, onChanged, onAcknowledged }) {
  const [note, setNote] = useState("");
  const [resolveNote, setResolveNote] = useState("");
  const [reassignTo, setReassignTo] = useState("");
  const [handoffTo, setHandoffTo] = useState("");
  const [handoffReason, setHandoffReason] = useState("");
  const [decisionNote, setDecisionNote] = useState("");
  const [contact, setContact] = useState(null);
  const perms = user.permissions ?? [];
  const pending = i.pendingHandoff;
  const incoming = pending && user.role === "station" && pending.to === user.stationId;
  const canCancel = pending && (user.role === "station" ? pending.from === user.stationId : perms.includes("incidents:dispatch"));
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [showPhoto, setShowPhoto] = useState(false);
  const [photoUrl, setPhotoUrl] = useState(null);
  const [photoErr, setPhotoErr] = useState(false);
  useEffect(() => {
    if (!showPhoto) return;
    let live = true, made = null;
    api.photo(i.id).then((u) => { if (live) { made = u; setPhotoUrl(u); } else URL.revokeObjectURL(u); }).catch(() => live && setPhotoErr(true));
    return () => { live = false; if (made) URL.revokeObjectURL(made); };
  }, [showPhoto, i.id]);

  const canAct = user.role !== "station" || i.stationId === user.stationId;
  const open = ["dispatched", "acknowledged", "responding", "on_scene"].includes(i.status);

  async function run(fn) {
    setBusy(true); setErr("");
    try { await fn(); onChanged(); }
    catch (e) { setErr(e.detail || e.code || "Action failed"); }
    setBusy(false);
  }

  const resolveBlocked = Boolean(pending);
  const doAction = (action) =>
    run(async () => {
      await api.action(i.id, action, action === "resolved" ? resolveNote : "");
      if (action === "acknowledged") onAcknowledged();
    });

  return (
    <div>
      <button className="back" onClick={onBack}>← Back to dashboard</button>

      <div className="detail">
        <div>
          <div className="panel">
            <h3>{i.ref} — {TYPES[i.type] ?? i.type} {i.severity && <span className={`badge ${i.severity === "critical" ? "red" : i.severity === "high" ? "orange" : "yellow"}`} style={{ marginLeft: 8 }}>{i.severity.toUpperCase()}</span>}
              {i.severityStatus === "pending_approval" && <span className="badge mute" style={{ marginLeft: 8 }}>AI Suggestion: {i.aiProposedSeverity}</span>}</h3>
            {i.severityStatus === "pending_approval" && perms.includes("escalations:severity") && (
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "6px 0 10px" }}>
                <button className="btn sm" disabled={busy} onClick={() => run(() => api.incSeverity(i.id, "approve"))}>Approve AI severity</button>
                <button className="btn ghost sm" disabled={busy} onClick={() => { const r = window.prompt("Why reject the AI severity?"); if (r?.trim()) run(() => api.incSeverity(i.id, "reject", undefined, r.trim())); }}>Reject</button>
              </div>
            )}
            <dl className="kv">
              <dt>Status</dt><dd><StatusLine i={i} /></dd>
              <dt>Location</dt><dd>{i.address || <span className="stale">Not reported</span>}</dd>
              <dt>Coordinates</dt>
              <dd>{i.lat != null ? <>{i.lat.toFixed(5)}, {i.lng.toFixed(5)}{" "}
                {i.mapsLink && <a href={i.mapsLink} target="_blank" rel="noreferrer" style={{ color: "var(--blue)" }}>open map ↗</a>}</>
                : <span className="stale">Not available</span>}</dd>
              <dt>Complainant</dt><dd>{i.from || <span className="stale">{i.identityHidden ? "Hidden for your role" : "Not provided"}</span>}</dd>
              <dt>Contact</dt><dd>{!i.contactOnFile ? <span className="stale">Not provided</span>
                : contact ? contact
                : perms.includes("data:contact")
                  ? <button className="btn ghost sm" onClick={() => run(async () => setContact((await api.contact(i.id)).contact))}>Show contact (logged)</button>
                  : <span className="stale">Held by operator desk</span>}</dd>
              {i.gpsPrecision === "approximate" && <><dt>GPS</dt><dd className="stale">Rounded to about 11 m for your role</dd></>}
              <dt>Reported</dt><dd>{dt(i.reportedAt)} ({tm(i.reportedAt)})</dd>
              <dt>Description</dt><dd>{i.text}</dd>
              <dt>AI summary</dt><dd>{i.summary || <span className="stale">Not available</span>}</dd>
              <dt>Verification</dt><dd>{i.verifiedBy ? <>Confirmed by {i.verifiedBy} · {dt(i.verifiedAt)}</> : "Pending operator verification"}</dd>
              {i.escRef && <><dt>Escalation</dt><dd>{i.escRef} — recurring problem escalated from UGAT</dd></>}
              {i.stationName && <><dt>Assigned to</dt><dd>{i.stationName}</dd></>}
            </dl>
            {i.photoFileId && (
              <div style={{ marginTop: 12 }}>
                {showPhoto
                  ? photoErr ? <span className="stale">Photo unavailable</span>
                    : photoUrl ? <img className="photo" src={photoUrl} alt="Scene photo sent by the reporter" />
                    : <span className="stale">Loading photo...</span>
                  : <button className="btn ghost sm" onClick={() => setShowPhoto(true)}>View scene photo</button>}
              </div>
            )}
          </div>

          <div className="panel">
            <h3>Response actions</h3>
            {err && <div className="err" role="alert">{err}</div>}
            {["operator", "admin", "executive"].includes(user.role) && ["pending_verification", "verification_required"].includes(i.status) && (
              <div className="btnrow">
                <button className="btn danger" disabled={busy} onClick={() => run(() => api.verify(i.id))}>
                  Confirm{i.type === "fire" ? " & dispatch" : ""}
                </button>
                <button className="btn ghost" disabled={busy} onClick={() => run(() => api.reject(i.id, "Rejected during verification"))}>
                  False alarm
                </button>
              </div>
            )}
            {["operator", "admin", "executive"].includes(user.role) && i.status === "confirmed" && !i.stationId && (
              <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 10 }}>
                <select className="pick" value={reassignTo} onChange={(e) => setReassignTo(e.target.value)}>
                  <option value="">Dispatch to station…</option>
                  {stations.filter((s) => s.active).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
                <button className="btn sm" disabled={!reassignTo || busy} onClick={() => run(() => api.dispatch(i.id, Number(reassignTo)))}>Dispatch</button>
              </div>
            )}
            {!canAct && <p className="stale">This incident is assigned to another station.</p>}
            {canAct && open && (
              <div className="btnrow">
                {ACTIONS.filter((a) => a.when.includes(i.status) && !(a.action === "resolved" && resolveBlocked)).map((a) => (
                  <button key={a.action} className={`btn ${a.cls}`} disabled={busy} onClick={() => doAction(a.action)}>
                    {a.label}
                  </button>
                ))}
              </div>
            )}
            {i.status === "resolved" && <p>Resolved {dt(i.resolvedAt)}{i.resolution ? ` — ${i.resolution}` : ""}.</p>}
            {i.status === "false_alarm" && <p className="stale">Marked false alarm during verification.</p>}
            {open && canAct && i.status !== "dispatched" && (
              <div style={{ marginTop: 6 }}>
                <label className="field" style={{ marginBottom: 8 }}>
                  <span>Resolution note (for “Mark resolved”)</span>
                  <textarea className="note" value={resolveNote} onChange={(e) => setResolveNote(e.target.value)} placeholder="e.g. Fire extinguished, no casualties. Area cleared." />
                </label>
              </div>
            )}
            {pending && (
              <div className="notice" role="status" style={{ marginTop: 10 }}>
                <strong>Handoff pending:</strong> {pending.fromName} to {pending.toName}, requested by {pending.initiatedBy} · {dt(pending.initiatedAt)}. Reason: {pending.reason}
                {(incoming || canCancel) && (
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8, width: "100%" }}>
                    <input className="pick" style={{ flex: 1, minWidth: 180 }} value={decisionNote} onChange={(e) => setDecisionNote(e.target.value)} placeholder={incoming ? "Note (required to reject)" : "Note (optional)"} />
                    {incoming && <button className="btn sm" disabled={busy} onClick={() => run(async () => { await api.decideHandoff(i.id, pending.id, "accept", decisionNote); setDecisionNote(""); })}>Accept handoff</button>}
                    {incoming && <button className="btn ghost sm" disabled={busy || !decisionNote.trim()} onClick={() => run(async () => { await api.decideHandoff(i.id, pending.id, "reject", decisionNote); setDecisionNote(""); })}>Reject</button>}
                    {canCancel && <button className="btn ghost sm" disabled={busy} onClick={() => run(async () => { await api.decideHandoff(i.id, pending.id, "cancel", decisionNote); setDecisionNote(""); })}>Cancel handoff</button>}
                  </div>
                )}
              </div>
            )}
            {canAct && open && !pending && perms.includes("incidents:handoff") && (
              <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginTop: 8 }}>
                <select className="pick" value={handoffTo} onChange={(e) => setHandoffTo(e.target.value)}>
                  <option value="">Hand off to station…</option>
                  {stations.filter((s) => s.id !== i.stationId && s.active).map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
                <input className="pick" style={{ flex: 1, minWidth: 180 }} value={handoffReason} onChange={(e) => setHandoffReason(e.target.value)} placeholder="Reason for handoff (required)" />
                <button className="btn ghost sm" disabled={!handoffTo || !handoffReason.trim() || busy}
                  onClick={() => run(async () => { await api.handoff(i.id, Number(handoffTo), handoffReason.trim()); setHandoffTo(""); setHandoffReason(""); })}>
                  Request handoff
                </button>
              </div>
            )}
          </div>
        </div>

        <div>
          <div className="panel">
            <h3>Location</h3>
            <Map incident={i} station={station} />
          </div>
          <div className="panel">
            <h3>Timeline</h3>
            <ul className="timeline">
              <li><span className="t">{dt(i.reportedAt)}</span><span>Reported via {i.source}</span></li>
              {i.verifiedAt && <li><span className="t">{dt(i.verifiedAt)}</span><span>Verified by {i.verifiedBy}</span></li>}
              {i.dispatchedAt && <li><span className="t">{dt(i.dispatchedAt)}</span><span>Dispatched to {i.stationName ?? "station"}</span></li>}
              {i.acknowledgedAt && <li><span className="t">{dt(i.acknowledgedAt)}</span><span>Alert acknowledged</span></li>}
              {i.rolledAt && <li><span className="t">{dt(i.rolledAt)}</span><span>Units dispatched (en route)</span></li>}
              {i.arrivedAt && <li><span className="t">{dt(i.arrivedAt)}</span><span>Arrived on scene</span></li>}
              {i.resolvedAt && <li><span className="t">{dt(i.resolvedAt)}</span><span>Resolved</span></li>}
            </ul>
            {i.handoffs?.length > 0 && (
              <>
                <h3 style={{ marginTop: 14 }}>Handoff history</h3>
                <ul className="timeline">
                  {i.handoffs.map((h) => (
                    <li key={h.id}>
                      <span className="t">{dt(h.initiatedAt)}</span>
                      <span>{h.fromName} to {h.toName} · {h.status.toUpperCase()} · by {h.initiatedBy} · {h.reason}
                        {h.decidedAt && <em style={{ color: "var(--mute)" }}> · {h.status} by {h.decidedBy} {dt(h.decidedAt)}{h.note ? `: ${h.note}` : ""}</em>}
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
          <div className="panel">
            <h3>Notes</h3>
            {i.notes?.length ? (
              <ul className="timeline">
                {i.notes.map((n, idx) => (
                  <li key={idx}><span className="t">{dt(n.at)}</span><span>{n.text} <em style={{ color: "var(--mute)" }}>— {n.by}</em></span></li>
                ))}
              </ul>
            ) : <p className="stale" style={{ margin: "0 0 10px" }}>No notes yet.</p>}
            {canAct && open && (
              <div>
                <textarea className="note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Add a response note…" />
                <button className="btn ghost sm" style={{ marginTop: 8 }} disabled={!note.trim() || busy}
                  onClick={() => run(async () => { await api.note(i.id, note.trim()); setNote(""); })}>
                  Add note
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function StatusLine({ i }) {
  const label = {
    pending_verification: "Pending verification",
    verification_required: "Verification required — more info needed",
    confirmed: "Confirmed, awaiting dispatch",
    dispatched: "NEW — awaiting acknowledgement",
    acknowledged: "Acknowledged",
    responding: "Responding (en route)",
    on_scene: "On scene",
    resolved: "Resolved",
    false_alarm: "False alarm",
  }[i.status] ?? i.status;
  return <strong>{label}</strong>;
}
