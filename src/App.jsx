import React, { useEffect, useMemo, useState } from "react";
import { reports as demoReports, PLANTED_PROBLEMS, YEAR } from "./data/reports.js";
import { rangeOf } from "./data/importCsv.js";
import { detect, score } from "./engine/detect.js";
import { labelReports, friendlyError, fetchInbox, inboxToDataset, getStaff, fetchMe, staffLogout, can } from "./api/client.js";
import SignIn from "./screens/SignIn.jsx";
import AppSidebar from "./components/AppSidebar.jsx";
import TopBar from "./components/TopBar.jsx";
import FloatingAssistant from "./components/FloatingAssistant.jsx";
import { useUgatChat } from "./components/AskUgat.jsx";
import Dashboard from "./screens/Dashboard.jsx";
import Issues from "./screens/Issues.jsx";
import Assistant from "./screens/Assistant.jsx";
import ImportData from "./screens/ImportData.jsx";
import Inbox from "./screens/Inbox.jsx";

export default function App() {
  const [screen, setScreen] = useState("dashboard");
  const [user, setUser] = useState(() => getStaff()?.user ?? null);
  const [authNote, setAuthNote] = useState("");
  const [theme, setTheme] = useState(() => document.documentElement.dataset.theme || "light");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [issueSel, setIssueSel] = useState(null);
  const [imported, setImported] = useState(null);
  const [active, setActive] = useState("demo");
  const [labelsBy, setLabelsBy] = useState({});

  const [live, setLive] = useState(false);
  const showingImported = active === "imported" && imported;
  const key = showingImported ? "imported" : "demo";
  const reports = showingImported ? imported.reports : demoReports;
  const datasetName = showingImported ? imported.name : null;
  const demo = !showingImported;
  const labels = labelsBy[key] ?? null;
  const range = useMemo(() => (demo ? { start: new Date(YEAR, 0, 1), end: new Date(YEAR, 10, 1) } : rangeOf(reports)), [demo, reports]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const onSys = (e) => { if (!localStorage.getItem("ugat-theme")) setTheme(e.matches ? "dark" : "light"); };
    mq.addEventListener("change", onSys);
    return () => mq.removeEventListener("change", onSys);
  }, []);

  function toggleTheme() {
    setTheme((t) => {
      const next = t === "dark" ? "light" : "dark";
      try { localStorage.setItem("ugat-theme", next); } catch { }
      return next;
    });
  }

  const keywordRun = useMemo(() => detect(reports), [reports]);
  const aiRun = useMemo(() => (labels ? detect(reports, labels) : null), [reports, labels]);
  const run = aiRun ?? keywordRun;
  const keywordScore = useMemo(() => (demo ? score(keywordRun.flagged, PLANTED_PROBLEMS) : null), [demo, keywordRun]);
  const aiScore = useMemo(() => (demo && aiRun ? score(aiRun.flagged, PLANTED_PROBLEMS) : null), [demo, aiRun]);
  const chat = useUgatChat(run.items, run.flagged);

  function switchTo(which) {
    if (which === "demo") setLive(false);
    setActive(which); setIssueSel(null); setMessage("");
  }

  function loadImported(rows, name) {
    setLive(false);
    setImported({ reports: rows, name });
    setLabelsBy((m) => ({ ...m, imported: null }));
    setActive("imported"); setIssueSel(null); setMessage(""); setScreen("dashboard");
  }

  function loadLive(rows, labels) {
    setLive(true);
    setImported({ reports: rows, name: "Telegram inbox" });
    setLabelsBy((m) => ({ ...m, imported: labels }));
    setActive("imported"); setIssueSel(null);
    setMessage(rows.length && rows.every((r) => r.labeledByAI) ? "Matched by AI: each confirmed Telegram report was read when it arrived." : "");
  }

  useEffect(() => {
    const onOut = (e) => {
      setUser(null);
      setAuthNote(e.detail === "session_expired" ? "Your session expired. Sign in again." : "Please sign in to continue.");
    };
    window.addEventListener("ugat:signedout", onOut);
    if (getStaff()) fetchMe().then(({ user: u }) => setUser(u)).catch(() => { });
    return () => window.removeEventListener("ugat:signedout", onOut);
  }, []);

  useEffect(() => {
    if (!user) return;
    fetchInbox().then(({ items }) => {
      if (!items.some((i) => i.confirmedAt)) return;
      const { reports: rows, labels: l } = inboxToDataset(items);
      loadLive(rows, l);
    }).catch(() => { });
  }, [user?.username]);

  const mergeLive = (prev, rows, fresh) => {
    const out = {};
    for (const r of rows) {
      const l = r.labeledByAI ? fresh[r.id] : prev?.[r.id] ?? fresh[r.id];
      if (l) out[r.id] = l;
    }
    return out;
  };

  useEffect(() => {
    if (!live || active !== "imported") return;
    let stop = false;
    const sync = async () => {
      try {
        const { items } = await fetchInbox();
        if (stop) return;
        const { reports: rows, labels: l } = inboxToDataset(items);
        setImported((cur) => (cur?.name === "Telegram inbox" ? { ...cur, reports: rows } : cur));
        setLabelsBy((m) => ({ ...m, imported: mergeLive(m.imported, rows, l) }));
      } catch { }
    };
    const t = setInterval(sync, 8000);
    return () => { stop = true; clearInterval(t); };
  }, [live, active]);

  async function analyse() {
    const k = key;
    const todo = live && showingImported ? reports.filter((r) => !r.labeledByAI) : reports;
    if (!todo.length) {
      setMessage("Matched by AI: each Telegram report was read when it arrived, so there is nothing to re-read.");
      return;
    }
    setBusy(true); setMessage(`AI is reading ${todo.length} report${todo.length === 1 ? "" : "s"}…`);
    try {
      const l = await labelReports(todo);
      setLabelsBy((m) => ({ ...m, [k]: todo === reports ? l : { ...m[k], ...l } }));
      setIssueSel(null);
      setMessage("Matched by AI.");
    } catch (e) {
      setMessage(friendlyError(e) + " Showing keyword matching.");
    }
    setBusy(false);
  }

  function navigate(s) {
    setScreen(s);
    if (s !== "issues") setIssueSel(null);
  }

  function openIssue(sel) {
    setIssueSel(sel);
    setScreen("issues");
  }

  async function signOut() {
    await staffLogout();
    setUser(null);
    setAuthNote("You signed out.");
    setScreen("dashboard");
  }

  if (!user || !can(user, "dashboard:view")) {
    return <SignIn notice={authNote} theme={theme} onSignedIn={(u) => { setUser(u); setAuthNote(""); }} />;
  }

  return (
    <div className="shell">
      <AppSidebar screen={screen} onNavigate={navigate} theme={theme} onToggleTheme={toggleTheme} user={user} onSignOut={signOut} />
      <div className="maincol">
        <TopBar
          datasetName={datasetName} hasImported={!!imported} onSwitch={switchTo}
          theme={theme} onToggleTheme={toggleTheme} user={user} onSignOut={signOut}
        />
        <main className="content">
          <div className="screen" key={screen}>
          {screen === "dashboard" && (
            <Dashboard
              total={reports.length} run={run} keywordScore={keywordScore} aiScore={aiScore}
              mode={aiRun ? "ai" : "keywords"} demo={demo} busy={busy} message={message}
              live={live && showingImported}
              fakeCount={reports.filter((r) => r.verdict === "likely_fake").length}
              reviewCount={reports.filter((r) => r.verdict === "needs_review").length}
              onAnalyse={analyse} onOpenIssue={openIssue} onNavigate={navigate} theme={theme}
            />
          )}
          {screen === "issues" && <Issues run={run} sel={issueSel} onSelect={setIssueSel} demo={demo} range={range} user={user} />}
          {screen === "assistant" && <Assistant chat={chat} demo={demo} />}
          {screen === "inbox" && <Inbox onUse={loadLive} user={user} />}
          {screen === "import" && (
            <ImportData
              active={key} demoCount={demoReports.length} imported={imported}
              onUse={loadImported} onSwitch={switchTo}
            />
          )}
          </div>
        </main>
      </div>
      <FloatingAssistant chat={chat} demo={demo} />
    </div>
  );
}
