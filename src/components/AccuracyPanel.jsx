import React from "react";
import { Target, CheckCircle2, AlertTriangle, Keyboard, Sparkles } from "lucide-react";
import { PLANTED_PROBLEMS } from "../data/reports.js";
import { pct } from "../engine/format.js";

function Bar({ value, tone }) {
  const p = Math.max(0, Math.min(1, value ?? 0));
  return (
    <div className="accbar" role="img" aria-label={`${pct(p)}`}>
      <i className={tone} style={{ width: `${p * 100}%` }} />
      <span>{pct(p)}</span>
    </div>
  );
}

function Method({ name, icon: I, s }) {
  if (!s) {
    return (
      <div className="accmethod pending">
        <div className="acchead"><I size={15} aria-hidden="true" /><b>{name}</b><span className="chip">Not run</span></div>
        <p className="note" style={{ margin: "8px 0 0" }}>Click “Analyse with AI” at the top to measure this method.</p>
      </div>
    );
  }
  return (
    <div className="accmethod">
      <div className="acchead"><I size={15} aria-hidden="true" /><b>{name}</b><span className="chip ok">{s.found} of {PLANTED_PROBLEMS} found</span></div>
      <div className="accgrid">
        <div><span className="k">Flagged</span><b>{s.flagged}</b></div>
        <div><span className="k">False alarms</span><b className={s.falseAlarms ? "warn-txt" : ""}>{s.falseAlarms}</b></div>
        <div><span className="k">Precision</span><Bar value={s.precision} tone="ok" /></div>
        <div><span className="k">Recall</span><Bar value={s.recall} tone="warn" /></div>
      </div>
    </div>
  );
}

export default function AccuracyPanel({ keywords, claude }) {
  return (
    <section className="panel" aria-label="Accuracy">
      <h2><Target size={15} aria-hidden="true" /> How accurate is UGAT on the demo data?</h2>
      <div className="accwrap">
        <Method name="Keyword matching" icon={Keyboard} s={keywords} />
        <Method name="AI matching" icon={Sparkles} s={claude} />
      </div>
      <p className="note">
        <CheckCircle2 size={12} aria-hidden="true" /> Precision = share of flagged problems that were real.&ensp;
        <AlertTriangle size={12} aria-hidden="true" /> Recall = share of the {PLANTED_PROBLEMS} planted problems found.
        The data is synthetic and small — this shows the method works on known patterns, not real-world accuracy.
      </p>
    </section>
  );
}
