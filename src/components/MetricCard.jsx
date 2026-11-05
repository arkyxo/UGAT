import React, { useEffect, useState } from "react";

export default function MetricCard({ icon: Icon, label, value, hint, tone, children }) {
  const isNum = typeof value === "number";
  const [disp, setDisp] = useState(isNum ? 0 : value);

  useEffect(() => {
    if (!isNum || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setDisp(value);
      return;
    }
    let raf;
    const t0 = performance.now(), dur = 650;
    const tick = (t) => {
      const p = Math.min(1, (t - t0) / dur);
      setDisp(Math.round(value * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, isNum]);

  return (
    <div className={`metric${tone ? ` t-${tone}` : ""}`}>
      <span className="metric-label">
        {Icon && <span className={`metric-ico${tone ? ` t-${tone}` : ""}`}><Icon size={16} aria-hidden="true" /></span>}
        {label}
      </span>
      <b>{disp}</b>
      {hint && <span className="metric-hint" title={hint}>{hint}</span>}
      {children && <div className="metric-extra">{children}</div>}
    </div>
  );
}
