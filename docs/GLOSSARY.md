# Glossary

Use these terms consistently in code, UI labels, documentation, and demos.

| Term | Definition |
|---|---|
| Citizen report | A record submitted through an existing reporting channel |
| Historical report export | A file or dataset exported from an existing reporting system |
| Source record | The original report data as received from the source system |
| Normalized report | A report with standardized fields while retaining traceability to source values |
| Issue group | A candidate collection of reports that may describe the same public-service problem |
| Semantic similarity | A measure or model signal indicating that descriptions may have similar meaning |
| Duplicate | A repeated copy or same underlying submission; not automatically a recurrence |
| Resolution event | A source-system status event indicating that a report was marked resolved |
| Resolved timestamp | The time at which the source system recorded the resolution event |
| Recurrence | A related report appearing after an earlier related report was marked resolved |
| Recurrence candidate | A pattern that satisfies the configured evidence rules and should be reviewed |
| Insufficient evidence | The available records do not support a reliable classification |
| Evidence reference | A report ID or source field supporting a displayed statement |
| Human review | Assessment by an authorized LGU staff member |
| Root cause | The underlying reason a problem occurred; UGAT must not invent this |
| Synthetic data | Artificial records created for testing or demonstration |
| Intelligence layer | Software that analyzes data from existing systems without replacing those systems |
| LGU | Local Government Unit |
| MVP | Minimum Viable Product; the smallest useful version that demonstrates the core workflow |
| ADR | Architecture Decision Record; a short record of an important technical decision |
| Incident | An emergency record (`INC-xxxx`) in the verification → dispatch → response workflow |
| Escalation | A flagged problem routed to officials (`ESC-xxxx`); also dispatches a linked incident |
| Station | A responding unit (e.g. fire station) that sees dispatched incidents in the Emergency Response Portal |
| Operator | Staff role that verifies incoming emergency reports and dispatches stations |
| Verified incident | An incident that skips the verification queue because a human already decided (e.g. escalation dispatch) |
| PII masking | Hiding reporter identity/contact from roles that do not need it (station accounts) |

## Preferred wording

- Say **“recurrence candidate”** when a pattern is flagged for review.
- Say **“marked resolved”** when describing a source-system status; do not imply that the real-world problem was definitely fixed.
- Say **“related reports”** rather than “same complaint” unless the relationship has been confirmed.
- Say **“evidence suggests”** rather than “AI proves.”
- Say **“not enough evidence”** rather than guessing.
