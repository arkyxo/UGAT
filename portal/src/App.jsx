import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, stream, getUser, setSession, clearSession } from "./api.js";
import { enableAlarm, alarmEnabled, startAlarm, stopAlarm, testAlarm } from "./alarm.js";
import { Bell, BellRing, Siren, Headset, Clock3, FileCheck2, Lightbulb, TriangleAlert, X, Building2, ShieldCheck, Plus, Activity, ChevronRight, ChevronDown } from "lucide-react";
import IncidentDetail from "./IncidentDetail.jsx";
import Escalations from "./Escalations.jsx";

const TYPES = { fire: "Fire", medical: "Medical", accident: "Accident", flood: "Flash flood", crime: "Crime", other: "Urgent" };

const badgeFor = (s) => ({
  dispatched: ["red", "NEW"],
  acknowledged: ["orange", "ACKNOWLEDGED"],
  responding: ["orange", "EN ROUTE"],
  on_scene: ["orange", "ON SCENE"],
  resolved: ["green", "RESOLVED"],
  confirmed: ["yellow", "CONFIRMED"],
  pending_verification: ["yellow", "VERIFYING"],
  verification_required: ["yellow", "NEEDS INFO"],
  false_alarm: ["mute", "FALSE ALARM"],
}[s] ?? ["mute", s.toUpperCase()]);

function Empty({ icon: Icon, tint, title, sub }) {
  return (
    <div className="empty">
      <span className={`eic ${tint}`}><Icon size={26} aria-hidden="true" /></span>
      <div><div className="et">{title}</div><div className="es">{sub}</div></div>
    </div>
  );
}

function Card({ i, onOpen }) {
  const [cls, label] = badgeFor(i.status);
  const kind = i.status === "dispatched" ? "new" : ["acknowledged", "responding", "on_scene"].includes(i.status) ? "active" : "done";
  return (
    <button className={`card ${kind}`} onClick={() => onOpen(i.id)}>
      <span className="ref">{i.ref}<span className={`badge ${cls}`}>{label}</span></span>
      <span className="where">{i.address || "Location not reported"}</span>
      <span className="what">{i.summary || i.text}</span>
      <span className="meta">
        <span>{TYPES[i.type] ?? i.type}</span>
        <span>{new Date(i.reportedAt).toLocaleString("en-PH", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</span>
        {i.from && <span>by {i.from}</span>}
      </span>
    </button>
  );
}

const DEMO_ACCOUNTS = [
  { u: "bfp-1", label: "BFP Central Fire Station" },
  { u: "bfp-2", label: "BFP North Sub-Station" },
  { u: "bfp-3", label: "BFP South Sub-Station" },
  { u: "operator", label: "Operator desk (all incidents)" },
  { u: "infra-head", label: "Infrastructure Head (escalations)" },
  { u: "mayor", label: "City Administrator" },
];
const DEMO_PIN = import.meta.env.VITE_DEMO_PIN || "ugat-demo";

export default function App() {
  const [user, setUser] = useState(getUser());
  const [data, setData] = useState(null);
  const [conn, setConn] = useState("connecting");
  const [sel, setSel] = useState(null);
  const [esc, setEsc] = useState([]);
  const [tab, setTab] = useState("incidents");
  const [armed, setArmed] = useState(alarmEnabled());
  const [err, setErr] = useState("");
  const [mutedHide, setMutedHide] = useState(false);
  const [showAllDone, setShowAllDone] = useState(false);
  const esRef = useRef(null);

  const signInAs = useCallback(async (username) => {
    try {
      const { token, user: u } = await api.login(username, DEMO_PIN);
      setSession(token, u);
      setUser(u);
      setSel(null);
    } catch {
      setTimeout(() => signInAs(username), 3000);
    }
  }, []);

  useEffect(() => {
    if (!user) signInAs(localStorage.getItem("ugat-erp-account") || "bfp-1");
  }, [user]);

  const audience = user?.role === "station" ? `station:${user.stationId}` : user?.role === "dept" ? `dept:${user.dept}` : "operators";

  const load = useCallback(async () => {
    try {
      setData(await api.incidents());
      if (user?.role !== "station") setEsc((await api.escalations()).items ?? []);
      setErr("");
    } catch (e) {
      if (e.code === "sign_in_required") { clearSession(); setUser(null); return; }
      setErr("Could not reach the UGAT server.");
    }
  }, [user?.role]);

  useEffect(() => {
    if (!user) return;
    load();
    const es = stream(audience, {
      "incident.dispatched": () => { load(); startAlarm(); },
      "incident.new": () => load(),
      "incident.update": () => load(),
      "escalation.new": () => load(),
      "escalation.update": () => load(),
    });
    esRef.current = es;
    es.onopen = () => { setConn("live"); load(); };
    es.onerror = () => setConn("down");
    return () => { es.close(); stopAlarm(); };
  }, [user?.username]);

  const items = useMemo(() => [...(data?.items ?? [])].sort((a, b) => new Date(b.reportedAt) - new Date(a.reportedAt)), [data]);
  const station = useMemo(() => data?.stations?.find((s) => s.id === user?.stationId) ?? null, [data, user]);
  const fresh = items.filter((i) => i.status === "dispatched");
  const active = items.filter((i) => ["acknowledged", "responding", "on_scene", "confirmed"].includes(i.status));
  const doneAll = items.filter((i) => ["resolved", "false_alarm"].includes(i.status));
  const done = showAllDone ? doneAll : doneAll.slice(0, 12);
  const pending = items.filter((i) => ["pending_verification", "verification_required"].includes(i.status));

  useEffect(() => {
    if (fresh.length) startAlarm();
    else stopAlarm();
  }, [fresh.length, user?.username]);

  useEffect(() => {
    const onVis = () => { if (!document.hidden && fresh.length) startAlarm(); };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [fresh.length]);

  if (!user) {
    return <div className="login"><div className="logincard"><h1>Emergency Response Portal</h1><p className="loginsub">Connecting to UGAT…</p></div></div>;
  }

  const selIncident = sel != null ? items.find((i) => i.id === sel) : null;
  if (sel != null && !selIncident) setSel(null);

  async function acknowledgeAll() {
    try {
      for (const i of fresh) await api.action(i.id, "acknowledged", "");
    } catch { }
    stopAlarm();
    load();
  }

  return (
    <div className="shell">
      <header className="top">
        <img className="logo" src="/ugat-logo.png" alt="UGAT" />
        <div>
          <h1>Emergency Response Portal</h1>
          <div className="sub">{station?.name ?? (user.role === "operator" ? "Verification & dispatch desk" : user.name)}</div>
        </div>
        <div className="topright">
          <span className={`conn ${conn}`}><span className="dot" />{conn === "live" ? "Live feed" : conn === "down" ? "Reconnecting…" : "Connecting…"}</span>
          {!armed && (
            <button className="btn danger sm" onClick={() => setArmed(enableAlarm())}>
              <Bell size={15} aria-hidden="true" /> Enable alarm sound
            </button>
          )}
          {armed && (
            <button className="btn ghost sm" onClick={() => testAlarm()} aria-label="Test alarm" title="Test alarm">
              <BellRing size={15} aria-hidden="true" />
            </button>
          )}
          <label className="pickwrap">
            <Building2 size={15} aria-hidden="true" />
            <select
              className="pick"
              value={user.username}
              aria-label="Switch station"
              onChange={(e) => { try { localStorage.setItem("ugat-erp-account", e.target.value); } catch {} signInAs(e.target.value); }}
            >
              {DEMO_ACCOUNTS.map((a) => <option key={a.u} value={a.u}>{a.label}</option>)}
              {!DEMO_ACCOUNTS.some((a) => a.u === user.username) && <option value={user.username}>{user.name}</option>}
            </select>
          </label>
          <span className="userchip"><ShieldCheck size={15} aria-hidden="true" />{user.name}</span>
        </div>
      </header>

      <main className="main">
        {!armed && !mutedHide && (
          <div className="notice" role="status">
            <TriangleAlert size={20} className="warnic" aria-hidden="true" />
            <strong>Alarm is muted.</strong>
            <span className="nt">Browsers block sound until you click —</span>
            <button className="btn danger sm" onClick={() => setArmed(enableAlarm())}>Enable emergency alarm</button>
            <span className="tip"><Lightbulb size={15} aria-hidden="true" />New incidents still appear below and flash the banner even without sound.</span>
            <button className="x" onClick={() => setMutedHide(true)} aria-label="Dismiss"><X size={16} /></button>
          </div>
        )}

        {fresh.length > 0 && (
          <div className="alarmbar" role="alert">
            <span>NEW EMERGENCY — {fresh.length} incident{fresh.length > 1 ? "s" : ""} awaiting acknowledgement</span>
            <button className="btn sm" onClick={acknowledgeAll}>Acknowledge</button>
          </div>
        )}

        {err && <div className="err" role="alert">{err}</div>}

        {user.role !== "station" && (
          <div className="btnrow" role="tablist" style={{ marginTop: 0 }}>
            <button className={`btn sm ${tab === "incidents" ? "" : "ghost"}`} onClick={() => setTab("incidents")}>Incidents</button>
            <button className={`btn sm ${tab === "escalations" ? "" : "ghost"}`} onClick={() => setTab("escalations")}>Escalations{esc.length ? ` (${esc.length})` : ""}</button>
          </div>
        )}

        {tab === "escalations" && user.role !== "station" ? (
          <Escalations items={esc} user={user} onChanged={load} />
        ) : selIncident ? (
          <IncidentDetail
            incident={selIncident}
            station={station}
            user={user}
            stations={data?.stations ?? []}
            onBack={() => setSel(null)}
            onChanged={() => { load(); }}
            onAcknowledged={() => { if (!fresh.some((f) => f.id !== selIncident.id)) stopAlarm(); }}
          />
        ) : (
          <>
            {pending.length > 0 && (
              <section className="sectcard">
                <div className="sechead">
                  <span className="secicon yellow"><TriangleAlert size={22} aria-hidden="true" /></span>
                  <h2>Under verification</h2>
                  <span className="badge yellow">{pending.length}</span>
                  <span className="secpill yellow"><Activity size={14} aria-hidden="true" />Awaiting review</span>
                </div>
                <div className="cards">{pending.map((i) => <Card key={i.id} i={i} onOpen={setSel} />)}</div>
              </section>
            )}
            <section className="sectcard">
              <div className="sechead">
                <span className="secicon red"><Siren size={22} aria-hidden="true" /></span>
                <h2>Incoming Alerts</h2>
                <span className="badge red">{fresh.length}</span>
                <span className="secpill green"><Plus size={14} aria-hidden="true" />Real-time updates</span>
              </div>
              {fresh.length === 0
                ? <Empty icon={Siren} tint="red" title="No new alerts." sub="This panel updates live — no refresh needed." />
                : <div className="cards">{fresh.map((i) => <Card key={i.id} i={i} onOpen={setSel} />)}</div>}
            </section>
            <section className="sectcard">
              <div className="sechead">
                <span className="secicon orange"><Headset size={22} aria-hidden="true" /></span>
                <h2>Active Responses</h2>
                <span className="badge orange">{active.length}</span>
                <span className="secpill orange"><Activity size={14} aria-hidden="true" />Monitoring…</span>
              </div>
              {active.length === 0
                ? <Empty icon={Headset} tint="orange" title="Nothing in progress." sub="All systems are clear for now." />
                : <div className="cards">{active.map((i) => <Card key={i.id} i={i} onOpen={setSel} />)}</div>}
            </section>
            <section className="sectcard">
              <div className="sechead">
                <span className="secicon green"><Clock3 size={22} aria-hidden="true" /></span>
                <h2>Recent History</h2>
                <span className="badge green">{doneAll.length}</span>
                {doneAll.length > 12 && (
                  <button className="secpill" onClick={() => setShowAllDone((v) => !v)}>
                    {showAllDone ? <>Show less<ChevronDown size={14} aria-hidden="true" /></> : <>View all<ChevronRight size={14} aria-hidden="true" /></>}
                  </button>
                )}
              </div>
              {done.length === 0
                ? <Empty icon={FileCheck2} tint="green" title="No resolved incidents yet." sub="Past responses will appear here." />
                : <div className="cards">{done.map((i) => <Card key={i.id} i={i} onOpen={setSel} />)}</div>}
            </section>
          </>
        )}
      </main>
      <footer className="foot">
        Reports are used only for emergency verification, dispatch and escalation tracking.
        AI assesses — humans decide; every action is audit-logged.
      </footer>
    </div>
  );
}
