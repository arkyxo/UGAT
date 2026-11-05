# Feature Documentation

This document defines proposed MVP behavior — the feature contracts the
implementation was built against. F-01 through F-09 exist in the current
app; Phase 2 (emergency response & escalation) added features beyond this
spec, documented in `EMERGENCY_RESPONSE.md`.

## F-01 — Dashboard

**Purpose:** Give LGU personnel a quick overview of the report dataset and recurring-issue candidates.

**Proposed content**
- Total imported reports.
- Number of recurrence candidates.
- Number of issue groups under review.
- Recent report activity.
- Recurring issue list preview.
- Map of report locations (Leaflet/OpenStreetMap, no API key): large markers for recurring problems, small dots for other places. Places without known coordinates are placed approximately and this is disclosed in the UI.
- Optional trend chart when the underlying data supports it.

**Rules**
- Every metric must be calculated from the current dataset.
- Synthetic data must have a visible demo label.
- Do not label total report volume as recurrence.
- Avoid showing metrics that cannot be explained.

**Acceptance criteria**
- A user can identify the number of recurrence candidates.
- Selecting an issue opens its detail view.
- Empty datasets show a helpful empty state.

## F-02 — Data import

**Purpose:** Load historical report exports.

**MVP behavior**
- Show supported file format and required columns.
- Validate file structure before processing.
- Report accepted, rejected, and skipped rows.
- Show a clear import result.
- Preserve source identifiers and raw values.

**Safety and integrity**
- Do not silently discard invalid rows.
- Do not imply that an import succeeded if processing failed.
- Do not use real personal data in a public demo without authorization and safeguards.

**Acceptance criteria**
- Invalid format produces a clear error.
- Missing required columns are identified.
- Import summary matches processed row counts.

## F-03 — Report normalization

**Purpose:** Standardize fields so reports can be compared.

**Proposed behavior**
- Normalize status values to a controlled vocabulary.
- Parse dates into a consistent timezone-aware representation.
- Normalize category and location fields where possible.
- Preserve raw values for traceability.
- Mark missing or ambiguous values.

**Acceptance criteria**
- A normalized record can be traced to its source row.
- Invalid dates do not become fabricated dates.
- Unknown statuses remain unknown or flagged for review.

## F-04 — Related-report grouping

**Purpose:** Find reports that may describe the same public-service problem.

**Signals**
- Description meaning and relevant keywords.
- Category, if available.
- Location compatibility.
- Time proximity, where useful.

**Rules**
- Similarity creates a candidate relationship, not a proven recurrence.
- Preserve report-level membership and grouping rationale.
- Provide a way for staff to inspect the source reports.
- Do not merge records solely because they share a broad category.

**Acceptance criteria**
- Multilingual or differently worded examples can be grouped when supported by the selected method.
- Clearly unrelated reports are not grouped in the test set.
- Group membership can be inspected.

## F-05 — Recurrence evaluation

**Purpose:** Identify a related report that appears after an earlier report was marked resolved.

**Required evidence**
- A prior related report with a resolved status.
- A reliable resolved timestamp.
- A later related report submitted after that timestamp.
- Sufficient relationship and location evidence under the team's policy.

**Do not flag when**
- Report count is high but there is no post-resolution report.
- Reports are similar but no prior resolution event is known.
- Required dates or statuses are missing or contradictory.
- The candidate relationship is too uncertain.

**Possible outcomes**
- `RECURRENCE_CANDIDATE`
- `NOT_RECURRING`
- `INSUFFICIENT_EVIDENCE`
- `NEEDS_HUMAN_REVIEW`

These are proposed values; finalize them in the data contract.

## F-06 — Evidence-based explanation

**Purpose:** Explain why an issue was or was not flagged.

**Required explanation elements**
- What pattern was observed.
- Which report IDs support it.
- Which report was marked resolved and when.
- Which later report appeared and when.
- What evidence is missing or uncertain.

**Prohibited behavior**
- Inventing report records, counts, dates, or locations.
- Claiming a root cause without source evidence.
- Converting correlation into causation.
- Hiding uncertainty.

**Example explanation — synthetic illustration**

> Flagged as a recurrence candidate because reports R-001 to R-004 describe a similar flooding issue in the same area. R-003 was marked resolved on October 18, and R-004 was submitted on October 21. Staff should review the linked records to confirm the relationship.

This example is illustrative and not a claim about an actual LGU.

## F-07 — UGAT Assistant

**Purpose:** Let staff ask questions about patterns in the available report dataset.

**Initial supported questions**
- Which problems keep coming back?
- Which location has the most recurrence candidates?
- Why was this issue flagged?
- Which high-volume areas do not meet recurrence criteria?

**Response rules**
- Answer only from the available dataset.
- Include report IDs and relevant dates.
- Explain when the dataset is insufficient.
- Do not invent causes or infer facts that are not in the records.
- Keep answers concise and understandable to non-technical staff.

**Acceptance criteria**
- Answers can be traced to report records.
- Unsupported questions receive a clear limitation response.
- Counts match the query result.

## F-08 — Issue details and review

**Purpose:** Give staff enough context to inspect a candidate.

**Proposed content**
- Issue label and location.
- Recurrence status.
- Explanation.
- Related report list.
- Report and resolution timeline.
- Evidence and limitations.
- Optional staff review status.

**Human authority**
UGAT presents evidence and candidate resolutions for review. Suggested next steps are advisory only — authorized LGU personnel decide whether further action is needed.

## F-09 — Search and filters

**Proposed filters**
- Category.
- Location.
- Recurrence status.
- Date range.
- Review status, if implemented.

Search and filter behavior must not silently change the underlying recurrence classification.
