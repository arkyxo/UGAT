import React, { useCallback, useEffect, useState } from "react";
import { api, stream } from "./api.js";

const CATS = { fire: "Fire", flood: "Flooding", light: "Streetlight out", pothole: "Pothole", garbage: "Garbage pile-up", drain: "Clogged drain", noise: "Noise", dogs: "Stray dogs", sign: "Damaged signage" };
const EVENTS = ["incident.new", "incident.dispatched", "incident.update", "incident.handoff", "escalation.new", "escalation.update", "inbox.update", "station.update"];
const dt = (s) => (s ? new Date(s).toLocaleString("en-PH", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", second: "2-digit" }) : "—");

export default function AdminTools() {
  const [items, setItems] = useState(null);
  const [err, setErr] = useState("");
  const [fix, setFix] = useState(null);
  const [feed, setFeed] = useState([]);
  const [live, setLive] = useState(false);

  const load = useCallback(async () => {
    try { setItems((await api.adminInbox()).items ?? []); setErr(""); }
    catch (e) { setErr(e.detail || e.code || "Could not load the inbox"); }
  }, []);
  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    const add = (t, ev) => {
      let e = {};
      try { e = JSON.parse(ev.data); } catch { }
      const key = `${t}|${JSON.stringify(e.data ?? null)}`;
      setFeed((f) => {
        const top = f[0];
        if (top && top.key === key && Math.abs(new Date(e.at) - new Date(top.at)) < 2000) {
          return [{ ...top, audiences: [...new Set([...top.audiences, e.audience])] }, ...f.slice(1)];
        }
        return [{ key, t, at: e.at ?? new Date().toISOString(), audiences: [e.audience], data: e.data }, ...f].slice(0, 50);
      });
    };
    const handlers = Object.fromEntries(EVENTS.map((t) => [t, (ev) => add(t, ev)]));
    handlers["inbox.update"] = (ev) => { add("inbox.update", ev); load(); };
    const es = stream("all", handlers, { onOpen: () => setLive(true), onError: () => setLive(false) });
    return () => es.close();
  }, [load]);

  async function run(fn) {
    setErr("");
    try { await fn(); await load(); } catch (e) { setErr(e.detail || e.code || "Action failed"); }
  }
  async function clearAll() {
    if (!window.confirm(`Delete all ${items?.length ?? 0} reports from the live inbox? This cannot be undone.`)) return;
    await run(() => api.adminClear());
  }
  async function saveFix() {
    const body = { reason: fix.reason };
    if (fix.c !== fix.orig.c) body.c = fix.c;
    if (fix.a !== fix.orig.a) body.a = fix.a;
    await run(async () => { await api.correctReport(fix.id, body); setFix(null); });
  }

  return (
    <div>
      {err && <div className="err" role="alert">{err}</div>}
      <section className="panel">
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <h3 style={{ margin: 0 }}>Live inbox administration</h3>
          <span className="badge mute">{items?.length ?? 0} reports</span>
          <button className="btn ghost sm" style={{ marginLeft: "auto" }} disabled={!items?.length} onClick={clearAll}>Clear all inbox</button>
        </div>
        {items === null ? <p>Loading…</p> : items.length === 0 ? <p className="empty">The live inbox is empty.</p> : (
          <ul className="timeline" style={{ marginTop: 10 }}>
            {items.map((r) => (
              <li key={r.id} style={{ display: "block" }}>
                <div><b>#{r.id}</b> <span className="t">{dt(r.date)}</span> · {r.from || "—"} · {r.text}</div>
                {fix?.id === r.id ? (
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 6 }}>
                    <select className="pick" value={fix.c} onChange={(e) => setFix({ ...fix, c: e.target.value })} aria-label="Problem category">
                      <option value="" disabled>Choose a category</option>
                      {Object.entries(CATS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </select>
                    <input className="pick" value={fix.a} onChange={(e) => setFix({ ...fix, a: e.target.value })} aria-label="Location" />
                    <input className="pick" style={{ flex: 1, minWidth: 160 }} value={fix.reason} onChange={(e) => setFix({ ...fix, reason: e.target.value })} placeholder="Reason (required)" aria-label="Reason for correction" />
                    <button className="btn sm" disabled={!fix.c || fix.reason.trim().length < 5 || (fix.c === fix.orig.c && fix.a === fix.orig.a)} onClick={saveFix}>Save</button>
                    <button className="btn ghost sm" onClick={() => setFix(null)}>Cancel</button>
                  </div>
                ) : (
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginTop: 4, fontSize: 13 }}>
                    <span>{CATS[r.c] ?? "Unlabelled"} · {r.a || "Unknown"}</span>
                    {r.corrections?.length > 0 && <span className="badge mute">corrected {r.corrections.length}x, was {CATS[r.original?.c] ?? r.original?.c} · {r.original?.a}</span>}
                    <span className={`badge ${r.confirmedAt ? "green" : "mute"}`}>{r.confirmedAt ? "Confirmed" : "Not confirmed"}</span>
                    <span className={`badge ${r.resolvedAt ? "green" : "yellow"}`}>{r.resolvedAt ? "Resolved" : "Open"}</span>
                    <button className="btn ghost sm" onClick={() => setFix({ id: r.id, c: r.c ?? "", a: r.a ?? "", reason: "", orig: { c: r.c ?? "", a: r.a ?? "" } })}>Correct</button>
                    <button className="btn ghost sm" onClick={() => run(() => api.confirmReport(r.id, !r.confirmedAt))}>{r.confirmedAt ? "Undo confirm" : "Confirm"}</button>
                    {!r.resolvedAt && <button className="btn ghost sm" onClick={() => run(() => api.resolveReport(r.id))}>Mark resolved</button>}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="panel">
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          <h3 style={{ margin: 0 }}>All-events live feed</h3>
          <span className={`badge ${live ? "green" : "mute"}`}>{live ? "LIVE" : "OFFLINE"}</span>
        </div>
        {feed.length === 0 ? <p className="empty">No events since you opened this page. Opening this feed is recorded in the audit log.</p> : (
          <ul className="timeline" style={{ marginTop: 10 }}>
            {feed.map((e, i) => <li key={i}><span className="t">{dt(e.at)}</span><span><b>{e.t}</b> {Object.values(e.data ?? {}).map((v) => (v && typeof v === "object" ? [v.ref, v.status].filter(Boolean).join(" ") : v)).join(" · ")} <span style={{ color: "var(--mute)" }}>to {e.audiences.join(", ")}</span></span></li>)}
          </ul>
        )}
      </section>
    </div>
  );
}
