import React from "react";
import { fmt } from "../engine/format.js";
import StatusBadge from "./StatusBadge.jsx";

export default function ReportTable({ reports, returns = [], showId = false }) {
  return (
    <div className="tw cardsm">
      <table>
        <thead>
          <tr>{showId && <th>Report</th>}<th>Date</th><th>What the resident wrote</th><th>Status</th></tr>
        </thead>
        <tbody>
          {reports.map((r) => (
            <tr key={r.id}>
              {showId && <td data-label="Report">#{r.id}</td>}
              <td data-label="Date">{fmt(r.date)}</td>
              <td data-label="What the resident wrote">{r.text}</td>
              <td data-label="Status">
                {r.resolvedAt
                  ? <StatusBadge tone="resolved">Resolved {fmt(r.resolvedAt)}</StatusBadge>
                  : <StatusBadge tone={returns.includes(r) ? "returned" : "open"} />}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
