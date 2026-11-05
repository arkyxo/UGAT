import React from "react";
import { SearchX } from "lucide-react";

export default function EmptyState({ title = "No matching issues", children }) {
  return (
    <div className="empty">
      <SearchX size={28} aria-hidden="true" />
      <p><b>{title}</b></p>
      {children && <p>{children}</p>}
    </div>
  );
}
