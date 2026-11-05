# Data Privacy & Protection

UGAT handles citizen reports, which can contain personal information. This
document maps the general data privacy principles — **Transparency,
Legitimate Purpose, Proportionality** (Data Privacy Act of 2012, RA 10173) —
to what is actually implemented in this codebase, plus the security controls
protecting authentications, data, and keys.

See also `SECURITY.md` for the broader security proposal and residual risks.

## Transparency

Data subjects and system users can see how data is processed and who acted:

- **AI involvement is labelled.** Every classification, emergency assessment,
  and escalation carries a `via` field (`ai` | `keywords` | `human`), and AI
  output is presented as suggestions — never as decisions.
- **Humans decide.** Operators verify incidents, officials act on escalations,
  stations acknowledge and resolve responses. AI never dispatches, resolves,
  or rejects on its own.
- **Full audit trail.** Every sensitive action is appended to the audit log
  (`server/data/audit.json`): logins, verification verdicts, dispatch,
  acknowledgements, status changes, escalation routing, escalated-problem
  dispatches, and notes.
- **Visible purpose notice.** The Emergency Response Portal footer states what
  report data is used for and that actions are audit-logged.
- **Escalation/incident cross-references** (`ESC-xxxx` ↔ `INC-xxxx`) keep
  every action traceable back to its source record.

## Legitimate Purpose

Report data is used for one declared purpose set only:

1. Detect recurring community problems that returned after resolution.
2. Verify and dispatch emergency responses.
3. Track escalations to the responsible officials.

It is not used for profiling residents, advertising, or analytics beyond the
declared scope. Imported datasets are expected to be LGU-authorised and
minimised before import (see `SECURITY.md` §1).

## Proportionality — collect and show only what is needed

- **PII is masked by role.** A responding station receives the location,
  description, severity, photo, and workflow — but **not** the reporter's
  name or contact number (`from` is removed, `contact` shows "Held by
  operator desk"). Only the verifying operator sees contact details.
  Applied in list, detail, and all SSE payloads (`incident.dispatched`,
  `incident.update`).
- **Role-based visibility.** Stations see only their own queue; departments
  see only their own escalations; executives/operators see the full picture.
- **Sample reports are clipped** to 200 characters in escalations and 500 in
  notes; report text is truncated before entering AI prompts.
- **No third-party PII calls.** The only external service receiving report
  text is the configured LLM provider for assessment/labelling.
- **Deletion exists.** `DELETE /api/inbox` clears the live inbox and stored
  photo files for clean test cycles.

## Security — authentications, data, and keys

- **Credentials at rest are hashed.** Staff PINs are stored as SHA-256
  digests (`pinHash`), never plaintext. Legacy plaintext `pin` fields are
  still accepted for already-seeded databases.
- **Timing-safe comparison** for PIN verification.
- **Session tokens** are 192-bit CSPRNG (`crypto.randomBytes`), held
  server-side in memory with a 12-hour TTL. Logout invalidates immediately.
- **Failed-login throttling.** Five failed attempts on the same
  account+IP locks that pair for 5 minutes (`429 too_many_attempts`).
- **Role enforcement on the server**, not the UI: `requireRole` gates every
  verify/dispatch/escalation/status endpoint; station accounts can only act
  on their own incidents.
- **Keys stay server-side.** LLM keys and the Telegram token live in `.env`
  (git-ignored) and never reach the browser; the Vite apps only see the
  `/api` proxy. `server/data/` (users, incidents, audit, reports) is
  git-ignored.
- **Rate limiting** on all `/api` paths (60 req/min per client+path), plus 10 citizen reports per minute per address on `POST /api/ingest` and `POST /api/incidents`.
- **Telegram photos are fetched server-side** so the bot token is never
  exposed; photo URLs are one-time and signature-checked.

### Known pilot limitations (documented, acceptable for demo)

- One shared `DEMO_PIN` for all staff accounts; a real deployment issues
  individual credentials.
- Sessions are stored as SHA-256 token hashes in `server/data/sessions.json`,
  so they survive a restart. A real deployment moves them to a managed store.
- Session tokens are accepted only in the `Authorization` header. The SSE
  stream uses a single-use ticket that expires after 60 seconds.
- Local JSON-file storage; a real deployment uses a managed database with
  encryption at rest.
