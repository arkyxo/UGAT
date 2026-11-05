import React, { useMemo, useState } from "react";
import { ClipboardList, CheckCircle2, AlertTriangle, Sparkles, MapPin, ListChecks, ChevronDown, Send, Megaphone } from "lucide-react";
import Timeline from "./Timeline.jsx";
import ReportTable from "./ReportTable.jsx";
import FlagMap from "./FlagMap.jsx";
import { fmt } from "../engine/format.js";
import { problemName, matchLabel } from "../engine/detect.js";
import { suggestFor, splitSteps } from "../engine/suggest.js";
import { isApprox } from "../data/places.js";
import { explainFlag, suggestAction, friendlyError, unverifiedOf } from "../api/client.js";

function Hi({ text, flag }) {
  const terms = [problemName(flag.c), flag.a].filter(Boolean).sort((a, b) => b.length - a.length);
  let out = [text];
  for (const t of terms) {
    out = out.flatMap((p) => (typeof p === "string" ? p.split(new RegExp(`(${t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})`, "gi")).map((s, i) =>
      s.toLowerCase() === t.toLowerCase() ? <mark key={i}>{s}</mark> : s) : [p]));
  }
  return <>{out}</>;
}

export default function EvidencePanel({ flag, demo = true, range, onEscalate, escState }) {
  const [aiText, setAiText] = useState(null);
  const [state, setState] = useState({ busy: false, error: "" });
  const [sug, setSug] = useState(null);
  const [sugState, setSugState] = useState({ busy: false, error: "" });
  const [evFilter, setEvFilter] = useState("all");
  const [evOpen, setEvOpen] = useState(false);

  const resolved = flag.reports.filter((r) => r.resolvedAt).length;
  const both = flag.returns.filter((r) => r.resolvedAt).length;
  const times = (n) => (n === 1 ? "once" : `${n} times`);
  const last = flag.returns[flag.returns.length - 1];
  const fallback = `${flag.reports.length} reports describe the same ${problemName(flag.c).toLowerCase()} problem at ${flag.a}. ${resolved} were previously marked resolved, but another report arrived on ${fmt(last.date)}. This suggests earlier repairs may not have addressed the underlying cause.`;

  const evReports = useMemo(() => flag.reports.filter((r) =>
    evFilter === "resolved" ? r.resolvedAt : evFilter === "returned" ? flag.returns.includes(r) : true), [evFilter, flag]);

  async function explain() {
    setState({ busy: true, error: "" });
    try { setAiText(await explainFlag(flag)); setState({ busy: false, error: "" }); }
    catch (e) { setState({ busy: false, error: friendlyError(e) }); }
  }
  async function suggest() {
    setSugState({ busy: true, error: "" });
    try { setSug(await suggestAction(flag)); setSugState({ busy: false, error: "" }); }
    catch (e) { setSugState({ busy: false, error: friendlyError(e) }); }
  }

  const recText = sug?.text ?? suggestFor(flag.c, flag.a);
  const Unverified = ({ r }) => {
    const bad = unverifiedOf(r);
    if (!r) return null;
    return bad.length === 0
      ? <p className="note">Every sentence cites a report in this group.</p>
      : <ul className="note unverified">{bad.map((s, k) => <li key={k}><span className="chip warn">Unverified</span> {s.text} <em>({s.why})</em></li>)}</ul>;
  };
  const steps = splitSteps(recText);
  const stats = [
    { icon: ClipboardList, n: flag.reports.length, label: "Related reports", k: "all" },
    { icon: CheckCircle2, n: resolved, label: "Marked resolved", k: "resolved" },
    { icon: AlertTriangle, n: flag.returns.length, label: "Came back after a fix", k: "returned" },
  ];

  return (
    <>
      <h2><ListChecks size={15} aria-hidden="true" /> Evidence &amp; Analysis <span className="chip">Recurring issue</span></h2>
      <p className="sub">AI-assisted analysis of related community reports</p>

      <div className="evstats">
        {stats.map(({ icon: I, n, label, k }) => (
          <button key={k} className={`statc ${evFilter === k ? "on" : ""}`} onClick={() => { setEvFilter(k); setEvOpen(true); }}>
            <I size={16} aria-hidden="true" /><b>{String(n).padStart(2, "0")}</b><span>{label}</span>
          </button>
        ))}
      </div>
      <p className="note">
        <b>Marked resolved</b> counts reports that staff closed. <b>Came back after a fix</b> counts reports filed after an earlier report here was marked resolved.
        {both > 0 && ` ${both} report${both === 1 ? "" : "s"} count${both === 1 ? "s" : ""} in both, because ${both === 1 ? "it" : "they"} came back after a fix and ${both === 1 ? "was" : "were"} later marked resolved too.`}
      </p>

      <div className="evex">
        <div className="evexhead">
          <h3><Sparkles size={13} aria-hidden="true" /> Why this issue was flagged</h3>
          <span className="chip warn">{flag.returns.length >= 2 ? "High recurrence" : "Recurrence"}</span>
          <span className="chip">{aiText ? "AI Suggestion" : "System finding"}</span>
        </div>
        <p className="insight"><Hi text={aiText?.text ?? fallback} flag={flag} /></p>
        <Unverified r={aiText} />
        <div className="meta2">
          <div><span>Recurrence pattern</span><b>Came back {times(flag.returns.length)}</b></div>
          <div><span>Latest activity</span><b>{fmt(last.date)}</b></div>
          <div><span>Related reports</span><b>{flag.reports.length}</b></div>
          <div><span>Resolution history</span><b>{resolved} marked resolved · {flag.returns.length} came back after a fix</b></div>
        </div>
        <div className="btnrow">
          <button className="btn sm ghost" onClick={explain} disabled={state.busy}>
            {state.busy ? "Writing…" : <><Sparkles size={13} aria-hidden="true" /> {aiText ? "Rewrite explanation" : "Write explanation with AI"}</>}
          </button>
          {state.error && <span className="note" role="status">{state.error}</span>}
        </div>
        <p className="note">AI findings are based on the available report history and should be verified by authorized personnel.</p>
      </div>

      <div className="evex rec">
        <div className="evexhead">
          <h3>Recommended resolution</h3>
          <span className="chip ok">{sug ? "AI Suggestion" : "Standard suggestion"}</span>
        </div>
        <p className="recname"><b>{steps[0]}</b></p>
        <p className="recloc"><MapPin size={13} aria-hidden="true" /> {flag.a}</p>
        {steps.length > 1 && (
          <>
            <h4>Proposed actions</h4>
            <ol className="recsteps">{steps.slice(1).map((s, i) => <li key={i}>{s}</li>)}</ol>
          </>
        )}
        <Unverified r={sug} />
        <div className="btnrow">
          <button className="btn sm" onClick={suggest} disabled={sugState.busy}>
            {sugState.busy ? "Thinking…" : <><Sparkles size={13} aria-hidden="true" /> Refine suggestion with AI</>}
          </button>
          {onEscalate && (
            <button className="btn sm ghost" onClick={onEscalate} disabled={escState === "busy" || escState?.done}>
              <Send size={13} aria-hidden="true" /> {escState === "busy" ? "Assigning…" : escState?.done ? `Assigned ${escState.done.ref}` : "Assign to department"}
            </button>
          )}
          <button className="btn sm ghost" onClick={onEscalate} disabled={!onEscalate || escState === "busy" || escState?.done}>
            <Megaphone size={13} aria-hidden="true" /> {escState?.done ? "Forwarded" : "Request field inspection"}
          </button>
          {sugState.error && <span className="note" role="status">{sugState.error}</span>}
        </div>
        <p className="note">AI recommendations are suggestions, not confirmed findings. Authorized personnel decide what happens.</p>
      </div>

      {flag.evidence && (
        <div className="evex">
          <div className="evexhead">
            <h3><ListChecks size={13} aria-hidden="true" /> How UGAT matched these reports</h3>
            <span className={`chip ${flag.confidence.level === "high" ? "ok" : flag.confidence.level === "medium" ? "warn" : ""}`}>{flag.confidence.level} confidence</span>
          </div>
          {flag.status === "needs_review" && (
            <div className="why"><b>Needs human review.</b> Some reports were matched by a looser rule. Check the locations below before acting on this issue.</div>
          )}
          <div className="tw cardsm"><table>
            <thead><tr><th>Rule</th><th>Result</th><th>Evidence</th></tr></thead>
            <tbody>{flag.evidence.map((e) => (
              <tr key={e.rule}><td data-label="Rule">{e.rule}</td><td data-label="Result">{e.passed ? "Met" : "Not met"}</td><td data-label="Evidence">{e.detail}</td></tr>
            ))}</tbody>
          </table></div>
          <div className="tw cardsm"><table>
            <thead><tr><th>Report</th><th>Place given</th><th>Matched by</th><th>Detail</th></tr></thead>
            <tbody>{flag.matches.map((m) => {
              const r = flag.reports.find((x) => x.id === m.id);
              return <tr key={m.id}><td data-label="Report">#{m.id}</td><td data-label="Place given">{r?.a}</td><td data-label="Matched by">{matchLabel(m.how)}</td><td data-label="Detail">{m.detail}</td></tr>;
            })}</tbody>
          </table></div>
          <p className="note">{flag.confidence.reasons.join(". ")}. Confidence describes how well the reports match each other, not whether the complaints are true.</p>
        </div>
      )}

      <div className="evexhead">
        <h3>Incident timeline</h3>
        <span className="note">{flag.reports.length} recorded reports</span>
      </div>
      <Timeline reports={flag.reports} returns={flag.returns} range={range} />

      <details className="evex evsec" open={evOpen} onToggle={(e) => setEvOpen(e.target.open)}>
        <summary><ChevronDown size={14} aria-hidden="true" /> Supporting evidence <span className="note">{evReports.length} report{evReports.length !== 1 ? "s" : ""}{evFilter !== "all" ? ` (${evFilter})` : ""}</span></summary>
        <ReportTable reports={evReports} returns={flag.returns} showId />
      </details>

      {!isApprox(flag.a) && (
        <div className="evex">
          <h3>Location evidence</h3>
          <FlagMap reports={flag.reports} />
          <p className="note">Approximate barangay position — reports carry place names, not precise coordinates.</p>
        </div>
      )}
    </>
  );
}
