import React, { useState } from "react";
import { Check, AlertTriangle, Clock } from "lucide-react";
import { fmt } from "../engine/format.js";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const W = 720;

export default function Timeline({ reports, returns, range }) {
  const [sel, setSel] = useState(null);
  const { start: x0, end: x1 } = range;
  const X = (d) => 20 + ((d - x0) / (x1 - x0)) * (W - 40);

  const ticks = [];
  for (let d = new Date(x0); d < x1; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) ticks.push(d);
  const multiYear = x0.getFullYear() !== new Date(x1.getTime() - 1).getFullYear();
  const step = ticks.length > 14 ? 2 : 1;

  return (
    <div className="tl">
      <div className="tllegend">
        <span><span className="lgicon ok"><Check size={11} aria-hidden="true" /></span>Resolved</span>
        <span><span className="lgicon warn"><AlertTriangle size={11} aria-hidden="true" /></span>Came back after a fix, open</span>
        <span><span className="lgicon mute"><Clock size={11} aria-hidden="true" /></span>Unresolved</span>
      </div>
      <svg viewBox={`0 0 ${W} 120`} width="100%" style={{ minWidth: 560 }} role="img" aria-label="Evidence timeline">
        <line x1="20" x2={W - 20} y1="60" y2="60" stroke="var(--line)" strokeWidth="2" />
        {ticks.map((d, i) => i % step === 0 && (
          <text key={d.getTime()} x={X(d)} y="108">{MONTHS[d.getMonth()]}{multiYear && (d.getMonth() === 0 || i === 0) ? ` ’${String(d.getFullYear()).slice(2)}` : ""}</text>
        ))}
        {reports.map((r) => {
          const back = returns.includes(r);
          const x = X(r.date);
          const status = r.resolvedAt ? "ok" : back ? "warn" : "mute";
          const label = r.resolvedAt ? `Resolved ${fmt(r.resolvedAt)}` : back ? "Came back, open" : "Unresolved";
          const Icon = r.resolvedAt ? Check : back ? AlertTriangle : Clock;
          return (
            <g key={r.id} className={`tlm ${status} ${sel?.id === r.id ? "sel" : ""}`}
              role="button" tabIndex={0} style={{ cursor: "pointer" }}
              onClick={() => setSel(sel?.id === r.id ? null : r)}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setSel(r); } }}>
              <title>#{r.id} — {fmt(r.date)} · {label}</title>
              {r.resolvedAt && <line x1={x} x2={X(r.resolvedAt)} y1="60" y2="60" stroke="var(--ok)" strokeWidth="5" opacity=".55" />}
              <circle cx={x} cy="60" r="11" />
              <Icon x={x - 5.5} y={54.5} width={11} height={11} strokeWidth={2.4} />
              <text x={x} y="38" textAnchor="middle">{fmt(r.date)}</text>
            </g>
          );
        })}
      </svg>
      {sel && (
        <div className="tldetails">
          <b>Report #{sel.id}</b> — {fmt(sel.date)}
          {sel.resolvedAt ? ` · resolved ${fmt(sel.resolvedAt)}` : " · unresolved"}
          {returns.includes(sel) && " · came back after a fix"}
          <p>{sel.text}</p>
        </div>
      )}
    </div>
  );
}
