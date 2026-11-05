import React, { useMemo, useState } from "react";
import { Search, ArrowLeft, AlertCircle, ShieldCheck, Megaphone, AlertTriangle, Eye, Download, MapPin } from "lucide-react";
import { createEscalation, can } from "../api/client.js";
import { CONCEPTS } from "../engine/lexicon.js";
import { problemName, MIN_REPORTS } from "../engine/detect.js";
import { fmt } from "../engine/format.js";
import { summaryFor } from "../engine/summary.js";
import PageHeader from "../components/PageHeader.jsx";
import StatusBadge from "../components/StatusBadge.jsx";
import EmptyState from "../components/EmptyState.jsx";
import EvidencePanel from "../components/EvidencePanel.jsx";
import NotFlaggedPanel from "../components/NotFlaggedPanel.jsx";

function downloadSummary(flag) {
  const blob = new Blob([summaryFor(flag)], { type: "text/markdown" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `ugat-${flag.c}-${flag.a.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}.md`;
  a.click();
  URL.revokeObjectURL(url);
}

const NOT_FLAGGED = [
  { kind: "pob", title: "Poblacion", sub: "Busiest area — no problem repeats" },
  { kind: "p3", title: "Purok 3 drainage", sub: "One report, fixed in March" },
];

export default function Issues({ run, sel, onSelect, demo = true, range, user }) {
  const canEscalate = can(user, "escalate");
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const [loc, setLoc] = useState("");
  const [rev, setRev] = useState("");
  const [sort, setSort] = useState("returns");
  const [reviews, setReviews] = useState({});
  const [esc, setEsc] = useState({});
  const [confirmEsc, setConfirmEsc] = useState(false);

  async function escalate(flag) {
    setEsc((m) => ({ ...m, [flag.key]: "busy" }));
    try {
      const { escalation } = await createEscalation({
        c: flag.c, a: flag.a,
        reports: flag.reports.map((r) => ({ id: r.id, date: r.date, text: r.text, resolvedAt: r.resolvedAt })),
      });
      setEsc((m) => ({ ...m, [flag.key]: { done: escalation } }));
    } catch (e) {
      setEsc((m) => ({ ...m, [flag.key]: { err: e.detail || e.code || "Escalation failed" } }));
    }
  }

  const cats = useMemo(() => [...new Set(run.flagged.map((f) => f.c))].sort(), [run.flagged]);
  const locations = useMemo(() => [...new Set(run.flagged.map((f) => f.a))].sort(), [run.flagged]);

  const filtered = run.flagged
    .map((f, index) => ({ f, index }))
    .filter(({ f }) =>
      (!q || `${problemName(f.c)} ${f.a}`.toLowerCase().includes(q.toLowerCase())) &&
      (!cat || f.c === cat) &&
      (!loc || f.a === loc) &&
      (!rev || (rev === "review" ? reviews[f.key] === "review" : rev === "needs" ? f.status === "needs_review" && reviews[f.key] !== "review" : reviews[f.key] !== "review")))
    .sort((x, y) =>
      sort === "newest"
        ? y.f.reports[y.f.reports.length - 1].date - x.f.reports[x.f.reports.length - 1].date
        : sort === "reports"
          ? y.f.reports.length - x.f.reports.length
          : y.f.returns.length - x.f.returns.length);

  if (sel?.type === "flag") {
    const flag = run.flagged[sel.index];
    if (flag) {
      const underReview = reviews[flag.key] === "review";
      return (
        <>
          <div className="detailhead">
            <button className="btn ghost back" onClick={() => onSelect(null)}>
              <ArrowLeft size={16} aria-hidden="true" /> All issues
            </button>
            <span className={`clsbadge ${underReview || flag.status === "needs_review" ? "info" : "warn"}`}>
              <AlertTriangle size={13} aria-hidden="true" />
              {underReview ? "Under review" : flag.status === "needs_review" ? "Needs review" : "Recurrence candidate"}
            </span>
            <div className="actrow">
              <div className="actmeta">
                <h4>Issue actions</h4>
                <p>Review, export, or escalate this issue</p>
              </div>
              <div className="actbtns">
              <button className="btn ghost sm" onClick={() => downloadSummary(flag)} title="Download a Markdown summary of this issue">
                <Download size={14} aria-hidden="true" /> Export
              </button>
              <button className="btn ghost sm" title={underReview ? "Switch back to recurrence candidate" : "Mark this issue as under review"}
                onClick={() => setReviews((r) => ({ ...r, [flag.key]: underReview ? "candidate" : "review" }))}>
                <Eye size={14} aria-hidden="true" /> {underReview ? "Under review" : "Mark under review"}
              </button>
              <button className="btn sm" disabled={!canEscalate || esc[flag.key] === "busy" || esc[flag.key]?.done} title={canEscalate ? "Escalate this recurring issue to government officials" : "Your role cannot escalate issues"}
                onClick={() => setConfirmEsc(true)}>
                <Megaphone size={14} aria-hidden="true" />
                {esc[flag.key] === "busy" ? "Escalating…" : esc[flag.key]?.done ? `Escalated ${esc[flag.key].done.ref}` : "Escalate"}
              </button>
              </div>
            </div>
          </div>
          {esc[flag.key]?.done && (
            <div className="why ok-box">
              <b>{esc[flag.key].done.ref}</b> — {esc[flag.key].done.severity} severity, routed to {esc[flag.key].done.departmentName}.
              Notified: {esc[flag.key].done.notified?.join(", ")}.
              {esc[flag.key].done.incidentRef
                ? <> Also sent to the Emergency Response Portal as <b>{esc[flag.key].done.incidentRef}</b>{esc[flag.key].done.incidentStation ? ` — dispatched to ${esc[flag.key].done.incidentStation}` : ""} for field action.</>
                : " Officials track it in the Emergency Response Portal."}
            </div>
          )}
          {esc[flag.key]?.err && <p className="errrow">{esc[flag.key].err}</p>}
          <h3>{problemName(flag.c)}: {flag.a}</h3>
          <div className="panel"><EvidencePanel flag={flag} demo={demo} range={range} onEscalate={canEscalate ? () => setConfirmEsc(true) : undefined} escState={esc[flag.key]} /></div>
          {confirmEsc && (
            <div className="confirmbg" role="dialog" aria-modal="true" aria-label="Confirm escalation" onClick={(e) => e.target === e.currentTarget && setConfirmEsc(false)}>
              <div className="confirmdlg">
                <h3><Megaphone size={16} aria-hidden="true" /> Escalate to officials?</h3>
                <dl className="cfmeta">
                  <div><dt>Issue</dt><dd>{problemName(flag.c)}</dd></div>
                  <div><dt>Location</dt><dd><MapPin size={12} aria-hidden="true" /> {flag.a}</dd></div>
                  <div><dt>Reason</dt><dd>Came back {flag.returns.length} time{flag.returns.length !== 1 ? "s" : ""} after a fix; {flag.reports.filter((r) => r.resolvedAt).length} report{flag.reports.filter((r) => r.resolvedAt).length !== 1 ? "s" : ""} marked resolved</dd></div>
                  <div><dt>Routed to</dt><dd>Responsible department — AI recommends, officials decide</dd></div>
                  <div><dt>Evidence</dt><dd>{flag.reports.length} reports · latest {fmt(flag.reports[flag.reports.length - 1].date)}</dd></div>
                </dl>
                <div className="btnrow">
                  <button className="btn" onClick={() => { setConfirmEsc(false); escalate(flag); }}>Confirm escalation</button>
                  <button className="btn ghost" onClick={() => setConfirmEsc(false)}>Cancel</button>
                </div>
              </div>
            </div>
          )}
        </>
      );
    }
  }

  if (sel?.type === "not") {
    return (
      <>
        <div className="detailhead">
          <button className="btn ghost back" onClick={() => onSelect(null)}>
            <ArrowLeft size={16} aria-hidden="true" /> All issues
          </button>
          <StatusBadge tone="notflagged" />
        </div>
        <div className="panel"><NotFlaggedPanel kind={sel.kind} items={run.items} /></div>
      </>
    );
  }

  const hasFilters = q || cat || loc || rev || sort !== "returns";
  const reset = () => { setQ(""); setCat(""); setLoc(""); setRev(""); setSort("returns"); };

  return (
    <>
      <PageHeader title="Recurring Issues">
        Problems that came back after being marked resolved. Select a row to see the evidence.
      </PageHeader>

      <div className="filterbar" role="search">
        <div className="searchbox">
          <Search size={16} aria-hidden="true" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search issues or locations" aria-label="Search issues" />
        </div>
        <select className="flt" value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Filter by category">
          <option value="">All categories</option>
          {cats.map((c) => <option key={c} value={c}>{problemName(c)}</option>)}
        </select>
        <select className="flt" value={loc} onChange={(e) => setLoc(e.target.value)} aria-label="Filter by location">
          <option value="">All locations</option>
          {locations.map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
        <select className="flt" value={rev} onChange={(e) => setRev(e.target.value)} aria-label="Filter by review status">
          <option value="">All statuses</option>
          <option value="candidate">Candidates</option>
          <option value="review">Under review</option>
          <option value="needs">Needs review</option>
        </select>
        <select className="flt" value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort issues">
          <option value="returns">Most returns</option>
          <option value="reports">Most reports</option>
          <option value="newest">Newest report</option>
        </select>
        {hasFilters && <button className="btn ghost flush" onClick={reset}>Reset</button>}
      </div>

      <div className="panel">
        <div className="panelhead">
          <h2><AlertCircle size={15} aria-hidden="true" /> Flagged problems <span className="count">({filtered.length} of {run.flagged.length})</span></h2>
        </div>
        {filtered.length === 0 ? (
          <EmptyState>No recurring issues match {hasFilters ? "the current filters" : "this dataset"}. Try clearing the filters.</EmptyState>
        ) : (
          <div className="tw cardsm">
            <table>
              <thead>
                <tr><th>Issue</th><th>Location</th><th>Reports</th><th>Latest report</th><th>Confidence</th><th>Status</th></tr>
              </thead>
              <tbody>
                {filtered.map(({ f, index }) => {
                  const last = f.reports[f.reports.length - 1];
                  const underReview = reviews[f.key] === "review";
                  return (
                    <tr key={f.key} className="clickable" tabIndex={0}
                      onClick={() => onSelect({ type: "flag", index })}
                      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelect({ type: "flag", index }); } }}>
                      <td data-label="Issue"><button className="linkbtn" onClick={() => onSelect({ type: "flag", index })}>{problemName(f.c)}</button></td>
                      <td data-label="Location">{f.a}</td>
                      <td data-label="Reports">{f.reports.length}</td>
                      <td data-label="Latest report">{fmt(last.date)}</td>
                      <td data-label="Confidence"><StatusBadge tone={f.confidence.level === "high" ? "resolved" : f.confidence.level === "medium" ? "candidate" : "open"}>{f.confidence.level}</StatusBadge></td>
                      <td data-label="Status"><StatusBadge tone={underReview ? "review" : f.status === "needs_review" ? "needs" : "candidate"} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {(run.watch?.length > 0 || run.unplaced?.length > 0) && (
        <div className="panel">
          <h2><ShieldCheck size={15} aria-hidden="true" /> Repeated but not recurring <span className="count">({run.watch?.length ?? 0})</span></h2>
          <p className="note">These places have {MIN_REPORTS} or more reports of the same problem, but none came after a resolution. They are open complaints, not problems that returned.</p>
          {run.watch?.length > 0 && (
            <div className="tw cardsm"><table>
              <thead><tr><th>Issue</th><th>Location</th><th>Reports</th><th>Open</th><th>Status</th></tr></thead>
              <tbody>{run.watch.map((w) => (
                <tr key={w.key}>
                  <td data-label="Issue">{problemName(w.c)}</td>
                  <td data-label="Location">{w.a}</td>
                  <td data-label="Reports">{w.reports.length}</td>
                  <td data-label="Open">{w.open.length}</td>
                  <td data-label="Status"><StatusBadge tone="watch" /></td>
                </tr>
              ))}</tbody>
            </table></div>
          )}
          {run.unplaced?.length > 0 && (
            <p className="note">{run.unplaced.length} report{run.unplaced.length !== 1 ? "s have" : " has"} no known location or GPS and {run.unplaced.length !== 1 ? "were" : "was"} not grouped with any other report.</p>
          )}
        </div>
      )}

      {demo && <div className="panel">
        <h2><ShieldCheck size={15} aria-hidden="true" /> Reviewed but not flagged</h2>
        <div className="tw cardsm">
          <table>
            <thead>
              <tr><th>Area</th><th>Why it is here</th><th>Status</th></tr>
            </thead>
            <tbody>
              {NOT_FLAGGED.map((n) => (
                <tr key={n.kind} className="clickable" tabIndex={0}
                  onClick={() => onSelect({ type: "not", kind: n.kind })}
                  onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelect({ type: "not", kind: n.kind }); } }}>
                  <td data-label="Area"><button className="linkbtn" onClick={() => onSelect({ type: "not", kind: n.kind })}>{n.title}</button></td>
                  <td data-label="Why it is here">{n.sub}</td>
                  <td data-label="Status"><StatusBadge tone="notflagged" /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="note">UGAT flags problems that return after resolution — not areas that are merely busy. These examples show what did not qualify, and why.</p>
      </div>}
    </>
  );
}
