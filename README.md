# UGAT: Uncovering Government Action Trends

> **A closed ticket doesn't always mean a solved problem.**

UGAT is an AI intelligence layer for existing government reporting systems. It reads historical citizen-service reports and flags community problems that keep **coming back after being marked resolved**, so local government teams can investigate persistent problems instead of closing the same ticket again and again. *Ugat* means "root" in Filipino: UGAT points staff to where to dig. It does **not** claim to find the root cause itself.

Built for **AI in 30 Hours** by **Team 5 Letters Dev**.

## The problem

Government systems measure whether each *case* is closed. Almost nothing measures whether the *problem* stayed closed. A street can flood in January, March, June and September, with every ticket marked resolved and every metric green, while the flooding never stops.

| Duplicate detection | UGAT |
|---|---|
| Are these reports about the same **current** incident? | Has this problem **returned** after earlier incidents were already resolved? |

## What the prototype does

- **Problem Return Detection.** Flags a problem only if a new report arrives *after* an earlier one in the same group was resolved.
- **Cross-report matching.** "Baha na naman harap ng palengke," "flooding near the market" and "tubig umaakyat sa kalsada" are matched as one problem and one place.
- **Evidence timelines.** Every flag shows when each report was filed, resolved and returned, with the original resident text.
- **Why not flagged.** Shows why busy areas (Poblacion, 40 reports) and fixed problems (Purok 3 drain) are *not* flagged, to prove UGAT is not just a counter.
- **Suggested next steps.** Every flag shows a candidate course of action for review — a suggestion only. Authorized staff decide what to do.
- **Ask UGAT.** Natural-language questions answered only from the report data, with the source reports cited. Available as a floating assistant (bottom-right) on every screen, plus a full-page view — the conversation carries across both.
- **Accuracy panel.** Precision and recall against planted ground truth, for keyword matching and Claude matching side by side.
- **Telegram intake.** Residents can message a UGAT Telegram bot; each report is read, tagged low/medium/high priority, and added to a live inbox that feeds the same detection pipeline.
- **Camera-only photo evidence.** After a report, the bot offers a "Take photo" button that opens the live camera inside Telegram. Gallery photos and files are refused. Each photo is checked (Telegram signature, one-time link, GPS vs. typed place, duplicates, AI hint) so staff can judge it.
- **Emergency response (Phase 2).** Emergency keywords in a Telegram report create an incident that hits the **Emergency Desk** instantly — an operator verifies it (AI never decides), and fire incidents auto-dispatch to the nearest active station by haversine distance. The **Emergency Response Portal** is a separate website stations deploy on their own — a live alert board with a siren, map, and response-status workflow. Residents can share GPS location in the same chat.
- **Complaint escalation (Phase 2).** Any flagged problem can be escalated to officials: AI recommends severity, department and a resolution; the system notifies the right people (department → supervisor → head → head + executives for critical) **and** dispatches a verified incident to the nearest active station so responders take physical action — `ESC`/`INC` refs are cross-linked. Officials act on the **Escalations** screen; every step is audited. See `docs/EMERGENCY_RESPONSE.md`.
- **Map.** The Overview shows report locations on an OpenStreetMap map (Leaflet, no API key): large markers are recurring problems, small dots are other places with reports.
- **Data import.** Upload Excel (.xlsx/.xls) or CSV files — including the downloadable UGAT report template — with local validation showing accepted and rejected rows before anything is loaded.
- **Light & dark themes.** Toggle in the sidebar (or the top bar on smaller screens); follows your system preference until you choose one.

## How AI is used

Residents write in English, Filipino and Taglish and describe places vaguely, so exact-match queries miss related reports. A language model (called through the server in `server/` — OpenRouter for the assistant; Ollama, Gemini or Claude also supported) does four jobs:

1. **Labelling:** assigns each report a problem type and a canonical place name.
2. **Explaining:** writes a short "why it was flagged" note using only that problem's reports.
3. **Proposing:** drafts candidate next steps for a flagged problem, grounded in the same reports.
4. **Answering:** responds to analyst questions using only the dataset, citing report IDs.

The decision rule (enough reports, and one arrived after a resolution) is plain, testable code in `src/engine/detect.js`. AI interprets the messy text; it does not make government decisions or guess root causes.

## Run it

Requires **Node 18+**.

```bash
npm install
cp .env.example .env      # on Windows: copy .env.example .env
# add your key to .env (Gemini free tier or Anthropic; see below)
npm run dev
```

Open the address Vite prints (usually http://localhost:5173). The API server runs on port 8787 and keeps your key off the browser.

**Choose a model provider** in `.env`:

| Provider | Setting | Key from |
|---|---|---|
| OpenRouter (used for the assistant) | `PROVIDER=openrouter`, `OPENROUTER_API_KEY`, `OPENROUTER_MODEL` (defaults to `openrouter/auto`) | OpenRouter dashboard |
| Gemini (free tier available) | `PROVIDER=gemini`, `GEMINI_API_KEY`, `GEMINI_MODEL` | Google AI Studio |
| Ollama (free, local, private) | `PROVIDER=ollama`, `OLLAMA_MODEL` | Install Ollama, then `ollama pull <model>` |
| Claude | `PROVIDER=anthropic`, `ANTHROPIC_API_KEY` | Claude Console (prepaid credits) |

Without an API key the app still works using keyword matching; the AI buttons will show a message asking for the key. Check your setup at http://localhost:8787/api/health.

```bash
npm test         # detection rules + accuracy on the demo dataset
npm run build    # production build in dist/
```

## Telegram intake

Residents can report through Telegram instead of a form. The bot long-polls the Bot API, so it runs on your laptop with no public URL or webhook.

1. In Telegram, open `@BotFather`, send `/newbot`, and copy the token it gives you.
2. Add it to `.env`: `TELEGRAM_BOT_TOKEN=123456:ABC...`
3. Restart the server (`npm run dev` or `npm run server`). It logs `Telegram bot @your_bot is listening`.
4. Message your bot a report in plain words, e.g. `sunog sa mabini st` or `may gulo sa mabini, may sunog`. The bot reads the place out of the message, replies with the assigned priority and the report appears in the app's **Live Inbox** screen. Optional `Name:` and `Location:` lines set those fields explicitly:

   ```
   Name: (optional)
   Location: Mabini St.
   Baha ulit, hanggang tuhod
   ```

Each message is classified the same way as imported reports (problem type + canonical place) plus a triage **priority**: `high` for danger to people or serious property risk, `medium` for real service problems, `low` for minor issues or non-reports. Without an AI key the same rubric is applied by keyword matching, so the intake works either way.

**Emergencies** (fire, medical, accident, flood, crime) take a second path: the bot creates an incident, replies with a reference (`INC-0007`), and asks for a live location share — operators are alerted immediately and dispatch after verification. Scene photos go through the same Take-photo camera flow as normal reports. Full workflow in `docs/EMERGENCY_RESPONSE.md`.

From the Live Inbox you can mark reports resolved (to test return detection) and load the live reports into the analysis like an imported file. To simulate a report without a phone:

```bash
curl -X POST http://localhost:8787/api/ingest -H "content-type: application/json" -d '{"text":"Baha ulit sa Mabini, hindi makadaan","location":"Mabini St.","from":"Juan"}'
```

## Camera photos (Telegram)

After a report, the bot replies with **Take photo** and **Skip** buttons. Take photo opens a small page inside Telegram (a Telegram Mini App) that shows the live camera and a shutter button. There is no file picker, so pictures cannot come from the gallery. Photos or files sent straight to the chat are refused.

Each photo gets these checks, shown as badges in the Live Inbox:

| Check | What it does |
|---|---|
| Live camera | The photo was captured from the camera stream on the Mini App page, not uploaded. |
| One-time link | Each report gets its own link, valid for 5 minutes and for one photo. The page must be opened from Telegram (its signature is verified with your bot token) by the same person who sent the report. The server records the time. |
| GPS | The page asks for the phone's location. The server looks up the typed place on OpenStreetMap within about 5 km of the photo and shows the distance (green within 500 m). |
| Duplicate | A visual fingerprint (dHash) flags a photo that matches an earlier one, even if resized. |
| AI hint | With an AI key, the model says whether the photo shows the reported problem, whether it looks like a picture of a screen, and whether it looks AI-generated or edited. It is a hint for staff, never an automatic rejection. |

The Live Inbox's **Real?** column combines these with the AI's read of the report text (spam, jokes and tests are flagged) into one verdict: **Likely real**, **Needs review** or **Likely fake**, with the reasons listed under it.

Speed: the bot replies instantly using keyword matching (with the Take photo button), then the AI classifies the report in the background and edits that same reply with its priority. The photo is uploaded at 1280 px and the AI check gets a 768 px copy, so both stay fast on mobile data.

### Setup (Windows, PowerShell)

The Mini App must be served over https, so the laptop that runs the server also runs a free Cloudflare quick tunnel (no account needed). Only this laptop needs it; people sending reports just use Telegram.

1. Install cloudflared once, then close and reopen the terminal:

   ```powershell
   winget install --id Cloudflare.cloudflared
   ```

2. Start UGAT as usual in one terminal:

   ```powershell
   npm run dev
   ```

3. In a second terminal, start the tunnel to the camera port (8788, not 5173):

   ```powershell
   cloudflared tunnel --url http://localhost:8788
   ```

   It prints a link like `https://some-random-words.trycloudflare.com`. Keep this terminal open.

4. Put that link in `.env`, then stop the server (Ctrl+C) and run `npm run dev` again:

   ```
   PUBLIC_URL=https://some-random-words.trycloudflare.com
   ```

   The server logs `Camera page on http://localhost:8788/camera, public at https://...`.

5. On your phone, send the bot a report. Tap **Take photo**, allow camera (and location) access, take the picture and tap **Send photo**. It shows up in the Live Inbox with its badges.

The quick-tunnel link changes each time cloudflared restarts; repeat steps 3 and 4 when that happens. Only port 8788 (the camera page and its upload route) goes through the tunnel; the dashboard and its API stay on your laptop. Photos are saved in `server/data/photos/` (gitignored) and deleted by **Clear all**.

## Project structure

```
server/            Express API that calls the model (keeps the key private)
  index.js         Shared entry point: CORS, rate limit, sign-in, health, live feed (SSE); mounts the three layers
  http.js          Shared route helpers: AI error handling and per-route rate limits
  citizenRoutes.js Citizen Intelligence: intake, live inbox, photos, corrections, AI labelling
  problemRoutes.js Problem Intelligence: Explain, Suggest, Ask UGAT (citation-checked)
  actionRoutes.js  Government Action: incidents, dispatch, handoffs, stations, escalations, audit
  permissions.js   Five-role permission matrix and data-visibility rules
  aiSafety.js      Prompt-injection checks and report-citation validation
  llm.js           Model provider switch (Ollama, Gemini, Claude or OpenRouter)
  prompts.js       The prompts (labelling, intake, emergency, escalation, ask)
  intake.js        Message intake: classify text -> type, place, priority
  telegram.js      Telegram bot (long polling; text + GPS location)
  camera.js        Public app on PUBLIC_PORT: camera page + photo upload (the only part behind the tunnel)
  photo.js         Photo checks: one-time links, Telegram signature, dHash duplicates, GPS lookup, AI hint
  public/camera.html  The camera-only Telegram Mini App page
  store.js         JSON file store for live reports (server/data/inbox.json)
  db.js            JSON collections (incidents, stations, users, escalations, audit)
  auth.js          Staff sessions + role checks (hashed PINs, login throttle)
  events.js        SSE hub with replay buffer
  emergency.js     Incident lifecycle: verify -> dispatch -> respond -> resolve; verified incidents from escalations
  stations.js      Station registry + nearest-eligible matching (haversine)
  escalation.js    Flagged problem -> AI severity/department -> notify officials + dispatch responders
  geo.js           Place name / raw coords -> {lat,lng}; OSM links
  seed.js          Demo stations, staff accounts, landmark coordinates
portal/            Separate app: UGAT Emergency Response Portal (fire stations)
  index.html       Standalone site (own Vite config, deploys separately)
  src/             React app: live alert board + siren, incident detail, map, escalations
src/
  data/reports.js  Synthetic dataset with planted problems and decoys
  engine/          Detection rule, scoring, keyword fallback (+ tests)
  api/client.js    Browser client for the server
  screens/         Dashboard, Recurring Issues, Live Inbox, Assistant, Import Data
  components/      React UI (timeline, evidence, not-flagged, accuracy, Ask UGAT, floating assistant)
  hooks/           Shared hooks (useLoadStage: staged loading — skeleton, then progress)
```

## Privacy & security

UGAT follows the core privacy principles — **transparency** (AI output is labelled, humans decide, every action audit-logged), **legitimate purpose** (report data is used only for detection, dispatch and escalation tracking), **proportionality** (reporter PII is masked from station accounts; roles see only their own queue) — and secures credentials, data and keys (hashed PINs, CSPRNG session tokens, login throttling, server-side key storage). See `docs/DATA_PRIVACY.md` and `docs/SECURITY.md`.

## Honest limitations

- **The data is synthetic.** About 87 reports with 4 planted recurring problems and decoys, so accuracy can be measured against known truth. Results show the method works on known patterns, not real-world accuracy.
- **Model labelling is not embeddings.** It reads the text with a language model. Dedicated multilingual embeddings are a planned upgrade for matching at scale.
- **Flags are leads, not conclusions — and suggestions are advisory.** UGAT recommends field investigation and offers candidate next steps; people decide what to do.
- **Privacy:** the detection layer needs only report text, place, date and status. Live emergency reports also carry a reporter handle/contact, which is masked from station accounts — see `docs/DATA_PRIVACY.md`.

## Roadmap

1. Pilot with one LGU's historical report export.
2. Multilingual embeddings for large-scale matching.
3. Exportable evidence summaries beyond the current per-issue export.
4. Success measures: repeat-incident rate and time to flag.

## Scope

UGAT is an intelligence layer on top of existing reporting data. It is **not** another complaint app, a chatbot for citizens, a replacement for 8888 or eGovPH, a disaster-reporting platform, or an automated decision-maker. Suggested next steps are advisory — dispatch, enforcement and the final call stay with authorized staff.
