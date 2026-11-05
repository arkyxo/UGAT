# Development Guide

> Sections on conventions, workflow and data rules remain the agreed
> practices. The stack is now chosen — as-built commands below.

## 1. Decisions already made

- **Frontend:** React 18 + Vite (`src/` analyst app, `portal/` station portal).
- **Backend:** Express on Node ≥18 (`server/`), JSON-file stores under
  `server/data/` (git-ignored).
- **AI provider:** OpenRouter (`PROVIDER=openrouter`); Gemini, Ollama and
  Anthropic also supported via `server/llm.js`.
- **Auth:** staff PIN login → bearer session (roles: admin, operator,
  station, dept, executive).
- **Import format:** .xlsx/.xls/.csv via the downloadable template.
- **Secrets:** `.env` (git-ignored); `.env.example` documents the keys.

Record further approved choices in `docs/decisions/`.

## 2. Suggested repository structure

Adapt this structure to the selected stack; do not create empty folders just to match the diagram.

```text
ugat/
├── README.md
├── docs/
│   ├── PROJECT_OVERVIEW.md
│   ├── MVP_DELIVERY_PLAN.md
│   ├── SYSTEM_ARCHITECTURE.md
│   ├── FEATURE_DOCUMENTATION.md
│   ├── UI_UX_PROPOSAL.md
│   ├── DEVELOPMENT_GUIDE.md
│   ├── SECURITY.md
│   ├── TESTING_AND_VERIFICATION.md
│   ├── GLOSSARY.md
│   └── decisions/
│       └── ADR_INDEX.md
├── frontend/              # if a separate frontend is selected
├── backend/               # if a separate backend is selected
├── data/
│   └── samples/            # synthetic data only
├── tests/
└── .env.example
```

## 3. Local setup

- [ ] Install Node.js ≥18.
- [ ] `npm install`
- [ ] `cp .env.example .env` and set `PROVIDER` + provider key (`OPENROUTER_API_KEY` is what the team uses; optionally `TELEGRAM_BOT_TOKEN`, `DEMO_PIN`).
- [ ] `npm run dev` — main app on :5173 + API on :8787.
- [ ] `npm run portal` — Emergency Response Portal on :5174 (needs the API).
- [ ] `npm test` — 71 vitest checks; `npm run build` for production bundles.

Never commit real API keys, passwords, tokens, or private datasets.

## 4. Coding conventions

- Prefer small, focused modules.
- Keep recurrence evaluation separate from AI-generated text.
- Use explicit types or schemas at API boundaries.
- Validate imported data before processing.
- Preserve source report IDs and raw values.
- Handle missing values explicitly.
- Keep user-facing error messages understandable.
- Avoid hidden magic thresholds; document and test thresholds.
- Use shared UI components and design tokens.
- Use icons from one icon library; do not use emojis.

## 5. Branch and pull-request workflow

Suggested branch naming:

- `feature/<task-id>-short-description`
- `fix/<task-id>-short-description`
- `docs/<task-id>-short-description`

Each pull request should include:
- Linked task ID.
- Summary of behavior changed.
- Screenshots for UI changes.
- Test commands actually executed and their results.
- Data or schema changes.
- Security/privacy impact.
- Known limitations.
- Documentation updates.

Do not claim checks passed unless they were run.

## 6. Environment variables

`.env.example` lists every variable with placeholders — never commit real values. The names in use:

```text
PROVIDER=              # openrouter (default) | gemini | ollama | anthropic
OPENROUTER_API_KEY=    # + OPENROUTER_MODEL (optional, defaults to openrouter/auto)
GEMINI_API_KEY= / GEMINI_MODEL=
ANTHROPIC_API_KEY=
OLLAMA_MODEL=
TELEGRAM_BOT_TOKEN=    # enables the bot + camera app on PUBLIC_PORT (8788)
DEMO_PIN=              # staff sign-in PIN (default "ugat-demo")
PORT=                  # API port (default 8787)
PORTAL_ORIGIN=         # extra allowed origins for the deployed portal
PUBLIC_URL=            # https tunnel origin for Telegram photos
VITE_API_BASE=         # portal build-time backend origin (deployed portal)
VITE_DEMO_PIN=         # portal auto-sign-in PIN
```

Do not commit `.env` files. Confirm the selected hosting platform's secret-management guidance before deployment.

## 7. Data and AI development rules

- Use synthetic data for local development and public demos.
- Keep raw report text separate from normalized fields.
- Make recurrence evaluation deterministic and unit-testable.
- Treat AI grouping as a candidate signal.
- Ground assistant answers in retrieved report records.
- Return “insufficient evidence” when required fields are missing.
- Log model/provider errors without logging sensitive report contents unnecessarily.
- Do not send personal data to an external model unless authorized and covered by an approved data policy.

## 8. Documentation maintenance

When a design or implementation changes:
1. Update the relevant feature or architecture document.
2. Add or update an ADR if the change affects an architectural decision.
3. Update verification status.
4. Record any compatibility or migration implications.
