import { CONCEPTS } from "./lexicon.js";
import { iso } from "./format.js";
import { suggestFor } from "./suggest.js";
import { matchLabel } from "./detect.js";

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
    `**Came back after a fix:** ${flag.returns.length} report${flag.returns.length > 1 ? "s" : ""} filed after an earlier one was marked resolved, latest on ${iso(last.date)}`,
    "",
    "## Why it was flagged",
    `${flag.reports.length} reports describe the same problem in this area. ${resolved} were marked resolved, then a new report arrived on ${iso(last.date)}. Possible persistent problem: field investigation recommended.`,
    "",
    ...(flag.confidence ? [`**Match confidence:** ${flag.confidence.level} (${flag.confidence.reasons.join("; ")})`, ""] : []),
    ...(flag.evidence ? ["## Matching rules", ...flag.evidence.map((e) => `- ${e.passed ? "Met" : "Not met"}: ${e.rule}. ${e.detail}`), ""] : []),
    "## Reports",
    ...flag.reports.map((r) => {
      const m = flag.matches?.find((x) => x.id === r.id);
      return `- #${r.id} | ${iso(r.date)} | ${r.text} | ${r.resolvedAt ? "resolved " + iso(r.resolvedAt) : "not resolved"}${m ? ` | matched by ${matchLabel(m.how)}` : ""}`;
    }),
    "",
    "## Suggested next step",
    suggestFor(flag.c, flag.a),
    "",
    `_UGAT flags leads for staff review — investigate before acting. Suggestions are advisory. Generated ${iso(new Date())}._`,
  ].join("\n");
}
