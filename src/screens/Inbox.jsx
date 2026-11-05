import { CONCEPTS } from "../engine/lexicon.js";
import React, { useCallback, useEffect, useState } from "react";
import { useLoadStage } from "../hooks/useLoadStage.js";
import { Trash2, Inbox as InboxIcon, Bot, Check, Camera, ShieldCheck, Undo2 } from "lucide-react";
import PageHeader from "../components/PageHeader.jsx";
import StatusBadge from "../components/StatusBadge.jsx";
import EmptyState from "../components/EmptyState.jsx";
import { fetchInbox, resolveInboxItem, confirmInboxItem, clearInbox, inboxToDataset, can, fetchPhoto, friendlyError, correctInboxItem } from "../api/client.js";
import { fmt } from "../engine/format.js";
import { reportVerdict, VERDICTS } from "../engine/verdict.js";

const ORDER = { high: 0, medium: 1, low: 2 };

const km = (m) => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${m} m`);

function photoChecks(p) {
  const out = [{ cls: "ok", text: "Live camera" }];
  const g = p.gpsCheck ?? {};
  if (!p.gps) out.push({ cls: "warn", text: "No GPS" });
  else if (g.status === "near") out.push({ cls: "ok", text: `${km(g.meters)} from typed place` });
  else if (g.status === "far") out.push({ cls: "warn", text: `${km(g.meters)} from typed place` });
  else if (g.status === "not_found") out.push({ cls: "warn", text: "Typed place not found near GPS" });
  else if (g.status === "pending") out.push({ cls: "muted", text: "Checking GPS..." });
  else out.push({ cls: "muted", text: "GPS attached" });
  if (p.duplicateOf) out.push({ cls: "err", text: `Same photo as report #${p.duplicateOf.id}` });
  const ai = p.ai ?? {};
  if (ai.status === "pending") out.push({ cls: "muted", text: "AI check..." });
  else if (ai.status === "done") {
    if (ai.screen === "yes") out.push({ cls: "err", text: "AI: looks like a photo of a screen" });
    if (ai.generated === "yes") out.push({ cls: "err", text: "AI: looks AI-generated or edited" });
    if (ai.matches === "yes") out.push({ cls: "ok", text: "AI: matches report" });
    else if (ai.matches === "no") out.push({ cls: "warn", text: "AI: may not match report" });
    else out.push({ cls: "muted", text: "AI: unclear" });
  }
  return out;
}

function VerdictCell({ r }) {
  const v = reportVerdict(r);
  return (
    <span className="photochecks">
      <span className={`badge ${VERDICTS[v.level].cls}`}>{VERDICTS[v.level].label}</span>
      {v.reasons.map((t) => <span key={t} className="note verdictwhy">{t}</span>)}
    </span>
  );
}

function AuthPhoto({ id, title }) {
  const [url, setUrl] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true, made = null;
    fetchPhoto(id).then((u) => { if (live) { made = u; setUrl(u); } else URL.revokeObjectURL(u); }).catch(() => live && setFailed(true));
    return () => { live = false; if (made) URL.revokeObjectURL(made); };
  }, [id]);
  if (failed) return <span className="note">Photo unavailable</span>;
  if (!url) return <span className="note">Loading photo...</span>;
  return (
    <a href={url} target="_blank" rel="noreferrer" title={title}>
      <img className="photothumb" src={url} alt={`Photo for report ${id}`} />
    </a>
  );
}

function PhotoCell({ r }) {
  const p = r.photo;
  if (!p) return <span className="note">-</span>;
  const g = p.gpsCheck ?? {};
  const details = [
    `Taken ${fmt(new Date(p.takenAt))}`,
    g.near && `Near: ${g.near}`,
    g.matched && `Typed place matched: ${g.matched}`,
    p.ai?.note && `AI: ${p.ai.note}`,
  ].filter(Boolean).join("\n");
  return (
    <div className="photocell">
      <AuthPhoto id={r.id} title={details} />
      <span className="photochecks">
        {photoChecks(p).map((c) => <span key={c.text} className={`badge ${c.cls}`}>{c.text}</span>)}
        {p.gps && (
          <a className="note" href={`https://www.openstreetmap.org/?mlat=${p.gps.lat}&mlon=${p.gps.lng}#map=18/${p.gps.lat}/${p.gps.lng}`} target="_blank" rel="noreferrer">
            View photo location
          </a>
        )}
      </span>
    </div>
  );
}

export default function Inbox({ onUse, user }) {
  const canConfirm = can(user, "confirm"), canResolve = can(user, "resolve"), canClear = can(user, "clear"), canCorrect = can(user, "reports:correct");
  const [fix, setFix] = useState(null);
  async function saveFix() {
    try {
      const body = { reason: fix.reason };
      if (fix.c !== fix.orig.c) body.c = fix.c;
      if (fix.a !== fix.orig.a) body.a = fix.a;
      await correctInboxItem(fix.id, body);
      setFix(null);
      load();
    } catch (e) { setErr(e.detail || friendlyError(e)); }
  }
  const [inbox, setInbox] = useState(null);
  const [err, setErr] = useState("");
  const loading = inbox === null && !err;
  const { stage, secs } = useLoadStage(loading);

  const load = useCallback(async () => {
    try {
      setInbox(await fetchInbox());
      setErr("");
    } catch {
      setErr("Could not reach the UGAT server. Is the API running (npm run dev or npm run server)?");
    }
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(load, 8000);
    return () => clearInterval(t);
  }, [load]);

  const items = (inbox?.items ?? []).map((i) => ({
    ...i,
    date: new Date(i.date),
    resolvedAt: i.resolvedAt ? new Date(i.resolvedAt) : null,
  }));
  const confirmedCount = items.filter((i) => i.confirmedAt).length;
  const sorted = [...items].sort((a, b) => (ORDER[a.priority] ?? 3) - (ORDER[b.priority] ?? 3) || b.date - a.date);

  async function clearAll() {
    if (!window.confirm(`Delete all ${items.length} reports from the live inbox? This cannot be undone.`)) return;
    try {
      await clearInbox();
      await load();
    } catch (e) {
      setErr(e.status ? friendlyError(e) : "Could not clear the inbox. Is the API running?");
    }
  }

  async function setConfirm(id, confirmed) {
    try {
      await confirmInboxItem(id, confirmed);
      const data = await fetchInbox();
      setInbox(data);
      const { reports, labels } = inboxToDataset(data.items);
      onUse(reports, labels);
    } catch (e) {
      setErr(e.status === 404 && !e.code
        ? "The API server is running old code without the Confirm feature. Stop npm run dev with Ctrl+C and start it again."
        : e.code === "not_found" ? "That report no longer exists. The inbox will refresh."
        : e.status === 401 || e.status === 403 ? friendlyError(e) : "Could not update the report. Is the API running?");
    }
  }

  return (
    <>
      <PageHeader title="Live Inbox">
        Reports residents send through the UGAT Telegram bot arrive here. Each message is read and
        tagged high, medium or low priority, then joins the report stream for return detection.
      </PageHeader>

      {err && (
        <div className="panel" role="alert">
          <p className="errrow" style={{ margin: 0 }}>{err}</p>
        </div>
      )}

      {inbox && !inbox.configured && (
        <div className="panel">
          <h2><Bot size={15} aria-hidden="true" /> Telegram bot not connected</h2>
          <p className="note" style={{ marginTop: 0 }}>
            Create a bot with @BotFather in Telegram, paste the token as <code>TELEGRAM_BOT_TOKEN</code> in
            your <code>.env</code>, and restart the server. Messages to the bot will show up here automatically.
          </p>
        </div>
      )}

      {inbox?.configured && !inbox.photos && (
        <div className="panel">
          <h2><Camera size={15} aria-hidden="true" /> Camera photos are off</h2>
          <p className="note" style={{ marginTop: 0 }}>
            Start a Cloudflare tunnel to port 8788, paste its https link as <code>PUBLIC_URL</code> in
            your <code>.env</code>, and restart the server. The bot will then offer a camera-only "Take photo" button (see README).
          </p>
        </div>
      )}

      <div className="panel">
        <div className="panelhead">
          <h2>
            <InboxIcon size={15} aria-hidden="true" /> Incoming reports{" "}
            {inbox?.bot?.username && <span className="count">via @{inbox.bot.username}</span>}
          </h2>
          <span className="statsrow">
            {items.length > 0 && (
              <span className="count">{confirmedCount} of {items.length} confirmed, counted in Reports analysed</span>
            )}
            {items.length > 0 && canClear && (
              <button className="btn ghost sm" onClick={clearAll}>
                <Trash2 size={14} aria-hidden="true" /> Clear all
              </button>
            )}

          </span>
        </div>

        {loading ? (
          <>
            {stage >= 1 && (
              <div className="skrows" aria-hidden="true">
                <div className="skline" /><div className="skline" /><div className="skline" />
              </div>
            )}
            {stage === 2 && (
              <>
                <div className="progbar" role="progressbar" aria-label="Loading inbox" />
                <p className="note" role="status">Still trying to reach the server — {secs}s so far. Check that the API is running.</p>
              </>
            )}
          </>
        ) : items.length === 0 ? (
          <EmptyState title="No reports yet">
            {inbox?.configured
              ? "Send a message to the Telegram bot and it will appear here in a few seconds."
              : "Connect the Telegram bot first, then reports will appear here."}
          </EmptyState>
        ) : (
          <div className="tw cardsm">
            <table>
              <thead>
                <tr><th>Received</th><th>From</th><th>Report</th><th>Place</th><th>Photo</th><th>Real?</th><th>Priority</th><th>LGU</th><th>Status</th></tr>
              </thead>
              <tbody>
                {sorted.map((r) => (
                  <tr key={r.id}>
                    <td data-label="Received">{fmt(r.date)}</td>
                    <td data-label="From">{r.from || (r.fromHidden ? "Hidden for your role" : "-")}</td>
                    <td data-label="Report">{r.text}</td>
                    <td data-label="Place">
                      {fix?.id === r.id ? (
                        <span className="fixform">
                          <select className="pick" value={fix.c ?? ""} onChange={(e) => setFix({ ...fix, c: e.target.value })} aria-label="Problem category">
                            {Object.entries(CONCEPTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                          </select>
                          <input className="pick" value={fix.a} onChange={(e) => setFix({ ...fix, a: e.target.value })} aria-label="Location" />
                          <input className="pick" value={fix.reason} onChange={(e) => setFix({ ...fix, reason: e.target.value })} placeholder="Reason (required)" aria-label="Reason for correction" />
                          <button className="btn sm" disabled={fix.reason.trim().length < 5 || (fix.c === fix.orig.c && fix.a === fix.orig.a)} onClick={saveFix}>Save</button>
                          <button className="btn ghost flush" onClick={() => setFix(null)}>Cancel</button>
                        </span>
                      ) : (
                        <>
                          {r.c && CONCEPTS[r.c] ? `${CONCEPTS[r.c]} · ` : ""}{r.a || "Unknown"}
                          {r.corrections?.length > 0 && <span className="note" title={r.corrections.map((x) => `${x.by}: ${x.reason}`).join("\n")}> (corrected {r.corrections.length}x, was {CONCEPTS[r.original?.c] ?? r.original?.c} · {r.original?.a})</span>}
                          {canCorrect && <button className="btn ghost flush" onClick={() => setFix({ id: r.id, c: r.c ?? "other", a: r.a ?? "", reason: "", orig: { c: r.c ?? "other", a: r.a ?? "" } })}>Correct</button>}
                        </>
                      )}
                    </td>
                    <td data-label="Photo"><PhotoCell r={r} /></td>
                    <td data-label="Real?"><VerdictCell r={r} /></td>
                    <td data-label="Priority"><StatusBadge tone={r.priority} /></td>
                    <td data-label="LGU">
                      {r.confirmedAt ? (
                        <span className="confirmcell">
                          <StatusBadge tone="resolved">Confirmed {fmt(new Date(r.confirmedAt))}</StatusBadge>
                          {canConfirm && (
                            <button className="btn ghost flush" onClick={() => setConfirm(r.id, false)}>
                              <Undo2 size={13} aria-hidden="true" /> Undo
                            </button>
                          )}
                        </span>
                      ) : !canConfirm ? (
                        <StatusBadge tone="open">Not confirmed</StatusBadge>
                      ) : (
                        <button className="btn ghost flush" onClick={() => setConfirm(r.id, true)}>
                          <ShieldCheck size={13} aria-hidden="true" /> Confirm
                        </button>
                      )}
                    </td>
                    <td data-label="Status">
                      {r.resolvedAt ? (
                        <StatusBadge tone="resolved">Resolved {fmt(r.resolvedAt)}</StatusBadge>
                      ) : !canResolve ? (
                        <StatusBadge tone="open" />
                      ) : (
                        <button
                          className="btn ghost flush"
                          onClick={async () => { try { await resolveInboxItem(r.id); load(); } catch (e) { setErr(friendlyError(e)); } }}
                        >
                          <Check size={13} aria-hidden="true" /> Mark resolved
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {items.length > 0 && (
          <p className="note">
            The AI reads each message to assign its priority; keyword matching is used when no model is
            connected. Press "Confirm" once the LGU accepts a report: it goes straight into the Overview's
            analysis and "Reports analysed" count. Only confirmed reports are counted. "Mark resolved" lets you test return detection: if a similar report arrives after
            a resolution, UGAT flags the problem as returning. Photos can only be taken with the live
            camera inside Telegram; the badges and the "Real?" verdict are AI-assisted evidence for review, not an automatic decision.
          </p>
        )}
      </div>
    </>
  );
}