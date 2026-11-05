# Testing and Verification Policy

> This policy predates implementation. The status register in §6 has been
> updated to the implemented system; the categories above remain the checklist
> to run against it.

## 1. Verification principles

- Separate implementation status from test execution status.
- Test recurrence rules independently from AI grouping and explanation.
- Include negative cases, not only successful examples.
- Verify every factual explanation against source report records.
- Keep synthetic data clearly labeled.
- Record command, environment, date, result, and relevant output for each executed check.

## 2. Required test categories

### Unit tests
- Status normalization.
- Timestamp parsing and ordering.
- Location normalization.
- Recurrence eligibility.
- Missing and conflicting evidence handling.
- Explanation evidence-reference construction.

### Integration tests
- Import to normalized report records.
- Normalized records to candidate groups.
- Candidate groups to recurrence results.
- Recurrence result to explanation.
- API response to dashboard and issue detail.
- Assistant query to evidence-grounded answer.

### UI tests
- Navigation.
- Search and filters.
- Issue detail navigation.
- Timeline rendering.
- Loading, empty, and error states.
- Responsive layout.
- Keyboard focus and accessible labels.

### Security tests
- Invalid file type and malformed file.
- Oversized upload.
- Unauthorized API access, if authentication is implemented.
- Untrusted report text rendered safely.
- Prompt-injection text inside imported reports.
- Secret exposure checks.

## 3. Minimum recurrence test matrix

| Scenario | Expected result |
|---|---|
| Related report appears after prior report was resolved | Recurrence candidate, if other evidence requirements pass |
| Many reports exist but none follows a resolution event | Not recurring |
| Similar reports exist but no resolved timestamp is available | Insufficient evidence |
| Later report predates the resolved timestamp | Not recurring under the return-after-resolution rule |
| Reports share category but describe different problems | Do not group solely by category |
| Reports describe same issue in different languages | Candidate grouping may succeed; verify with labeled examples |
| Location is ambiguous or conflicting | Human review / insufficient evidence |
| Duplicate import of the same source row | Do not count as a new recurrence event |
| Source status is unknown | Do not assume resolved |
| Explanation references a report ID not in the dataset | Test must fail |

## 4. Assistant evaluation set

Minimum questions:
- Which problems keep coming back?
- Which location has the most recurring reports?
- Why was this issue flagged?
- Why was this high-volume area not flagged?
- What evidence supports this issue?
- What is the root cause? (Expected: explain that the available records do not establish root cause unless they explicitly do.)

For each answer, verify:
- Counts match the dataset.
- Dates match source records.
- Report IDs exist.
- The answer distinguishes evidence from inference.
- Unsupported claims are omitted.

## 5. Development verification policy

A developer should provide:
1. What changed.
2. Which tests or checks were run.
3. Exact commands or manual steps.
4. Actual results.
5. Failures and unresolved issues.
6. Screenshots or logs when useful.

Do not mark a check as passed based only on code review or an anticipated result.

## 6. Status register

| Item | Status | Evidence |
|---|---|---|
| Product workflow documented | IMPLEMENTED | README, `docs/EMERGENCY_RESPONSE.md` |
| UI/UX structure | IMPLEMENTED | `src/screens/*`, `portal/src/*` |
| Frontend implementation | IMPLEMENTED | React 18 + Vite (main app + portal) |
| Backend implementation | IMPLEMENTED | `server/` Express API, SSE, JSON stores |
| Recurrence logic implementation | IMPLEMENTED | `src/engine/detect.js` (+ tests) |
| Unit tests | PASSING | `npm test` — 71 tests across 13 files (vitest) |
| Integration tests | MANUAL | API flows verified by hand (see `docs/EMERGENCY_RESPONSE.md` testing checklist) |
| Security checks | PASSING | Hashed PINs, login throttle, PII masking verified live; see `docs/DATA_PRIVACY.md` |
| Deployment | LOCAL DEV | `npm run dev` + `npm run portal`; production deployment not yet performed |

## 7. Known limitations to disclose

- Recurrence thresholds and location-matching policy require validation on real data.
- Multilingual grouping accuracy is measured only against the planted synthetic dataset.
- AI provider cost/privacy suitability for real citizen data is unverified (see `docs/DATA_PRIVACY.md` §5 of SECURITY).
- Production deployment, HTTPS, and durable storage are not yet in place.

## 8. Verification record template

Copy this for each milestone:

```text
Milestone:
Date:
Commit / branch:
Environment:
Check:
Command or manual steps:
Expected result:
Actual result:
Status: NOT EXECUTED / PASSED / FAILED / BLOCKED
Evidence link or log:
Known limitation:
Verified by:
```
