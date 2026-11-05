import React, { useEffect, useRef, useState } from "react";
import { Sparkles } from "lucide-react";
import ReportTable from "./ReportTable.jsx";
import { useLoadStage } from "../hooks/useLoadStage.js";
import { askUgat, friendlyError, unverifiedOf } from "../api/client.js";

const DEMO_CHIPS = [
  "Which problems keep coming back?",
  "How does UGAT flag a problem?",
  "Which area has the most reports?",
  "Did the Purok 3 drain come back?",
  "What happens when someone reports a fire on Telegram?",
  "How many reports are still unresolved?",
  "How does the fire station get alerted?",
  "How does escalation to officials work?",
];

const IMPORTED_CHIPS = [
  "Which problems keep coming back?",
  "How does UGAT flag a problem?",
  "Which area has the most reports?",
  "How many reports are still unresolved?",
  "How does emergency dispatch work?",
];

export function useUgatChat(items, flagged) {
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [msgs, setMsgs] = useState([]);
  const { stage, secs } = useLoadStage(busy);

  useEffect(() => { setMsgs([]); setQ(""); }, [items]);

  async function ask(question = q) {
    question = question.trim();
    if (!question) return;
    setQ("");
    setMsgs((m) => [...m, { role: "user", text: question }]);
    setBusy(true);
    try {
      const r = await askUgat(question, items, flagged);
      const ids = r.citations?.sentences?.flatMap((s) => s.cites) ?? [];
      const cited = [...new Set(ids)].map((id) => items.find((x) => x.id === id)).filter(Boolean).slice(0, 8);
      setMsgs((m) => [...m, { role: "bot", text: r.text, cited, ai: true, unverified: unverifiedOf(r).filter((s) => s.fabricated.length || /cause/.test(s.why)) }]);
    } catch (e) {
      setMsgs((m) => [...m, { role: "bot", text: friendlyError(e), cited: [] }]);
    }
    setBusy(false);
  }
  return { q, setQ, busy, msgs, stage, secs, ask, flagged };
}

function Messages({ msgs, busy, stage, secs, empty }) {
  const endRef = useRef(null);
  useEffect(() => { endRef.current?.scrollIntoView({ block: "end" }); }, [msgs.length, busy]);
  return (
    <div className="msglist">
      {msgs.length === 0 && !busy && <p className="note" style={{ marginTop: 0 }}>{empty}</p>}
      {msgs.map((m, i) => (
        <div key={i} className={`msg ${m.role}`}>
          <div className="bubble">{m.ai && <span className="chip" style={{ marginRight: 6 }}>AI Suggestion</span>}{m.text}</div>
          {m.unverified?.length > 0 && <ul className="note unverified">{m.unverified.map((s, k) => <li key={k}><span className="chip warn">Unverified</span> {s.text} <em>({s.why})</em></li>)}</ul>}
          {m.cited?.length > 0 && <ReportTable reports={m.cited} showId />}
        </div>
      ))}
      {busy && (
        <div className="msg bot" role="status" aria-live="polite">
          <div className="bubble">
            <span className="typing" aria-hidden="true"><i /><i /><i /></span>
            {stage === 1 && <span className="note" style={{ margin: 0 }}>Searching the reports…</span>}
            {stage === 2 && <span className="note" style={{ margin: 0 }}>Still reading — a local model can take a minute ({secs}s so far)</span>}
          </div>
          {stage === 2 && <div className="progbar" role="progressbar" aria-label="UGAT is reading the reports" />}
        </div>
      )}
      <div ref={endRef} />
    </div>
  );
}

const EMPTY_NOTE =
  "Ask about the reports or how UGAT works — data answers stay grounded in the records and cite report IDs. It never shares keys, tokens or private data.";

export default function AskUgat({ chat, demo = true, compact = false }) {
  const { q, setQ, busy, msgs, stage, secs, ask, flagged } = chat;
  const chips = demo
    ? DEMO_CHIPS
    : [...IMPORTED_CHIPS, ...(flagged[0] ? [`What happened at ${flagged[0].a}?`] : [])];

  const input = (
    <div className="askrow">
      <input value={q} maxLength={200} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && ask()}
        placeholder="Ask about the reports or how UGAT works" aria-label="Question for UGAT" autoFocus={compact} />
      <button className="btn" onClick={() => ask()} disabled={busy || !q.trim()}>Send</button>
    </div>
  );
  const chipRow = <div className="chips">{chips.map((c) => <button key={c} className="chip" onClick={() => ask(c)}>{c}</button>)}</div>;

  if (compact) {
    return (
      <>
        <div className="chatbody">
          <Messages msgs={msgs} busy={busy} stage={stage} secs={secs} empty={EMPTY_NOTE} />
        </div>
        <div className="chatfoot">{chipRow}{input}</div>
      </>
    );
  }

  return (
    <section className="panel chatwin" aria-label="Ask UGAT">
      <h2><Sparkles size={15} aria-hidden="true" /> Ask UGAT</h2>
      <div className="chatbody">
        <Messages msgs={msgs} busy={busy} stage={stage} secs={secs} empty={EMPTY_NOTE} />
      </div>
      <div className="chatfoot">{chipRow}{input}</div>
      <p className="note" style={{ margin: "10px 0 0" }}>
        Data answers use only {demo ? "this synthetic demo dataset" : "your imported file"} — no guessing causes.
      </p>
    </section>
  );
}
