import React from "react";
import { Info } from "lucide-react";

export default function DatasetNotice({ name }) {
  if (!name) return null;
  return (
    <span className="dataset">
      <Info size={14} aria-hidden="true" /> IMPORTED DATA — {name}
    </span>
  );
}
