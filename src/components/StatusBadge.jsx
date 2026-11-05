import React from "react";

const TONES = {
  candidate: { cls: "warn", label: "Recurrence candidate" },
  review: { cls: "info", label: "Under review" },
  needs: { cls: "info", label: "Needs review" },
  watch: { cls: "muted", label: "Repeated, unresolved" },
  resolved: { cls: "ok", label: "Resolved" },
  returned: { cls: "warn", label: "Came back, open" },
  open: { cls: "muted", label: "Open" },
  notflagged: { cls: "muted", label: "Not flagged" },
  error: { cls: "err", label: "Import error" },
  high: { cls: "err", label: "High" },
  medium: { cls: "warn", label: "Medium" },
  low: { cls: "muted", label: "Low" },
};

export default function StatusBadge({ tone, children }) {
  const t = TONES[tone] ?? TONES.open;
  return <span className={`badge ${t.cls}`}>{children ?? t.label}</span>;
}
