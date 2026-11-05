# MVP Task Separation and Delivery Plan

## 1. Delivery strategy

Build one reliable end-to-end story before adding breadth:

**Dataset → normalized reports → candidate groups → recurrence check → evidence explanation → dashboard review.**

For a hackathon, prefer a small, deterministic workflow with transparent evidence over many partially working AI features.

## 2. MVP scope

### P0 — required for the demo

- [x] P0-01: Agree on report data contract and synthetic sample dataset.
- [x] P0-02: Build application shell and navigation.
- [x] P0-03: Display dashboard summary and recent recurring candidates.
- [x] P0-04: Display searchable recurring-issues table.
- [x] P0-05: Display issue details with report evidence and timeline.
- [x] P0-06: Implement recurrence eligibility rule.
- [x] P0-07: Provide evidence-grounded explanation.
- [x] P0-08: Provide assistant query for a small set of supported questions.
- [x] P0-09: Add empty, loading, error, and no-evidence states.
- [x] P0-10: Verify the demo dataset and walkthrough end to end.

### P1 — implement only if P0 is stable

- [x] P1-01: CSV upload and validation. (Extended: .xlsx/.xls import plus downloadable Excel/CSV templates.)
- [x] P1-02: Multilingual semantic grouping. (English, Filipino, Taglish and Cebuano/Bisaya keywords and place aliases.)
- [x] P1-03: Map or geographic visualization. (Leaflet + OpenStreetMap on the Overview; no API key needed.)
- [x] P1-05: Export or share an evidence summary. (Per-issue Markdown export on the Issues screen.)
- [x] P1-06: Additional assistant questions and filters. (Full-page Assistant + floating Ask UGAT.)

### Phase 2 — delivered after the first MVP

- [x] Live citizen intake via Telegram bot (+ camera-only photo evidence).
- [x] Emergency incidents: operator verification, auto-dispatch to nearest
  active station, station response workflow (Emergency Response Portal).
- [x] Complaint escalation to officials; escalated problems also dispatch
  responders (ESC ↔ INC cross-link).

### Still out of scope

- Replacing existing government reporting platforms.
- Automated enforcement or resolution decisions (dispatch is human-triggered).
- Predictive claims about future incidents.
- Automatic root-cause determination.
- Complex workflow automation and multi-agency integrations.
- Production-grade multi-tenant deployment unless explicitly required.

## 3. Work packages

| ID | Work package | Owner profile | Depends on | Deliverable |
|---|---|---|---|---|
| WP-01 | Product and data contract | Product / data | None | Field definitions, statuses, sample data |
| WP-02 | UI foundation | Frontend | WP-01 | App shell, navigation, reusable components |
| WP-03 | Data ingestion and normalization | Backend / data | WP-01 | Normalized report records |
| WP-04 | Grouping and recurrence logic | Backend / AI | WP-03 | Candidate groups and recurrence result |
| WP-05 | Evidence explanation | Backend / AI | WP-04 | Explanation with report references |
| WP-06 | Dashboard and issue views | Frontend | WP-02, WP-04, WP-05 | Working dashboard and detail screens |
| WP-07 | Assistant | Frontend + backend / AI | WP-03, WP-05 | Supported Q&A with evidence |
| WP-08 | Verification and demo | Whole team | WP-06, WP-07 | Executed checks and demo script |

Owner profiles are suggestions, not assigned people. Assign actual owners in the repository issue tracker.

## 4. Suggested task-level acceptance criteria

### WP-01 — data contract

- Required fields and optional fields are documented.
- Original source values can be traced after normalization.
- Synthetic records are visibly labeled.
- At least one recurring and one non-recurring scenario are represented.
- Invalid and missing values have documented handling.

### WP-02 — UI foundation

- Sidebar navigation links to the agreed MVP pages.
- Current page is visually identifiable.
- Layout works at common desktop and mobile widths.
- Icons come from one consistent icon library; no emoji are used.
- Shared components have consistent spacing and typography.

### WP-03 — ingestion and normalization

- Supported file type and required columns are documented.
- Invalid rows are reported rather than silently discarded.
- Dates and statuses are normalized consistently.
- Import summary reports accepted, rejected, and skipped rows.
- Raw source values remain available for evidence review.

### WP-04 — grouping and recurrence

- Similarity is used to propose related reports, not to prove recurrence by itself.
- Location and chronology are considered.
- A later related report must occur after a prior report's resolved timestamp.
- High volume without a return-after-resolution sequence is not flagged.
- Missing or ambiguous status/timestamp data results in “insufficient evidence” or review, not a confident flag.

### WP-05 — explanation

- Each factual statement is traceable to report IDs and fields.
- The explanation distinguishes observed evidence from interpretation.
- The explanation does not invent a root cause.
- Unsupported claims are omitted or labeled unknown.

### WP-06 — dashboard and issue views

- Summary metrics are calculated from the displayed dataset.
- The issue list supports basic search and filtering.
- Detail view displays related records and chronological status events.
- Empty and error states are understandable.

### WP-07 — assistant

- Assistant answers only from the available dataset.
- Answers include report IDs or links to records.
- Unsupported questions receive a limitation response.
- The assistant does not fabricate counts, locations, dates, or causes.

### WP-08 — verification and demo

- The demo script can be completed from a clean start.
- Recurring and non-recurring examples both work.
- The team records which checks were actually run.
- Known limitations are disclosed during the demo.

## 5. Dependency overview

- WP-01 is the foundation for all data-dependent work.
- WP-02 can proceed in parallel with WP-03 after the basic data contract is agreed.
- WP-04 depends on normalized data from WP-03.
- WP-05 depends on the output and evidence references from WP-04.
- WP-06 depends on the UI shell plus stable issue and explanation data.
- WP-07 depends on queryable report data and evidence-grounded outputs.
- WP-08 depends on an integrated application.

## 6. Dependency graph

```mermaid
flowchart TD
    A[WP-01 Data contract and sample data]
    B[WP-02 UI foundation]
    C[WP-03 Ingestion and normalization]
    D[WP-04 Grouping and recurrence]
    E[WP-05 Evidence explanation]
    F[WP-06 Dashboard and issue views]
    G[WP-07 UGAT Assistant]
    H[WP-08 Verification and demo]

    A --> B
    A --> C
    C --> D
    D --> E
    B --> F
    D --> F
    E --> F
    C --> G
    E --> G
    F --> H
    G --> H
```

## 7. Suggested parallel work sequence

1. **Shared kickoff:** agree on data contract, recurrence definition, stack, and visual direction.
2. **Parallel track A:** frontend builds shell, dashboard skeleton, table, and detail layout using mock data.
3. **Parallel track B:** data/backend builds normalization and deterministic recurrence evaluation.
4. **Parallel track C:** AI/data contributor tests semantic grouping and explanation grounding against fixed examples.
5. **Integration:** connect frontend to stable response shapes.
6. **Hardening:** test negative cases, empty states, and unsupported questions.
7. **Demo freeze:** stop adding features; fix only demo-breaking defects and verify the walkthrough.

## 8. Delivery rules for every task

Every task must include:

- A unique ID and a concise outcome.
- Scope and explicit non-goals.
- Owner and reviewer.
- Dependencies.
- Input and output contract.
- Acceptance criteria that can be checked.
- Test or verification steps.
- Known risks and limitations.
- Status using the labels in the README.

A task is not complete merely because code was written. Mark it IMPLEMENTED after code exists, EXECUTED after the checks were run, and PASSED only when results meet expectations.

## 9. Definition of done

A task is done when its acceptance criteria are met, relevant checks are executed, the result is reviewed, and remaining limitations are documented. For a hackathon, a demo shortcut may be accepted, but it must be labeled as a shortcut rather than presented as production-ready.
