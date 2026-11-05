import React from "react";
import { FileText, Repeat, ShieldAlert, Cpu, Map, Sparkles, ArrowRight, CheckCircle2, Droplets, Waves, TrafficCone, Lightbulb, Trash2, Volume2, Dog, Signpost, AlertCircle } from "lucide-react";
import { problemName } from "../engine/detect.js";
import { fmt } from "../engine/format.js";
import { PLANTED_PROBLEMS } from "../data/reports.js";
import PageHeader from "../components/PageHeader.jsx";
import { useLoadStage } from "../hooks/useLoadStage.js";
import MetricCard from "../components/MetricCard.jsx";
import StatusBadge from "../components/StatusBadge.jsx";
import EmptyState from "../components/EmptyState.jsx";
import AccuracyPanel from "../components/AccuracyPanel.jsx";
import ReportMap from "../components/ReportMap.jsx";

const RECENT = 4;
const CAT_ICON = { flood: Droplets, drain: Waves, pothole: TrafficCone, light: Lightbulb, garbage: Trash2, noise: Volume2, dogs: Dog, sign: Signpost };
const catIcon = (c, size = 14) => { const I = CAT_ICON[c] ?? AlertCircle; return <I size={size} aria-hidden="true" />; };

export default function Dashboard({ total, run, keywordScore, aiScore, demo, busy, message, live, fakeCount, reviewCount, onAnalyse, onOpenIssue, onNavigate, theme }) {
  const score = aiScore ?? keywordScore;
  const recent = run.flagged.slice(0, RECENT);
  const resolved = run.items.filter((r) => r.resolvedAt).sort((a, b) => b.resolvedAt - a.resolvedAt);
  const { stage, secs } = useLoadStage(busy);

  return (
    <>
      <PageHeader title="Dashboard">
        A closed ticket doesn't always mean a solved problem. UGAT reads past citizen reports and flags
        problems that came back after they were marked resolved, so staff know where to investigate.
      </PageHeader>

      <div className="metrics">
        <MetricCard icon={FileText} label="Reports analysed" value={total}>
          <button className="btn sm" onClick={onAnalyse} disabled={busy}>
            {busy ? "Analysing…" : <><Sparkles size={13} aria-hidden="true" /> Analyse with AI</>}
          </button>
          {stage >= 1 && <div className="progbar" role="progressbar" aria-label="AI is reading the reports" />}
          {stage === 2 && <p className="metricnote" role="status">Still working. The AI can take a minute ({secs}s so far).</p>}
          <p className="metricnote" role="status" aria-live="polite">
            {message || "UGAT matches by keywords — let AI read every report for a deeper check."}
          </p>
        </MetricCard>
        <MetricCard icon={Repeat} label="Repeating problems" tone="leaf" value={run.flagged.length} hint={demo ? `${score.found} of ${PLANTED_PROBLEMS} planted problems found` : "Problems that came back after a resolved report"} />
        {live
          ? <MetricCard icon={ShieldAlert} label="Possible fake reports" tone="warn" value={fakeCount} hint={`Marked Likely fake in the Live Inbox. ${reviewCount} more need review.`} />
          : <MetricCard icon={ShieldAlert} label="False alarms" tone="warn" value={demo ? score.falseAlarms : "n/a"} hint={demo ? "Repeating problems flagged that were not planted" : "No ground truth for imported data"} />}
        <MetricCard icon={Cpu} label="Matched by" tone="acc" value="Reports" />
      </div>

      <div className="panel">
        <div className="panelhead">
          <h2><Map size={15} aria-hidden="true" /> Community issue map <span className="count">({run.items.length} reports)</span></h2>
          <span className="maplegend"><i className="lgdot neut" />Reported area<i className="lgdot warn" />Recurring issue</span>
        </div>
        <p className="sub">Where recent reports came from — markers cluster where problems repeat.</p>
        <ReportMap run={run} onOpenIssue={onOpenIssue} theme={theme} height={360} />
      </div>

      <div className={`panelgrid${demo ? " two" : ""}`}>
        <div className="panel">
          <div className="panelhead">
            <h2><CheckCircle2 size={15} aria-hidden="true" /> Recently resolved <span className="count">({resolved.length})</span></h2>
          </div>
          {resolved.length === 0 ? (
            <EmptyState title="Nothing resolved yet">Reports marked resolved will show up here.</EmptyState>
          ) : (
            <div className="tw cardsm">
              <table>
                <thead>
                  <tr><th>Report</th><th>Filed</th><th>Resolved</th></tr>
                </thead>
                <tbody>
                  {resolved.slice(0, 6).map((r) => (
                    <tr key={r.id}>
                      <td data-label="Report"><span className="issuename"><span className="issuicon ok">{catIcon(r.c)}</span>{r.text}</span></td>
                      <td data-label="Filed">{fmt(r.date)}</td>
                      <td data-label="Resolved"><StatusBadge tone="resolved">{fmt(r.resolvedAt)}</StatusBadge></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
        {demo && <AccuracyPanel keywords={keywordScore} claude={aiScore} />}
      </div>

      <div className="panel">
        <div className="panelhead">
          <h2><Repeat size={15} aria-hidden="true" /> Recent recurring issues</h2>
          <button className="btn ghost sm" onClick={() => onNavigate("issues")}>View all <ArrowRight size={13} aria-hidden="true" /></button>
        </div>
        {recent.length === 0 ? (
          <EmptyState>No recurring issues detected in this dataset.</EmptyState>
        ) : (
          <div className="tw cardsm">
            <table>
              <thead>
                <tr><th>Issue</th><th>Location</th><th>Reports</th><th>Latest report</th><th>Status</th></tr>
              </thead>
              <tbody>
                {recent.map((f, i) => {
                  const last = f.reports[f.reports.length - 1];
                  return (
                    <tr key={f.key} className="clickable" tabIndex={0}
                      onClick={() => onOpenIssue({ type: "flag", index: i })}
                      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpenIssue({ type: "flag", index: i }); } }}>
                      <td data-label="Issue"><button className="linkbtn" onClick={() => onOpenIssue({ type: "flag", index: i })}><span className="issuename"><span className="issuicon warn">{catIcon(f.c)}</span>{problemName(f.c)}</span></button></td>
                      <td data-label="Location">{f.a}</td>
                      <td data-label="Reports"><span className="countb">{f.reports.length}</span></td>
                      <td data-label="Latest report">{fmt(last.date)}</td>
                      <td data-label="Status"><StatusBadge tone="candidate" /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
