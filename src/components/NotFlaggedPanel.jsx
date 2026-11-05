import React from "react";
import { ShieldCheck } from "lucide-react";
import { CONCEPTS } from "../engine/lexicon.js";
import { POBLACION_STREETS } from "../data/reports.js";
import ReportTable from "./ReportTable.jsx";
import StatusBadge from "./StatusBadge.jsx";
import { fmt } from "../engine/format.js";

const Rule = ({ rule, why }) => (
  <tr><td data-label="UGAT rule">{rule}</td><td data-label="Result"><StatusBadge tone="notflagged">Not met</StatusBadge> {why}</td></tr>
);

function Checks({ items }) {
  return (
    <div className="tw cardsm"><table>
      <thead><tr><th>UGAT rule</th><th>Result</th></tr></thead>
      <tbody>{items.map((i) => <Rule key={i.rule} {...i} />)}</tbody>
    </table></div>
  );
}

export default function NotFlaggedPanel({ kind, items }) {
  const kinds = Object.keys(CONCEPTS);
  if (kind === "pob") {
    const counts = {};
    let total = 0, max = 0;
    for (const r of items) {
      const st = POBLACION_STREETS.find((s) => r.text.includes(s));
      if (st) { const k = `${st}|${r.c}`; counts[k] = (counts[k] || 0) + 1; max = Math.max(max, counts[k]); total++; }
    }
    return (
      <>
        <h2><ShieldCheck size={15} aria-hidden="true" /> Not flagged</h2>
        <h3>Poblacion: busy, but nothing repeats</h3>
        <div className="why ok-box"><b>Why UGAT did not flag it.</b> {total} reports came in, the most of any area. But they are spread across {POBLACION_STREETS.length} streets and {kinds.length} problem types, and no street reports the same problem more than {max} time{max > 1 ? "s" : ""}. A high count alone is not a persistent problem.</div>
        <Checks items={[
          { rule: "3 or more reports of the same problem in the same place", why: `The most for any street and problem is ${max}.` },
          { rule: "A new report after an earlier one was resolved", why: "No problem type comes back on any street." },
        ]} />
        <h2 className="gap">Reports per street and problem type</h2>
        <div className="tw">
          <table>
            <thead><tr><th>Street</th>{kinds.map((c) => <th key={c}>{CONCEPTS[c]}</th>)}</tr></thead>
            <tbody>{POBLACION_STREETS.map((st) => (
              <tr key={st}><td>{st}</td>{kinds.map((c) => <td key={c}>{counts[`${st}|${c}`] || ""}</td>)}</tr>
            ))}</tbody>
          </table>
        </div>
        <p className="note">This is why UGAT avoids false alarms: it flags problems that return, not areas that are merely busy.</p>
      </>
    );
  }
  const rows = items.filter((r) => /purok 3/i.test(r.text));
  const r0 = rows[0];
  return (
    <>
      <h2><ShieldCheck size={15} aria-hidden="true" /> Not flagged</h2>
      <h3>Purok 3 drainage: fixed and stayed fixed</h3>
      <div className="why ok-box"><b>Why UGAT did not flag it.</b> The drain was reported on {fmt(r0.date)} and resolved on {fmt(r0.resolvedAt)}. No report about it has come in since, so there is no return to flag.</div>
      <Checks items={[
        { rule: "3 or more reports of the same problem in the same place", why: `Only ${rows.length} report.` },
        { rule: "A new report after an earlier one was resolved", why: `Nothing was reported after ${fmt(r0.resolvedAt)}.` },
      ]} />
      <ReportTable reports={rows} />
      <p className="note">This is why UGAT avoids false alarms: it flags problems that return, not areas that are merely busy.</p>
    </>
  );
}
