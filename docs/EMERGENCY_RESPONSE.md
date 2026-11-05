# Phase 2 — Emergency Response & Complaint Escalation

Phase 2 turns UGAT from a detection layer into a response loop: emergencies
reported through Telegram are verified by a human operator and dispatched to
the nearest fire station in real time, and flagged recurring problems can be
escalated to the responsible government officials with AI-recommended severity
and department — the same escalation also dispatches responders through the
Emergency Response Portal.

## Architecture

```
Resident ──Telegram──> @UGATHACKATHONBOT ──> server/telegram.js
                                               │
            POST /api/incidents <──────────────┤ (same intake path, shared backend)
                                               v
                                   server/emergency.js  ── AI assess (type/severity/summary)
                                               │           keywords fallback when no key
                                               v
                                 incident { pending_verification }
                                               │  SSE "incident.new" ──> Emergency Desk (operators)
                                               v
                            operator confirms  /  rejects
                                    │                 └> false_alarm (record kept)
                                    v
                  fire? -> nearestEligible(lat,lng) -> dispatched -> station
                                    │  SSE "incident.dispatched" ──> Fire Station Portal + alarm
                                    v
              station: acknowledged -> responding -> on_scene -> resolved
              (dispatchedAt / rolledAt / arrivedAt / resolvedAt + notes, all audited)

Flagged problem ──"Escalate to officials"──> server/escalation.js
        AI: summary + severity + department + suggested resolution
        low -> department · medium -> supervisor · high -> head
        critical -> head + executives     ── SSE "escalation.new" ──> Escalations screen
        └─> createVerifiedIncident (the analyst's escalate click IS the
            verification) ──> auto-dispatch nearest active station
            SSE "incident.dispatched" ──> station portal + siren
            escalation <-> incident cross-linked via ESC-/INC- refs
```

Two frontends share one Express backend and one set of JSON stores:

| App | Path | Purpose |
|---|---|---|
| Main UGAT | `/` | Analyst dashboard, Live Inbox, **Emergency Desk** (verify/dispatch), **Escalations** |
| Emergency Response Portal | own deployment (separate website) | Fire station login, live alerts + siren, incident map, response actions |

### Deploying the portal as a separate website

The portal is a fully separate website that only shares the backend API —
stations can run it on their own host while UGAT runs elsewhere:

```bash
# backend: allow the portal's origin (comma-separated)
PORTAL_ORIGIN=https://bfp.example.com npm run server

# portal: build a self-contained static bundle pointed at the backend
VITE_API_BASE=https://ugat-api.example.com npm run build:portal
# -> portal/dist/ is a complete static site; upload it anywhere
```

- `portal/vite.config.js` is the standalone config; `npm run portal` runs it
  alone in dev on :5174. It is deliberately not linked from the main app's
  navigation — stations open their own portal address.
- API calls, the SSE stream, and photo URLs all honour `VITE_API_BASE`.
  EventSource cannot send headers, so the portal first asks `POST /api/stream-ticket`
  (with the session token in the `Authorization` header) for a single-use, 60 second ticket,
  then opens `/api/stream?ticket=...`. Session tokens never go in a URL.
- The backend answers CORS preflights and attaches allow-origin headers for
  every origin in `PORTAL_ORIGIN` (localhost dev origins are built in).

## Data stores (server/data/*.json, gitignored, auto-created)

- `incidents.json` — emergency incidents: type, severity, status, address,
  lat/lng, complainant, contact, AI summary, station assignment, response
  timestamps (`dispatchedAt/acknowledgedAt/rolledAt/arrivedAt/resolvedAt`),
  notes, `photoFileId` (reserved; settable via API), `verifiedBy/verifiedAt`,
  `source` (telegram|api|escalation), `escRef` (link back to an escalation).
- `stations.json` — fire stations: name, lat/lng, contact, active flag.
- `users.json` — staff accounts: role `admin | operator | station | dept | executive`;
  PINs stored as SHA-256 `pinHash`, never plaintext.
- `escalations.json` — complaint escalations with status history (`updates[]`),
  `incidentRef`/`incidentId`/`incidentStation` linking the response incident.
- `audit.json` — append-only audit trail (logins, verification, dispatch,
  acknowledgements, status changes, escalations, notes).
- `inbox.json` — existing live-inbox reports (unchanged).

## Status model

Incident: `pending_verification → confirmed → dispatched → acknowledged →
responding → on_scene → resolved`, plus `verification_required` (report lacks
a usable location) and `false_alarm`. A report is never dispatched until an
operator confirms it; a "dispatched" incident shows as **NEW** on the station
board and sounds the alarm until acknowledged.

Escalation-created incidents are the one exception to operator verification:
`createVerifiedIncident` enters at `confirmed` (the analyst already decided)
and auto-dispatches to the nearest active station — falling back to
`confirmed` for manual dispatch when no station is eligible. Reporter PII is
masked for station accounts everywhere (`from` removed, `contact` →
"Held by operator desk"); the operator desk keeps the full record.

Escalation: `notified → acknowledged → in_progress → resolved`.

## API surface (Phase 2)

| Endpoint | Access | Purpose |
|---|---|---|
| `POST /api/login` | open | `{username, pin}` → `{token, user}`; 5 failures per account+IP → 429 for 5 min, 10 per account from any IP → 429 for 15 min |
| `POST /api/logout` | staff | ends the session |
| `POST /api/stream-ticket` | staff | `{audience}` → single-use 60 s ticket; `all` is admin-only |
| `GET /api/stream?ticket=` | ticket | SSE stream (`operators`, `station:N`, `dept:x`, `all`) |
| `POST /api/incidents` | open, rate-limited | resident emergency report (same path Telegram uses) |
| `POST /api/ingest` | open, rate-limited | resident civic report |
| `GET /api/inbox`, `GET /api/photo/:id` | operator/exec/admin | live inbox; executives do not see reporter contact details |
| `POST /api/inbox/:id/confirm`, `/resolve` | operator/admin | audit-logged |
| `DELETE /api/inbox` | admin | audit-logged |
| `POST /api/label`, `/explain`, `/ask`, `/suggest` | operator/exec/admin | AI calls |
| `GET /api/incidents` | staff | stations see only their own queue |
| `POST /api/incidents/:id/verify` | operator/exec/admin | confirm → fire auto-dispatches nearest station |
| `POST /api/incidents/:id/reject` | operator/exec/admin | mark `false_alarm` (record retained) |
| `POST /api/incidents/:id/dispatch` | operator/exec/admin | manual dispatch to a chosen station |
| `POST /api/incidents/:id/reassign` | staff | hand off to another station |
| `POST /api/incidents/:id/action` | staff | `acknowledged`/`responding`/`on_scene`/`resolved` |
| `POST /api/incidents/:id/notes` | staff | append response note |
| `GET /api/incidents/:id/photo` | staff | serves an attached photo (reserved; gallery photos go through the camera Mini App instead) |
| `GET /api/stations` | staff | station list |
| `POST /api/stations/:id/active` | operator/admin | toggle eligibility |
| `POST /api/escalations` | operator/exec/admin | `{c, a, reports[]}` → AI assess → notify officials + verified incident auto-dispatched to nearest station |
| `GET /api/escalations` | staff | dept users see only their department |
| `POST /api/escalations/:id/status` | dept/exec/admin | advance the escalation |
| `GET /api/audit` | exec/admin | audit trail |

## Real-time delivery

- Server-Sent Events (`server/events.js`): one bus, audiences per role.
- Every event has a numeric `id:`; the last 500 are buffered. `EventSource`
  auto-reconnects and sends `Last-Event-ID`; missed events replay. Clients
  also refetch `/api/incidents` on every reconnect — the REST API is the
  source of truth, SSE is the fast path.
- Heartbeat comments every 25 s keep proxies from idling the connection out.
- Duplicate handling: events carry unique ids; the UI upserts by incident id
  (it reloads the canonical list on each event rather than trusting deltas).

## Telegram emergency flow

1. Resident texts e.g. `may sunog sa tabi ng barangay hall`.
2. `emergencyTypeByKeywords` (fire/medical/accident/flood/crime, EN+TL) routes
   it to `createIncident` — the normal inbox entry is also kept.
3. AI assesses type/severity/address/summary (`assessEmergency`); keywords
   stand in when no model is configured. Status `pending_verification` and
   operators are alerted *immediately* — AI never gates a human response.
4. Bot replies with the incident ref (`INC-0007`) and asks for live location.
5. `msg.location` (GPS) attaches to the sender's open incident. Scene photos
   use the normal Take-photo camera flow on the inbox item — gallery photos
   are refused platform-wide.
   A `Location:` line may also contain raw `lat, lng` or a known place name;
   `server/geo.js` maps the canonical demo places to seeded coordinates.
6. Operator confirms → nearest *active* station by haversine distance is
   dispatched automatically. Missing/inactive → stays `confirmed` for manual
   dispatch or reassignment.

## Fire Station Portal

- Demo build signs in automatically as `bfp-1` (PIN `DEMO_PIN`, default
  `ugat-demo`); a header dropdown switches between stations and the operator
  view. With a custom `DEMO_PIN` it falls back to a login form. Station
  accounts still see only their own incidents — RBAC is enforced server-side.
- **Alarm policy**: a NEW (dispatched, unacknowledged) incident flashes a red
  banner and loops a WebAudio two-tone siren until acknowledged. Browsers
  block audio before the first click, so an "Enable emergency alarm" bar is
  shown until the duty officer activates it — the flashing banner is the
  visual backup either way.
- Detail view: all spec'd fields (missing values are marked, never invented),
  OSM/Leaflet map with incident + station markers, optional photo,
  timeline, notes, actions, and reassignment.

## Accounts (demo seeds)

`server/seed.js` creates these on first run (PIN `DEMO_PIN` env, default `ugat-demo`):

| Username | Role | Sees |
|---|---|---|
| `admin` | admin | everything |
| `operator` | operator | all incidents, verify/dispatch |
| `mayor` | executive | all incidents + escalations |
| `bfp-1..3` | station | own station's queue only, reporter PII masked |
| `infra-sup`, `infra-head`, `san-sup`, `san-head`, `peace-sup`, `peace-head`, `safety-head` | dept | own department's escalations |

## Testing checklist (verified in this implementation)

- `POST /api/incidents` fire report → `pending_verification`, SSE `incident.new`.
- `POST …/verify` → auto-dispatch to nearest station (`INC-0004` → BFP Central).
- `POST …/reject` → `false_alarm`, record retained, nothing dispatched.
- `POST …/action` acknowledged/responding/on_scene/resolved + `reassign` — all
  audited (`GET /api/audit`).
- `POST /api/escalations` on a flagged flood problem → severity `high` → routed
  to `infra-head`; dept sign-in sees and advances it.
- `POST /api/escalations` also creates a verified incident and dispatches it:
  `ESC-0002` → `INC-0006` → BFP Central Fire Station (cross-linked refs).
- Station view masks reporter PII; operator view retains it.
- Login throttle: 5 bad PINs → `429` for 5 minutes.
- 71 unit tests: `npm test`. Build: `npm run build` (both entry points).

## Known limitations (documented honestly)

- JSON file stores; single-process. Fine for the pilot — swap `server/db.js`
  for a real DB to scale.
- Sessions use 256-bit CSPRNG tokens, stored only as SHA-256 hashes, with a
  12 h maximum lifetime and a 2 h idle timeout. PINs are salted scrypt hashes
  (older SHA-256 hashes are upgraded on the next sign-in). Logins are
  throttled and every success, failure and lockout is audit-logged.
- Tokens are never accepted in a URL. The SSE stream uses single-use 60 s tickets.
- No delivery guarantee claim: SSE latency is typically sub-second locally but
  is not measured end-to-end; missed events are recovered by reconnect replay
  + REST refetch, not by a durable queue.
- No FCM/push — the portal tab must be open. A real deployment adds Web Push.
- Landmark→coords table covers only the demo town; real geocoding is a TODO.
- Flood reports are classified as emergencies by design (operator verifies);
  prank/spam keywords still create incidents that operators can reject.
- Demo data is clearly separated: `server/data/` regenerates from
  `server/seed.js`; delete the folder to reset the demo.
