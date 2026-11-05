import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, stream, getUser, setSession, clearSession, isSessionError } from "./api.js";
import { enableAlarm, alarmEnabled, startAlarm, stopAlarm, testAlarm } from "./alarm.js";
import { Bell, BellRing, Siren, Headset, Clock3, FileCheck2, Lightbulb, TriangleAlert, X, ShieldCheck, Plus, Activity, ChevronRight, ChevronDown, LogOut } from "lucide-react";
import IncidentDetail from "./IncidentDetail.jsx";
import Escalations from "./Escalations.jsx";
import AdminTools from "./AdminTools.jsx";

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

function Login({ notice, onSignedIn }) {
  const [username, setUsername] = useState("");
  const [pin, setPin] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    try {
      const { token, user } = await api.login(username, pin);
      setSession(token, user);
      onSignedIn(user);
    } catch (e2) {
      setErr(e2.code === "bad_credentials" ? "Wrong username or PIN."
        : e2.code === "too_many_attempts" ? `Too many failed attempts. Try again in ${Math.max(1, Math.ceil((e2.retryAfterSec ?? 300) / 60))} min.`
        : "Could not reach the UGAT server.");
    }
    setPin("");
    setBusy(false);
  }

  return (
    <div className="login">
      <form className="logincard" onSubmit={submit}>
        <h1>Emergency Response Portal</h1>
        <p className="loginsub">Sign in with your staff account.</p>
        {notice && <div className="err" role="status">{notice}</div>}
        {err && <div className="err" role="alert">{err}</div>}
        <label className="field"><span>Username</span>
          <input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" autoCapitalize="none" required />
        </label>
        <label className="field"><span>PIN</span>
          <input type="password" value={pin} onChange={(e) => setPin(e.target.value)} autoComplete="current-password" required />
        </label>
        <button className="btn" type="submit" disabled={busy} style={{ width: "100%" }}>{busy ? "Signing in..." : "Sign in"}</button>
      </form>
    </div>
  );
}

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
  const [notice, setNotice] = useState("");

  const endSession = useCallback((message) => {
    clearSession();
    stopAlarm();
    setUser(null);
    setSel(null);
    setData(null);
    setNotice(message);
  }, []);

  async function signOut() {
    await api.logout();
    endSession("You signed out.");
  }

  const audience = user?.role === "station" ? `station:${user.stationId}` : user?.role === "dept" ? `dept:${user.dept}` : "operators";

  const load = useCallback(async () => {
    try {
      setData(user?.permissions?.includes("incidents:view") ? await api.incidents() : { items: [], stations: [] });
      if (user?.role !== "station") setEsc((await api.escalations()).items ?? []);
      setErr("");
    } catch (e) {
      if (isSessionError(e)) { endSession(e.code === "session_expired" ? "Your session expired. Sign in again." : "Please sign in."); return; }
      setErr("Could not reach the UGAT server.");
    }
  }, [user?.role, user?.permissions]);

  useEffect(() => {
    if (!user) return;
    api.me().then(({ user: u }) => {
      if (!u) return endSession("Please sign in.");
      try { localStorage.setItem("ugat-erp-user", JSON.stringify(u)); } catch { }
      if (JSON.stringify(u.permissions) !== JSON.stringify(user.permissions)) setUser(u);
      if (u.role === "dept") setTab("escalations");
    }).catch((e) => { if (isSessionError(e)) endSession("Your session expired. Sign in again."); });
  }, [user?.username]);

  useEffect(() => {
    if (!user) return;
    load();
    const es = stream(audience, {
      "incident.dispatched": () => { load(); startAlarm(); },
      "incident.new": () => load(),
      "incident.update": () => load(),
      "escalation.new": () => load(),
      "escalation.update": () => load(),
      "incident.handoff": () => load(),
    }, {
      onOpen: () => { setConn("live"); load(); },
      onError: (e) => { setConn("down"); if (isSessionError(e)) endSession("Your session expired. Sign in again."); },
    });
    esRef.current = es;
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
    return <Login notice={notice} onSignedIn={(u) => { setUser(u); setNotice(""); }} />;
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
          <span className="userchip"><ShieldCheck size={15} aria-hidden="true" />{user.name}</span>
          <button className="btn ghost sm" onClick={signOut}><LogOut size={15} aria-hidden="true" /> Sign out</button>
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
            {user.permissions?.includes("admin:inbox") && <button className={`btn sm ${tab === "admin" ? "" : "ghost"}`} onClick={() => setTab("admin")}>Administration</button>}
          </div>
        )}

        {tab === "admin" && user.permissions?.includes("admin:inbox") ? (
          <AdminTools user={user} />
        ) : tab === "escalations" && user.role !== "station" ? (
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
