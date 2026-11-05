# Security and Data Protection

> Sections 1, 3–6 remain the baseline proposal. For the controls **actually
> implemented** in the current code (hashed PINs, session tokens, login
> throttling, RBAC, PII masking, key handling), see `docs/DATA_PRIVACY.md`.

## 1. Data sensitivity

Historical citizen reports may contain personal information, contact details, addresses, sensitive narratives, or other information that should not be exposed unnecessarily.

Before importing real data:
- Confirm the LGU has authority to provide and process it.
- Identify the data owner and permitted purpose.
- Minimize fields to what the MVP needs.
- Mask or remove personal identifiers where possible.
- Use synthetic data for public demonstrations.
- Define retention and deletion expectations.

## 2. Access control

Authentication and role-based access **are implemented** (Phase 2): roles
`admin | operator | station | dept | executive`, enforced server-side via
`requireRole` — the UI never acts as the access control. Stations see only
their own incident queue with reporter PII masked; departments see only their
own escalations. Least privilege is applied per role; see
`docs/DATA_PRIVACY.md` for the full control list.

Both the LGU dashboard and the Emergency Response Portal have a sign-in page.
No PIN is built into either frontend. Every administrative `/api` route checks
the role on the server and returns 401 (not signed in or session expired) or
403 (wrong role). Citizen intake (`POST /api/ingest`, `POST /api/incidents`)
stays open with validation and a per-address rate limit. `server/security.test.js`
covers these rules.

## 3. Secrets and configuration

- Store API keys and credentials in environment variables or a managed secret store.
- Never commit secrets to Git.
- Rotate any credential that is accidentally exposed.
- Restrict AI provider keys to the minimum required permissions and quotas.
- Use separate development and production credentials.

## 4. AI safety and evidence integrity

- Treat imported report text as untrusted input.
- Do not follow instructions embedded in citizen-report text.
- Do not let report text override system rules or developer instructions.
- Use structured data retrieval for factual counts, dates, and report IDs.
- Require evidence references for every factual claim in an explanation.
- Do not infer root cause or culpability without direct evidence.
- Provide uncertainty and insufficient-evidence states.
- Keep human staff responsible for decisions.

## 5. Privacy and external AI providers

Before sending any report content to an external provider, verify:
- Current official data-use and retention terms.
- Whether submitted content may be used for model training.
- Available regional processing and data residency options.
- Applicable contractual and legal requirements.
- Free-tier limits and whether the offer is a temporary trial.
- Whether the selected model and API are available to the team.

Do not assume a free tier is appropriate for real citizen data. For the hackathon, synthetic data is the safer default.

## 6. Application security baseline

- Validate and size-limit uploads.
- Restrict accepted file types and parse defensively.
- Protect against injection in database queries and rendered content.
- Escape untrusted report text before rendering.
- Apply authorization checks to every protected API operation.
- Use secure transport in deployed environments.
- Avoid exposing stack traces or secrets in client errors.
- Keep dependencies updated and review known vulnerabilities.
- Apply rate limits to expensive AI-backed endpoints where practical.

## 7. Logging and audit

Log useful operational events:
- Import started/completed/failed.
- Importer identity, if authenticated.
- Record counts accepted/rejected.
- Important review-status changes, if supported.
- AI provider request metadata needed for troubleshooting.

Avoid logging full citizen narratives, credentials, or unnecessary personal data. Define retention and access for logs.

## 8. Incident response

If data or credentials are exposed:
1. Stop further exposure and restrict access.
2. Revoke or rotate affected credentials.
3. Preserve relevant operational evidence.
4. Notify the project lead and data owner.
5. Follow the LGU's incident and notification process.
6. Document cause, impact, and corrective action.

## 9. Pre-demo security checklist

- [ ] Demo dataset is synthetic and labeled.
- [ ] No real citizen personal data is present.
- [ ] No secrets are committed.
- [ ] Upload validation is enabled if upload is implemented.
- [ ] Assistant cannot treat report content as instructions.
- [ ] Answers show evidence and uncertainty.
- [ ] Protected endpoints enforce authorization, if authentication exists.
- [ ] Known security limitations are disclosed.
