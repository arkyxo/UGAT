# UI/UX Proposal

> **Status: IMPLEMENTED (and extended).** The screens below were the design
> direction; the built app follows the same principles (light UGAT palette,
> Lucide icons, responsive). Since then the UI has grown: Emergency Desk,
> Escalations, Live Inbox, Assistant page, and the separate Emergency
> Response Portal (`portal/`) with its own alert-board design.

## 1. Design goal

Create a clean, modern, approachable dashboard for LGU personnel. The interface should make the evidence behind a recurring-issue flag easy to understand without requiring users to understand AI or data science.

Prioritize clarity and a smooth demo over decorative effects or complex interactions.

## 2. Visual principles

- Light theme by default.
- Simple typography with clear hierarchy.
- Consistent spacing, alignment, and component sizing.
- Neutral backgrounds with restrained accent colors.
- Use color purposefully for statuses and data meaning.
- Use icons, not emojis, throughout the product.
- Use one consistent icon set, such as Lucide.
- Maintain accessible contrast, readable labels, and keyboard focus states.
- Avoid unnecessary animations, gradients, excessive shadows, and decorative charts.
- Design responsive layouts for desktop first, with a usable mobile layout.

## 3. Proposed application shell

```text
+---------------------------------------------------------------+
| UGAT                                      Dataset: DEMO DATA   |
+------------------+--------------------------------------------+
| [icon] Overview  | Dashboard                                  |
| [icon] Issues    |                                            |
| [icon] Assistant |  [Total reports] [Recurrence] [Under review]|
| [icon] Import    |                                            |
|                  |  Recurring issue trends                    |
|                  |                                            |
|                  |  Recent recurring issues                   |
|                  |  --------------------------------------    |
|                  |  Issue | Location | Reports | Status       |
+------------------+--------------------------------------------+
```

The actual icon glyphs should come from the chosen icon library. The bracketed labels above are placeholders, not literal UI content.

## 4. Proposed screens

### Screen A — Dashboard

**Purpose:** Orient the user quickly.

**Layout**
- Page title and short description.
- Visible dataset indicator, such as `DEMO DATA — SYNTHETIC`.
- Three or four meaningful metric cards.
- One simple trend chart only if the dataset supports it.
- Recent recurring-issue table.
- Clear link to view all issues.

**Avoid**
- Too many KPI cards.
- Decorative charts with no decision value.
- Ambiguous metrics such as “risk score” without an explanation.

### Screen B — Recurring Issues

**Purpose:** Help staff find and compare recurrence candidates.

**Layout**
- Search field.
- Small set of filters: category, location, date range, and status.
- Table columns: issue, location, report count, latest report, recurrence status.
- Row selection opens issue details.
- Empty state explains that no matching issues were found.

### Screen C — Issue Details

**Purpose:** Make the flag explainable.

**Layout**
1. Issue title, location, and current review status.
2. “Why this was flagged” explanation.
3. Evidence summary with linked report IDs.
4. Vertical timeline showing report and resolution events.
5. Related report table with date, description, status, and source ID.
6. Limitations or missing evidence, when applicable.

The explanation and source evidence should be visible without excessive scrolling on a typical laptop display.

### Screen D — UGAT Assistant

**Purpose:** Let staff ask questions about the dataset.

**Layout**
- Simple conversation area.
- Suggested example questions.
- Input field and send action.
- Answer area with source report IDs.
- Clear “insufficient data” response when appropriate.

Do not present the assistant as an unrestricted chatbot. It is a data-grounded interface to the available report records.

### Screen E — Data Import

**Purpose:** Load an authorized historical export.

**Layout**
- Supported file type and required-column guidance.
- File selection/drop zone.
- Validation preview.
- Import result: accepted, rejected, skipped.
- Error details with row references where possible.

If file upload is not ready for the hackathon, use a clearly labeled sample dataset and do not show a fake upload-success flow.

## 5. Navigation

Recommended sidebar:

| Icon concept | Label | Destination |
|---|---|---|
| Layout dashboard | Overview | Dashboard |
| List / alert circle | Recurring Issues | Issue list |
| Message circle | UGAT Assistant | Assistant |
| File up | Import Data | Data import |

Use icon names from the selected icon library; do not use emoji characters. Keep text labels visible beside icons on desktop. On narrow screens, use an accessible compact navigation pattern.

## 6. Reusable components

- `AppSidebar`
- `TopBar`
- `PageHeader`
- `DatasetNotice`
- `MetricCard`
- `StatusBadge`
- `SearchInput`
- `FilterBar`
- `DataTable`
- `IssueSummary`
- `EvidenceList`
- `ReportTimeline`
- `AssistantMessage`
- `SourceReference`
- `EmptyState`
- `ErrorState`
- `LoadingState`
- `ConfirmationDialog`

Use a shared component for each repeated pattern rather than implementing inconsistent one-off versions.

## 7. Status and color semantics

Choose a restrained palette and document exact tokens after the design system is selected.

| Status | Suggested treatment | Meaning |
|---|---|---|
| Recurrence candidate | Amber / warning | Evidence suggests a report returned after resolution; review needed |
| Under review | Blue / informational | Staff is examining the issue |
| Resolved / closed | Green / success | Source system indicates resolved/closed |
| Insufficient evidence | Neutral gray | Data does not support a confident classification |
| Import error | Red / error | Import or validation failed |

Color must never be the only way to communicate status; include text labels and accessible contrast.

## 8. Interaction rules

- Make the whole issue row selectable, but retain clear keyboard access.
- Keep filters understandable and easy to reset.
- Show confirmation before destructive actions.
- Provide immediate feedback for import and query actions.
- Preserve filters when returning from issue details, if practical.
- Do not hide evidence behind decorative interactions.
- Avoid auto-playing motion or distracting shimmer effects.

## 9. Responsive behavior

- Desktop: persistent sidebar and full issue table.
- Tablet: compact sidebar and horizontally scrollable tables where necessary.
- Mobile: compact navigation, stacked metric cards, and readable issue summaries.
- Do not shrink dense tables until text becomes unreadable; switch to a card/list presentation on small screens.

## 10. Hackathon implementation priority

**P0:** app shell, dashboard, recurring-issues table, issue detail with evidence timeline, assistant answer view.

**P1:** import screen and real upload validation, responsive refinements, additional filters, optional map.

**Defer:** advanced settings, elaborate animation, complex map layers, notification center, user profile customization, and features not needed for the demo.

## 11. UX acceptance checklist

- [ ] A first-time user can identify what UGAT does from the dashboard.
- [ ] Synthetic/demo data is clearly labeled.
- [ ] The user can reach recurring issues in one click from the sidebar.
- [ ] A user can understand why an issue was flagged.
- [ ] Report IDs and timeline evidence are easy to find.
- [ ] A high-volume non-recurring example is not presented as recurring.
- [ ] Every icon has an accessible label or accompanying text.
- [ ] No emojis appear in the interface.
- [ ] Empty, loading, and error states are designed.
- [ ] The main workflow is usable at desktop and mobile widths.
