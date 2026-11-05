# Architecture Decision Record Index

## Purpose

Use Architecture Decision Records (ADRs) to document decisions that affect the system's structure, dependencies, data handling, or long-term maintainability.

The items below were originally proposed decisions; the register now records
the choices made during implementation (individual ADR files to be written as
needed — the summaries here are the decision of record for the pilot).

## Status vocabulary

- **PROPOSED** — decision needed.
- **ACCEPTED** — team has approved the decision.
- **REJECTED** — considered and not selected.
- **SUPERSEDED** — replaced by a later ADR.

## Decision register

| ADR | Topic | Status | Decision owner |
|---|---|---|---|
| ADR-001 | Frontend framework and UI component approach | ACCEPTED — React 18 + Vite, Lucide icons, plain CSS design tokens (two apps: `src/`, `portal/`) | Engineering |
| ADR-002 | Backend framework and API contract | ACCEPTED — Express REST + Server-Sent Events (`/api/*`, `server/events.js`) | Engineering |
| ADR-003 | Database and report data model | ACCEPTED — JSON-file collections (`server/db.js`, `server/store.js`); swap for a DB in production | Engineering |
| ADR-004 | AI / embedding provider and data policy | ACCEPTED — OpenRouter active; Gemini/Ollama/Anthropic switchable via `PROVIDER`; report text clipped before prompts | Product + engineering |
| ADR-005 | Recurrence evaluation rules | ACCEPTED — return-after-resolution in `src/engine/detect.js`, AI only labels/groups | Product + engineering |
| ADR-006 | Authentication and role model | ACCEPTED — staff PIN → bearer session, roles admin/operator/station/dept/executive, hashed PINs + throttle | Engineering |
| ADR-007 | Hosting and deployment approach | PROPOSED — local dev only so far; portal is a standalone static bundle + shared API | TBD |

## Conflict review

**Current result:** no contradictions found between the built system and the
product rules in the README (volume alone never flags, no unsupported
root-cause claims, humans make all decisions).

When new decisions are made or contradictions found:
1. Review all existing ADRs and architecture notes.
2. Compare them with the product boundaries and non-negotiable rules in the README.
3. Identify contradictions, such as treating volume alone as recurrence or allowing unsupported AI root-cause claims.
4. Record the conflict and resolution in a new ADR.
5. Update the index and affected documentation.

## ADR template

Create one file per decision, for example `ADR-001-frontend-framework.md`.

```markdown
# ADR-001: <Decision title>

- Status: PROPOSED
- Date: YYYY-MM-DD
- Decision owners: TBD

## Context
What problem or constraint requires a decision?

## Decision drivers
- Hackathon delivery time
- Team familiarity
- Maintainability
- Cost and free-tier constraints
- Privacy and data handling
- Integration needs

## Options considered
1. Option A
2. Option B
3. Option C

## Decision
What was selected, and why?

## Consequences
What becomes easier or harder? What trade-offs are accepted?

## Verification
How will the team confirm that the decision works?

## Related decisions
- ADR-XXX
```
