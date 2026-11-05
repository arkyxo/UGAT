# System Architecture — Proposed

> This was the pre-implementation logical architecture. The built system keeps
> the same component separation; for the as-built picture see the README
> "Project structure" section and `docs/EMERGENCY_RESPONSE.md` (Phase 2 adds a
> second frontend, staff auth, SSE, incidents/stations/escalations stores).
>
> **As-built stack:** React 18 + Vite frontends (`src/` analyst app, `portal/`
> Emergency Response Portal), Express backend (`server/`), JSON-file stores
> (`server/db.js`, `server/store.js`), Server-Sent Events for live updates,
> OpenRouter as the active LLM provider (Gemini/Ollama/Anthropic supported via
> `PROVIDER`), vitest for tests.

## 1. Architecture goals

- Keep recurrence rules understandable and testable.
- Separate source data, normalized data, AI-assisted grouping, and final recurrence decisions.
- Make every flag traceable to report records.
- Allow the UI to work with stable API contracts.
- Keep the MVP small enough to build and demonstrate during a hackathon.

## 2. Logical components

| Component | Responsibility | Status |
|---|---|---|
| Web application | Dashboard, issue list, issue detail, assistant UI | PROPOSED |
| API layer | Validates requests and returns structured results | PROPOSED |
| Import/validation module | Reads supported report exports and validates fields | PROPOSED |
| Normalization module | Standardizes dates, statuses, categories, and locations | PROPOSED |
| Report store | Stores imported report records and metadata | PROPOSED |
| Similarity/grouping module | Finds candidate related reports | PROPOSED |
| Recurrence evaluator | Applies explicit return-after-resolution rules | PROPOSED |
| Explanation service | Produces evidence-grounded summaries | PROPOSED |
| Assistant/query service | Answers supported questions from stored records | PROPOSED |
| Audit/logging | Records imports and important user actions | PROPOSED |

## 3. High-level data flow

```mermaid
flowchart LR
    A[Historical report export] --> B[Import and validation]
    B --> C[Normalization]
    C --> D[(Report store)]
    D --> E[Candidate grouping]
    E --> F[Location and timeline comparison]
    F --> G[Recurrence evaluator]
    G --> H[Evidence explanation]
    H --> I[Dashboard and issue detail]
    D --> J[Assistant query]
    H --> J
    J --> I
    I --> K[Human LGU review]
```

## 4. Recurrence decision model

A recurrence candidate should satisfy all applicable conditions:

1. Reports are sufficiently related in issue meaning.
2. Their locations are compatible under the agreed location policy.
3. At least one earlier related report has a reliable resolved timestamp.
4. A later related report was submitted after that resolved timestamp.
5. The supporting records are available for review.

Semantic similarity is a candidate-generation signal. It is not sufficient evidence on its own.

### Conceptual pseudocode

```text
for each candidate_issue_group:
    order reports by submitted_at

    for each earlier_report:
        if earlier_report.status == RESOLVED
           and earlier_report.resolved_at is known:
            later_reports = reports where
                submitted_at > earlier_report.resolved_at

            if a later related report exists
               and location evidence is compatible:
                mark group as RECURRENCE_CANDIDATE
                attach the supporting report IDs and timestamps
                stop or continue according to the documented grouping policy
```

This is illustrative logic, not production code. The team must define how reopened tickets, multiple resolutions, missing timestamps, status corrections, and overlapping issue groups are handled.

## 5. Suggested API contracts

Exact routes and framework are TBD. The following shapes are proposed contracts to align frontend and backend work.

### List recurring issues

```json
{
  "items": [
    {
      "issue_group_id": "issue-001",
      "category": "Flooding",
      "location_label": "Mabini St. near public market",
      "report_count": 5,
      "latest_reported_at": "2026-10-21T09:30:00Z",
      "status": "RECURRENCE_CANDIDATE",
      "evidence_report_ids": ["R-001", "R-002", "R-003", "R-004", "R-005"]
    }
  ],
  "total": 1
}
```

### Issue detail

```json
{
  "issue_group_id": "issue-001",
  "summary": "Related flooding reports were recorded in the same area.",
  "recurrence": {
    "is_candidate": true,
    "reason_code": "REPORT_AFTER_RESOLUTION",
    "prior_resolved_at": "2026-10-18T15:00:00Z",
    "later_reported_at": "2026-10-21T09:30:00Z"
  },
  "evidence_report_ids": ["R-001", "R-002", "R-003", "R-004", "R-005"],
  "limitations": []
}
```

These are illustrative schemas only. Dates, counts, and IDs above are example values and must not be represented as real LGU data.

## 6. Data contract proposal

| Field | Required for recurrence? | Notes |
|---|---|---|
| report_id | Yes | Stable source identifier |
| description | Strongly recommended | Preserve original text |
| submitted_at | Yes | Needed for ordering |
| status | Yes | Normalize to documented values |
| resolved_at | Yes for return-after-resolution proof | Missing value prevents a confident recurrence conclusion |
| location | Strongly recommended | Preserve raw and normalized values |
| category | Optional | May help grouping but should not be sole evidence |
| source_system | Recommended | Traceability |
| imported_at | Recommended | Audit and import history |

Keep raw source values alongside normalized values. Never overwrite original descriptions or timestamps during normalization.

## 7. Technology decisions

The following are intentionally TBD:

- Frontend framework and component library.
- Backend framework and API style.
- Database and hosting.
- File storage.
- Authentication provider.
- Embedding or language-model provider.
- Logging and monitoring.

Before selecting an AI provider, verify official current documentation for free-tier availability, quotas, model access, regional restrictions, data retention, and whether a free trial is being confused with an ongoing free tier. Record the decision in an ADR.

## 8. Architecture risks

- Poor or missing resolution timestamps can make recurrence unprovable.
- Inconsistent location text can create false groupings.
- Semantic grouping can merge unrelated issues.
- Small datasets may make AI enrichment unnecessary.
- External model calls can add latency, cost, and privacy exposure.
- A generated explanation can sound confident even when the evidence is weak.

Mitigations: deterministic recurrence rules, evidence IDs, confidence/uncertainty handling, human review, synthetic test cases, and explicit provider/data policies.
