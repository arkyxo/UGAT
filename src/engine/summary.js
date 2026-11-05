import { CONCEPTS } from "./lexicon.js";
import { iso } from "./format.js";
import { suggestFor } from "./suggest.js";

export function summaryFor(flag) {
  const problem = CONCEPTS[flag.c] ?? "Unknown problem";
  const resolved = flag.reports.filter((r) => r.resolvedAt).length;
  const last = flag.returns[flag.returns.length - 1];
  return [
    "# UGAT evidence summary",
    "",
    `**Problem:** ${problem}`,
    `**Place:** ${flag.a}`,
    `**Reports:** ${flag.reports.length} (${resolved} marked resolved)`,
    `**Returned after resolution:** ${flag.returns.length} time${flag.returns.length > 1 ? "s" : ""}, latest on ${iso(last.date)}`,
    "",
    "## Why it was flagged",
    `${flag.reports.length} reports describe the same problem in this area. ${resolved} were marked resolved, then a new report arrived on ${iso(last.date)}. Possible persistent problem: field investigation recommended.`,
    "",
    "## Reports",
    ...flag.reports.map((r) => `- #${r.id} | ${iso(r.date)} | ${r.text} | ${r.resolvedAt ? "resolved " + iso(r.resolvedAt) : "not resolved"}`),
    "",
    "## Suggested next step",
    suggestFor(flag.c, flag.a),
    "",
    `_UGAT flags leads for staff review — investigate before acting. Suggestions are advisory. Generated ${iso(new Date())}._`,
  ].join("\n");
}
