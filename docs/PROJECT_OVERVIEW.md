# Project Overview

> **Status note:** this was the pre-implementation product proposal. The pilot
> has since been built and extended with Phase 2 — Telegram emergency intake,
> operator verification, station dispatch and complaint escalation
> (`docs/EMERGENCY_RESPONSE.md`). Statements below about what UGAT "does not"
> do apply to the core intelligence layer, not the response loop.

## 1. Purpose

UGAT (Uncovering Government Action Trends) is a proposed AI-assisted intelligence layer for LGUs. It analyzes historical citizen-report exports to help staff identify service problems that recur after earlier reports were marked resolved.

The product focuses on the gap between **ticket closure** and **lasting resolution**. It helps staff see patterns across report descriptions, locations, and time.

## 2. Problem statement

Existing report records can be fragmented across time and phrased differently by different residents. A dashboard that only counts tickets may show activity but fail to reveal whether a previously addressed problem has returned.

UGAT aims to help answer:

- Which public-service problems keep returning?
- Where are recurring problems concentrated?
- What report records support a recurrence flag?
- Did a new related report appear after an earlier report was marked resolved?
- Which issues may need further human investigation?

## 3. Product position and boundaries

UGAT:

- Analyzes exported or otherwise authorized historical report data.
- Helps group related reports for staff review.
- Identifies candidate recurrence patterns using explicit temporal and resolution evidence.
- Provides explanations linked to source records.
- Supports, but does not replace, human judgment.

UGAT does not:

- Accept or route new citizen complaints as its primary purpose (Phase 2 does
  accept emergency reports through the pilot Telegram/web channels — a
  response workflow layered on top, not a replacement reporting system).
- Replace 8888, eGovPH, or an LGU's existing reporting system.
- Automatically declare that an LGU failed to resolve an issue.
- Determine legal responsibility or make enforcement decisions.
- Claim a root cause unless the source records explicitly support it.
- Treat report volume, sentiment, or semantic similarity alone as proof of recurrence.

## 4. Intended users and departments

| User / department | Likely need | MVP interaction |
|---|---|---|
| LGU administrator / system operator | Manage access and data imports | Import status and basic user access, if included |
| Public assistance / complaint desk | Review historical reports and status history | Search reports and inspect linked records |
| Department or service-unit staff | Understand recurring problems in their area | Review issue details and evidence |
| Planning / monitoring staff | Identify trends and locations needing attention | Dashboard, filters, and assistant questions |
| LGU leadership | Get a concise view of recurring concerns | Read-only dashboard and evidence summaries |
| Hackathon evaluator | Understand the value and workflow quickly | Guided demo using labeled synthetic data |

These are proposed user groups. Confirm actual roles and department names with the target LGU.

## 5. Core workflow

1. **Import** — receive an authorized historical report export.
2. **Validate** — check required columns, data types, and malformed rows.
3. **Normalize** — standardize dates, statuses, categories, and location fields while preserving originals.
4. **Interpret** — create searchable representations of report descriptions; multilingual support is a proposed capability.
5. **Group** — identify candidate related reports using semantic and structured signals.
6. **Compare** — inspect location compatibility, chronology, and resolution events.
7. **Evaluate recurrence** — require a related report after a prior resolution event.
8. **Explain** — produce a concise reason with report identifiers and dates.
9. **Review** — let authorized staff inspect evidence and decide what to do.
10. **Ask** — allow data-grounded questions over the available records.

## 6. Success criteria for the hackathon

The MVP is successful when a reviewer can:

- Load or view a clearly labeled dataset.
- Find a recurring issue without relying on raw keyword matching alone.
- Open the issue and inspect the reports behind its flag.
- See the resolution event and later report in chronological order.
- Understand why a high-volume but non-recurring case was not flagged.
- Ask a question and receive an answer grounded in identifiable records.
- See an explicit limitation or “insufficient evidence” response when the data cannot support a conclusion.

## 7. Demo walkthrough

Recommended demo narrative:

1. Show the dashboard and explain that UGAT analyzes historical reports.
2. Open the Mabini Street flooding example.
3. Show different resident phrasings grouped as one candidate problem.
4. Show earlier reports marked resolved and a later report appearing afterward.
5. Open the explanation and trace each statement to report records.
6. Contrast with a high-volume location where reports do not satisfy recurrence criteria.
7. Ask: “Which problems keep coming back?”
8. Show that the answer lists issue groups and source report IDs.

The provided walkthrough video illustrates this intended experience. It is not proof that the underlying features are implemented or validated.

## 8. Assumptions and open questions

- **TBD:** Which LGU export format will be supported first?
- **TBD:** Which fields are consistently present in source exports?
- **TBD:** What counts as the same or sufficiently nearby location?
- **TBD:** How will the team handle missing or conflicting resolution timestamps?
- **TBD:** Which languages must the demo support?
- **TBD:** Which AI provider, if any, will be used?
- **TBD:** Is authentication required for the hackathon demonstration?
- **TBD:** What retention and deletion policy applies to imported files?

Do not silently convert these assumptions into requirements. Record team decisions in an ADR.
