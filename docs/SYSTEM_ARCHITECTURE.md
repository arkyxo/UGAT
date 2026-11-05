# System Architecture (as built)

This document describes the code that is running today. It is checked by tests: `server/routes.test.js` fails if a route, its guard or its layer changes, and `src/engine/detect.regression.test.js` fails if detection output changes.

## 1. Stack

| Part | Technology | Location |
|---|---|---|
| Public landing page | React 18 + Vite, static, no `/api` calls | `src/landing/`, served at `/` |
| LGU Dashboard | React 18 + Vite | `src/`, served at `/dashboard` |
| Emergency Response Portal | React 18 + Vite, separate build | `portal/` |
| API | Express | `server/` (port 8787) |
| Camera page (optional) | Express | `server/camera.js` (port 8788, only when Telegram is configured) |
| Storage | JSON files | `server/data/` via `server/db.js` and `server/store.js` |
| Live updates | Server-Sent Events | `server/events.js` |
| AI | Gemini, Ollama, Anthropic or OpenRouter, chosen by `PROVIDER` | `server/llm.js` |
| Tests | Vitest | `*.test.js` beside the code |

## 2. Three layers

UGAT is organised around one story: reports, then recurring problems, then government action.

| Layer | Question it answers | Server routes | Supporting modules | Dashboard menu |
|---|---|---|---|---|
| Citizen Intelligence | What are residents reporting? | `server/citizenRoutes.js` | `intake.js`, `telegram.js`, `camera.js`, `photo.js`, `store.js`, `geo.js` | Live Inbox, Import Data |
| Problem Intelligence | What problems keep happening? | `server/problemRoutes.js` | `src/engine/detect.js`, `src/engine/lexicon.js`, `aiSafety.js`, `prompts.js` | Recurring Issues |
| Government Action | What is the government doing about it? | `server/actionRoutes.js` | `emergency.js`, `escalation.js`, `stations.js`, `db.js` (audit) | Emergency Portal link; Escalate button on Recurring Issues |

Recurrence detection runs in the browser (`src/engine/detect.js`) on demo data, imported files and the live inbox. The server does not run detection; the Problem Intelligence routes provide citation-checked AI explanations, suggestions and answers about results the browser already computed.

Shared services stay in `server/index.js` and are used by all three layers:

- JSON body parsing, optional bearer-token sign-in (`optionalAuth`), CORS for local and `PORTAL_ORIGIN` origins, and the general rate limit of 60 requests per minute per address and path. These run once, before any layer router.
- Health: `GET /api/health`.
- Sign-in: `POST /api/login` (with login throttling), `POST /api/logout`, `GET /api/me`, `GET /api/permissions`.
- Live feed: `POST /api/stream-ticket` and `GET /api/stream`.

`server/http.js` holds two helpers shared by the layer routers: `wrap` (turns AI provider errors into consistent HTTP errors) and `limit` (per-route rate limit; the citizen intake limit is 10 per minute). Layer routers add no middleware of their own; each route uses the shared `requirePermission` from `server/permissions.js`.

```mermaid
flowchart LR
  T[Telegram bot / camera page] --> C
  P[Public emergency form] --> C
  subgraph index.js [server/index.js: shared]
    M[auth, CORS, rate limit]
    S[sign-in, health]
    F[live feed SSE]
  end
  M --> C[Citizen Intelligence<br/>citizenRoutes.js]
  M --> PI[Problem Intelligence<br/>problemRoutes.js]
  M --> G[Government Action<br/>actionRoutes.js]
  C --> I[(inbox.json)]
  C --> N[(incidents.json)]
  G --> N
  G --> E[(escalations.json)]
  G --> A[(audit.json)]
  C -- publish --> F
  G -- publish --> F
  D[Dashboard] --> C
  D --> PI
  D -- Escalate --> G
  O[Portal] --> G
  O --> C
```

## 3. Routes by layer

The guard is the permission checked by `requirePermission`. "citizen limit" is the public intake rate limit with no sign-in.

### Shared (`server/index.js`)

| Method | Path | Guard |
|---|---|---|
| GET | `/api/health` | public |
| POST | `/api/login` | public, throttled |
| POST | `/api/logout` | public |
| GET | `/api/me` | public |
| GET | `/api/permissions` | public |
| POST | `/api/stream-ticket` | signed in, then audience check |
| GET | `/api/stream` | one-time ticket |

### Citizen Intelligence (`server/citizenRoutes.js`)

| Method | Path | Guard |
|---|---|---|
| POST | `/api/ingest` | citizen limit |
| POST | `/api/incidents` | citizen limit |
| GET | `/api/inbox` | `inbox:view` |
| GET | `/api/photo/:id` | `inbox:view` |
| POST | `/api/inbox/:id/correct` | `reports:correct` |
| POST | `/api/inbox/:id/confirm` | `inbox:confirm` |
| POST | `/api/inbox/:id/resolve` | `inbox:resolve` |
| GET | `/api/admin/inbox` | `admin:inbox` |
| DELETE | `/api/admin/inbox` | `inbox:clear` |
| POST | `/api/label` | `ai:use` |

### Problem Intelligence (`server/problemRoutes.js`)

| Method | Path | Guard |
|---|---|---|
| POST | `/api/explain` | `ai:use` |
| POST | `/api/suggest` | `ai:use` |
| POST | `/api/ask` | `ai:use` |

### Government Action (`server/actionRoutes.js`)

| Method | Path | Guard |
|---|---|---|
| GET | `/api/incidents` | `incidents:view` |
| GET | `/api/incidents/:id` | `incidents:view` |
| GET | `/api/incidents/:id/photo` | `incidents:view` |
| GET | `/api/incidents/:id/contact` | `data:contact` |
| POST | `/api/incidents/:id/verify` | `incidents:verify` |
| POST | `/api/incidents/:id/reject` | `incidents:verify` |
| POST | `/api/incidents/:id/dispatch` | `incidents:dispatch` |
| POST | `/api/incidents/:id/handoffs` | `incidents:handoff` |
| POST | `/api/incidents/:id/reassign` | `incidents:handoff` |
| POST | `/api/incidents/:id/handoffs/:hid/:decision` | `incidents:handoff` |
| POST | `/api/incidents/:id/severity` | `escalations:severity` |
| POST | `/api/incidents/:id/action` | `incidents:respond` |
| POST | `/api/incidents/:id/notes` | `incidents:respond` |
| GET | `/api/stations` | `stations:view` |
| POST | `/api/stations/:id/active` | `stations:manage` |
| POST | `/api/escalations` | `issues:escalate` |
| GET | `/api/escalations` | `escalations:view` |
| GET | `/api/escalations/:id` | `escalations:view` |
| POST | `/api/escalations/:id/status` | `escalations:update` |
| POST | `/api/escalations/:id/severity` | `escalations:severity` |
| GET | `/api/audit` | `audit:view` |

Ownership checks inside the handlers and domain modules narrow these further: station accounts see and act only on incidents assigned to their station, and department accounts see and update only their department's escalations.

## 4. Roles and permissions

The matrix in `server/permissions.js` is the single source of truth. Sign-in returns the user's permission list, and both frontends show or hide controls from that list; the server enforces it on every route.

| Permission | Admin | Executive | Operator | Department | Station |
|---|---|---|---|---|---|
| `dashboard:view`, `inbox:view` | | yes | yes | | |
| `admin:inbox`, `events:all`, `inbox:clear` | yes | | | | |
| `inbox:confirm`, `inbox:resolve`, `reports:correct` | yes | | yes | | |
| `ai:use`, `issues:escalate` | | yes | yes | | |
| `escalations:view` | yes | yes | yes | yes | |
| `escalations:update` | yes | yes | | yes | |
| `escalations:severity` | yes | yes | yes | | |
| `incidents:view`, `incidents:respond`, `incidents:handoff`, `stations:view` | yes | yes | yes | | yes |
| `incidents:verify`, `incidents:dispatch` | yes | yes | yes | | |
| `stations:manage` | yes | | yes | | |
| `audit:view` | yes | yes | | | |
| `data:evidence` | yes | yes | yes | yes | yes |
| `data:identity`, `data:contact` | yes | | yes | | |
| `data:gps_exact` | yes | | yes | | yes |

- Admin is portal-only: the dashboard refuses admin sign-in, and admin uses the portal's Administration tab for inbox management, corrections, Clear all and the all-events feed.
- Without `data:identity` the reporter is hidden; without `data:contact` phone numbers are masked; without `data:gps_exact` coordinates are rounded.
- Sessions: salted scrypt PIN hashes, hashed session tokens in `server/data`, 12-hour absolute and 2-hour idle expiry, header-only bearer tokens, and 60-second one-time stream tickets.

## 5. Live feed

- Audiences: `operators`, `station:<id>`, `dept:<department>` and `all`. `canWatch` decides who may open each; `all` needs `events:all` and opening it is audited as `stream.all_opened`.
- Publishing happens once per action, in the domain module or route that changed the record (`emergency.js`, `escalation.js`, and the inbox and station routes). `publish` sends each event to its audience plus `all` as one set of connections, so a connection receives each event once.
- Events carry only ids and statuses, not report text or contact details.
- A new connection receives a `hello` frame with the current sequence number and no history. On reconnect the client sends `lastId`; the server replays only later events from that connection's own audience (the `all` audience replays everything). The buffer keeps the last 500 events.
- The portal uses the feed. The dashboard refreshes by polling every 5 seconds.

## 6. Recurrence detection

`src/engine/detect.js` is deterministic:

1. Each report gets a problem type and place, from AI labels when supplied, otherwise from keywords. Reports with no known place are kept apart as unplaced, never grouped together.
2. Reports are grouped by type and place. Place names are normalised and compared by exact, spelling-tolerant and partial matches. When both reports have GPS: within 50 m they match, and a match with different place names is recorded as a weaker match; from 50 m to 150 m they match only when the names also match; beyond 150 m they never match.
3. A group is flagged only when it has at least 3 reports and a report arrived after an earlier report in the group was marked resolved. Groups that never had a resolution are not flagged.
4. Each result lists its evidence, a confidence level and a status of `candidate`, `needs_review` or `watch`. "Marked resolved" and "came back after a fix" are shown separately.

## 7. AI safety

- AI is optional. Labelling, explanations, suggestions, Ask UGAT and severity proposals use the configured provider; without it UGAT falls back to keywords and fixed text.
- Citizen text goes inside a fenced REPORT_DATA block after security rules telling the model to ignore instructions in it. `aiSafety.js` flags injection attempts and cleans place names.
- Every AI answer is checked against the report ids sent to the model. Sentences citing unknown ids, giving unsupported causes, or (for Explain and Suggest) citing nothing are marked Unverified. AI text is labelled `ai_suggestion` in the UI.
- AI output never triggers an action. Severity is stored as `aiProposedSeverity`; routing uses the keyword rule (`routingSeverity`) until an operator, executive or admin approves, overrides or rejects it, with a reason for override and reject.
- Manual corrections of category and place keep the original values and record who, when, from, to and why, with an audit entry.

## 8. Audit

`server/db.js` writes audit entries for failed and blocked sign-ins (`login.failed`, `login.blocked`), report corrections, inbox confirm, unconfirm and resolve, Clear all (`inbox.cleared`), opening the all-events feed (`stream.all_opened`), incident creation, verification, dispatch, handoff requests and decisions, station actions and notes, contact reveals (`contact.viewed`), incident and escalation severity reviews, station on/off, escalation creation and every escalation status change. `GET /api/audit` is available to Admin and Executive.

## 9. Known limits

- JSON-file storage on one server process; not built for multiple server instances.
- The live-feed buffer is in memory and is lost when the server restarts.
- Detection runs in the browser, so results are per viewer and are not stored on the server.
- Injection detection is pattern-based and the citation check is sentence-based.
