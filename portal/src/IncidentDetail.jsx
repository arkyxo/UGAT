import React, { useState } from "react";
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
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [showPhoto, setShowPhoto] = useState(false);

  const canAct = user.role !== "station" || i.stationId === user.stationId;
  const open = ["dispatched", "acknowledged", "responding", "on_scene"].includes(i.status);

  async function run(fn) {
    setBusy(true); setErr("");
    try { await fn(); onChanged(); }
    catch (e) { setErr(e.detail || e.code || "Action failed"); }
    setBusy(false);
  }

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
            <h3>{i.ref} — {TYPES[i.type] ?? i.type} {i.severity && <span className={`badge ${i.severity === "critical" ? "red" : i.severity === "high" ? "orange" : "yellow"}`} style={{ marginLeft: 8 }}>{i.severity.toUpperCase()}</span>}</h3>
            <dl className="kv">
              <dt>Status</dt><dd><StatusLine i={i} /></dd>
              <dt>Location</dt><dd>{i.address || <span className="stale">Not reported</span>}</dd>
              <dt>Coordinates</dt>
              <dd>{i.lat != null ? <>{i.lat.toFixed(5)}, {i.lng.toFixed(5)}{" "}
                {i.mapsLink && <a href={i.mapsLink} target="_blank" rel="noreferrer" style={{ color: "var(--blue)" }}>open map ↗</a>}</>
                : <span className="stale">Not available</span>}</dd>
              <dt>Complainant</dt><dd>{i.from || <span className="stale">Not provided</span>}</dd>
              <dt>Contact</dt><dd>{i.contact || <span className="stale">Not provided</span>}</dd>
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
                  ? <img className="photo" src={api.photoUrl(i.id)} alt="Scene photo sent by the reporter" onError={(e) => { e.currentTarget.style.display = "none"; }} />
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
                {ACTIONS.filter((a) => a.when.includes(i.status)).map((a) => (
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
            {canAct && open && (
              <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginTop: 8 }}>
                <select className="pick" value={reassignTo} onChange={(e) => setReassignTo(e.target.value)}>
                  <option value="">Reassign to station…</option>
                  {stations.filter((s) => s.id !== i.stationId && s.active).map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
                <button className="btn ghost sm" disabled={!reassignTo || busy}
                  onClick={() => run(() => api.reassign(i.id, Number(reassignTo), "hand-off"))}>
                  Hand off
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
