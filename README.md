# Krikbuzz Live 🏏

A real-time, mobile-first cricket match centre built with Node.js, Express, WebSockets, SQLite and React, with an optional external live-score feed.

## Product

Krikbuzz Live brings a live cricket scorecard, ball-by-ball feed, fan predictions, leaderboard and moderated chat into one responsive match centre. The seeded India vs Australia match remains a demo simulation. The homepage also displays a separate SportScore external live-score feed when available. SportScore's free feed refreshes on a roughly 30–60 second cadence, requires visible attribution, and does not guarantee a complete ball-by-ball delivery stream; external scores are never injected into the sequenced demo delivery ledger.

## Features

### Core challenge features

- **M1 — Authentication and roles:** signup/login with scrypt password hashing and JWT Bearer tokens. Public signup always assigns the `fan` role. The simulator endpoint requires an authenticated admin.
- **M2 — Persistent score feed:** deliveries are stored with a unique, increasing sequence per match. Scorecards calculate legal-ball overs, runs, wickets, run rate, extras, batting and bowling figures from delivery records. The ball-history endpoint supports forward and backward cursor pagination; the match client bootstraps only the latest 120 deliveries and loads older history on demand. Legacy complete-history bootstrap and unbounded `since` responses remain available for compatibility.
- **M3 — WebSocket updates and replay:** `/ws?matchId=<id>&since=<seq>` sends snapshots, live events and ordered replay. The server registers a socket before replay and buffers live balls while historical deliveries are sent.
- **Always-live demo simulator:** the seeded `demo` match targets a 2,000 ms delivery interval (configurable from 500–3,000 ms). A completed match cycle rolls directly into a new cycle without an intentional cooldown. Actual delivery cadence can still be affected by host/database/network load.
- **M4 — Predictions:** fans choose `0-5`, `6-10` or `11+` for an innings/over before it starts. A database uniqueness constraint prevents duplicate predictions; exact, adjacent and missed buckets score 10, 3 and 0 points.
- **M5 — Fan chat:** persisted per-match chat, abuse/spam checks, and an atomic 5-message/10-second rate limit shared through Redis when configured. The in-memory limiter is for single-instance development only.
- **Authentication protection:** signup and login attempts are throttled per client IP (30 attempts per 15 minutes by default); counters are shared through Redis when configured and process-local in single-instance development mode.
- **Product experience:** responsive React interface, loading/error states, accessible controls, offline cached scorecard data and mobile navigation.

### Additional capabilities

- **Cricket discovery homepage:** searchable match cards, live/upcoming/results filters, locally persisted followed matches, responsive Home/Match Centre navigation, public upcoming-fixture cards, and a floating live-score shortcut.
- **Team and player directories:** discover teams and listed squad members from available match metadata, follow teams/players locally, filter to followed profiles, and open relevant match context. These directories do not fabricate career statistics or tournament records.
- **Tournament and fixture administration:** administrators can create competitions, publish team-versus-team fixtures with venue and scheduled time, and update tournament/fixture lifecycle status, and link each fixture to an existing match centre after team-pair validation, prevent a match centre from being counted in multiple fixtures, browse published tournament schedules on the public homepage, and view a points table derived only from completed linked results (2 points for a win, 1 for a tie/no result), with net run rate derived from delivery records, the all-out full-quota rule, and abandoned fixtures counted as played with one no-result point per team. Net run rate is calculated from legal balls and runs in completed linked match scorecards; all-out innings are charged the full scheduled overs quota. Linked fixtures open the associated live match; unlinked fixtures remain schedule-only records with no fabricated score.

- **Wicket alerts:** foreground browser notifications plus optional authenticated background Web Push using VAPID and encrypted `aes128gcm` payloads. Background push requires HTTPS and server-side VAPID keys.
- Offline PWA shell and cached match/ball data.
- **Match-day sound effects:** optional, locally generated boundary and wicket tones with an accessible on/off control; audio never blocks scoring or WebSocket updates.
- **Full-feed match analytics:** server-derived Manhattan, worm, partnership, run-rate progression, scoring distribution, boundary and extras aggregates. Analytics are not truncated to the last 120 client-side feed entries.
- **Downloadable match reports:** export the current match cycle as CSV with match summary and ordered delivery records; CSV cells are quoted and spreadsheet-formula-like values are neutralized.
- **Independent score audit:** admins can compare each innings' stored-delivery totals, extras and bowler figures against a separate scorer and the canonical scorecard. The audit reports field-level discrepancies and explicitly does not certify source-data accuracy or every cricket-law edge case.
- **Manual scoring console:** admins can record dot balls, run values, extras, dismissals and the striker/non-striker/bowler from the active team lineups. The server validates player membership, delivery inputs and format-aware maximum bowler quotas (one-fifth of scheduled innings overs, rounded up) before persisting the ball; striker rotation accounts for completed runs, wides, byes/leg-byes and over changes; completed match cycles require an explicit admin reset rather than silently restarting on the next scoring request; no-ball penalty runs are calculated by the scoring engine, and run-outs can be recorded on wides, no-balls, byes and leg-byes while preserving legal-ball accounting; wide deliveries also support stumpings and hit-wicket dismissals, while no-balls/byes/leg-byes remain restricted to run-outs in this scorer.
- **Audited score corrections:** admins can correct the latest delivery in the active cycle with a mandatory reason. Before/after delivery snapshots, actor and timestamp are retained in an immutable correction log; corrected scorecards, analytics, reports and independent score audits read the corrected delivery. Corrections are blocked after innings completion, after later deliveries, or when that over has settled fan predictions. Affected over snapshots are invalidated. The admin scoring console also exposes a correction-history panel with expandable before/after summaries, the recorded reason, administrator ID and timestamp. An admin-only analytics endpoint and panel summarize correction volume, distinct deliveries corrected, correction rate per 100 recorded deliveries, and overlapping change categories.
- **Player comparison:** compare batting and bowling figures side by side, with repeat appearances aggregated and strike rate/economy recalculated from the match scorecard. It is explicitly match-scoped, not a career-statistics feed.
- **Redis coordination:** cross-instance WebSocket fan-out, atomic chat/authentication rate limits, and a renewable simulator leader lease. Shared database persistence is still required for safe multi-instance deployment.
- Optional Redis Pub/Sub adapter for cross-process event fan-out (not a substitute for shared persistence).
- **Match intelligence:** transparent deterministic chase-probability heuristic and next-over what-if scenarios, explicitly labelled uncalibrated.
- **Fan polls:** persistent match polls with one vote per authenticated account and live WebSocket result updates.
- **Fan achievements:** leaderboard badges for active participation, exact predictions, consistency and first place.
- **Appearance:** dark-only interface with a consistent pitch-colour palette.
- **Settled fan prediction challenges:** fans can submit one prediction per challenge for match winner, player of the match and top run-scorer; admins settle each challenge, correct entries earn 10 points, and a match-level leaderboard ranks settled predictions. Challenge settlement and leaderboard are separate from the over-by-over prediction leaderboard.
- **Player career profiles:** `GET /api/players/:name/stats` aggregates recorded delivery history available in this application. It is not an external or comprehensive cricket statistics provider.
- **Fantasy XI builder:** authenticated fans can save one XI per match cycle, including captain and vice-captain, using players available in the match data. The server validates player membership, selection limits and captain assignments; this is not a paid contest or wagering platform.
- **Win-probability evaluation tooling:** the calibration evaluator reports Brier score, expected calibration error and reliability bins for supplied historical samples. It evaluates supplied predictions; it does not train or calibrate the live heuristic, which remains explicitly uncalibrated.
- **Shareable moments:** boundary and wicket highlights derived from recorded deliveries, with native share / clipboard support.
- **Over checkpoints:** immutable score snapshots are persisted at completed-over and innings boundaries for timeline hydration.
- **Operations dashboard:** admin-only process, WebSocket delivery, replay and error counters, push configuration status and ball-sequence/database integrity checks.

**Scaling note:** Redis now provides cross-instance WebSocket fan-out, atomic chat and authentication rate limits, and a renewable single-leader lease for the demo simulator. SQLite is still local to each application process, so this is not yet a safe multi-instance production deployment. Shared persistence (for example PostgreSQL), migration tooling, backup/restore procedures and a deployment-level smoke test are still required before horizontal scale-out. See [ARCHITECTURE.md](ARCHITECTURE.md) and the [30-feature evaluator matrix](FEATURE_MATRIX.md).

## Requirements

- Node.js **22.9 or newer** (the backend uses `node:sqlite` and the root scripts use `--env-file-if-exists`).
- npm.
- A modern browser.

## Local setup

```bash
# Install backend and frontend dependencies
npm run install:all

# Optional: create .env from the example and replace demo secrets
# Windows PowerShell:
Copy-Item .env.example .env

# Build the frontend
npm run build

# Start API, WebSocket server and built frontend
npm start
```

Open http://localhost:4000.

For frontend hot reload, use two terminals:

```bash
# Terminal 1 — API and WebSocket server
npm run dev

# Terminal 2 — Vite frontend
npm run dev:client
```

The Vite development server runs at http://localhost:5173 and proxies `/api` and `/ws` to port 4000.

## Demo accounts

These credentials are for local development only. Production deployments use the configured `ADMIN_EMAIL`/`ADMIN_PASSWORD` and `FAN_EMAIL`/`FAN_PASSWORD` values. The sign-in screen provides a rate-limited **Continue as Demo Fan** action that does not expose the fan password; public demo access is fan-only. Admin access always requires the private deployment credentials.

| Role | Email | Password |
| --- | --- | --- |
| Admin | `admin@krikbuzz.live` | `admin123` |
| Fan | `fan@krikbuzz.live` | `fan123` |

Copy `.env.example` to `.env` to override local demo credentials and configure optional integrations. For background wicket push, generate a VAPID pair with `node server/scripts/generate-vapid-keys.js` and set `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and a `VAPID_SUBJECT` (a mailto or HTTPS contact). Keep the private key secret. Push subscriptions are tied to the signed-in user and selected match. The app must be served over HTTPS for browser push. In production, the server validates the effective configuration: a unique 32+ character `JWT_SECRET`, valid admin/fan emails, distinct passwords of at least 12 characters, and exact non-wildcard HTTP(S) `CORS_ORIGIN` values. Do not commit `.env` or API keys.

## Gemini API integration

Krikbuzz uses Google's Gemini Developer API as its only remote AI provider for AI-generated ball commentary, innings summaries, cricket-question wording normalization, and an additional live-chat moderation check. The Gemini key is used only by the backend. Production startup requires GEMINI_API_KEY; deterministic, data-grounded logic remains a resilience fallback when a Gemini request fails or is rate-limited. Match facts and numeric answers remain grounded in stored scorecard data.

1. Create an API key in [Google AI Studio](https://aistudio.google.com/apikey).
2. For local development, add `GEMINI_API_KEY=your-key` to the private root `.env` file. Keep `GEMINI_MODEL=gemini-3.8-flash` unless you intentionally select another model available to your API project.
3. For Render, add `GEMINI_API_KEY` and `GEMINI_MODEL` under the service's **Environment** settings. Do not add the key to frontend/Vite variables, source code, or Git.
4. Redeploy/restart the backend. Check `GET /api/ai/status` for the selected provider and model; this endpoint reports configuration only, not a successful API call. Admin operations metrics record remote requests, failures, and fallback counts.

GEMINI_API_KEY is required in production. Local development can still run without a key for deterministic fallback testing, but AI-generated features will not make remote Gemini requests until the key is configured. No Groq, OpenRouter, or OpenAI provider is selected as a fallback. If Gemini is temporarily unavailable, the application uses clearly tracked deterministic fallback behavior so live scoring and chat are not taken offline. Never paste API keys into issue reports, chat messages, screenshots, or commit history.

## Live submission deployment

- **Public application:** https://krikbuzz-live-1-70q5.onrender.com
- **Public repository:** https://github.com/PRANEETHKUMAR30918/krikbuzz-live
- The sign-in page provides **Continue as Demo Fan** for evaluator access. This is fan-only; administrator credentials are private and must never be published.
- The service must remain available through **31 January 2027**. Confirm the Render service is not scheduled for deletion or suspension during the judging period.
- **Persistent data is conditional on Render storage:** the application uses SQLite at `DB_PATH`. For Render, attach a persistent disk mounted at `/app/data` and set `DB_PATH=/app/data/krikbuzz.db`. Without a persistent disk, the platform filesystem may be ephemeral and users, chat, predictions and match history can be lost on restart/redeploy. Keep this as a single application instance; PostgreSQL is not yet the runtime database.
- Required production environment includes `NODE_ENV=production`, `DB_PATH=/app/data/krikbuzz.db`, a strong unique `JWT_SECRET`, distinct strong `ADMIN_PASSWORD` and `FAN_PASSWORD`, exact `CORS_ORIGIN=https://krikbuzz-live-1-70q5.onrender.com`, and server-side `GEMINI_API_KEY`. Never publish secret values.

## AI usage log

- **Runtime AI provider:** Google Gemini Developer API (`GEMINI_MODEL`, default `gemini-3.8-flash`) is called by the server for AI commentary, innings summaries, match-question wording/answer assistance and an additional chat-moderation check. The API key stays in the backend environment.
- **Fallback and trust boundaries:** deterministic, scorecard-grounded logic remains available if Gemini is unavailable. The live score is persisted and broadcast without waiting for an LLM response; generated commentary can arrive later. `/api/ai/status` reports configuration, not proof of a successful provider call; use admin operations metrics to review remote request/failure/fallback counts.
- **Development assistance disclosure:** ChatGPT was used during development conversations for code review, debugging and documentation assistance. The project author remains responsible for reviewing, understanding and explaining the submitted code. Add any other AI coding tools actually used (for example Cursor, Copilot or Claude Code) before submission; do not list tools you did not use.

## Container deployment

The repository includes a multi-stage, non-root Docker image and a single-instance Compose deployment. The current SQLite persistence layer is intentionally run as **one application instance**; do not scale this Compose service horizontally.

1. Copy `.env.example` to `.env`.
2. Set `NODE_ENV=production`, a unique `JWT_SECRET` of at least 32 characters, valid admin/fan emails, distinct passwords of at least 12 characters, exact non-wildcard `CORS_ORIGIN` values, and `GEMINI_API_KEY`. Production startup requires Gemini; deterministic rule-based moderation and grounded local answers remain fallback protections if remote AI calls fail.
3. Keep provider credentials only in this private `.env` file. Do not commit it.
4. Build and start with `docker compose up --build -d`.
5. Verify `http://localhost:4000/api/health` and inspect startup logs with `docker compose logs -f app`.

The container runs as an unprivileged user and stores SQLite data in the persistent `app-data` volume. Back up that volume before upgrades. Redis-backed multi-instance deployment is deliberately not enabled by this Compose file: Redis Pub/Sub does not make SQLite safe for concurrent multi-host writers. See [ARCHITECTURE.md](ARCHITECTURE.md) before planning scale-out.
## Tests and build

```bash
npm run test:unit
npm run test:contract
npm test
npm run build
```

The contract suite includes auth/role checks, prediction scoring and locking, fan challenge voting and admin settlement/leaderboard scoring, chat moderation/rate limits, operations/integrity access control, match-question handling, Web Push route security, 50-client WebSocket fan-out and reconnect replay. Unit tests cover match-intelligence heuristics, what-if calculations, delivery-derived analytics, push-subscription validation, migration/export checks and PostgreSQL import safety. CI also runs the PostgreSQL DDL/import integration checks, frontend build, Chromium/Firefox/WebKit smoke tests, selected axe accessibility audits and production container build. A test being present is not proof it passed in a particular environment; use the GitHub Actions run for the current commit as the verification record.

## API contract

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET | `/api/health` | Health status |
| POST | `/api/auth/signup` | Signup with `{ email, password, name }` |
| POST | `/api/auth/login` | Login with `{ email, password }` |
| GET | `/api/tournaments` | List public tournaments |
| GET | `/api/tournaments/:id/fixtures` | Public tournament fixture schedule |
| GET | `/api/tournaments/:id/standings` | Public points table from completed linked match centres |
| POST | `/api/tournaments` | Admin-only tournament creation |
| PATCH | `/api/tournaments/:id/status` | Admin-only tournament lifecycle update |
| POST | `/api/tournaments/:id/fixtures` | Admin-only fixture scheduling |
| PATCH | `/api/fixtures/:id/status` | Admin-only fixture lifecycle update |
| PATCH | `/api/fixtures/:id/match` | Admin-only link/unlink to an existing match centre; team pair must match |
| GET | `/api/matches` | List matches |
| GET | `/api/matches/:id/balls?since=<seq>` | Read deliveries after a sequence |
| WS | `/ws?matchId=<id>&since=<seq>` | Snapshot, ordered replay and live events |
| POST | `/api/matches/:id/predictions` | Submit `{ innings, over, bucket }` |
| GET | `/api/matches/:id/leaderboard` | Prediction leaderboard and earned badges |
| GET | `/api/matches/:id/intelligence` | Heuristic chase probability and what-if scenarios |
| GET | `/api/matches/:id/poll` | Current-cycle fan poll and vote totals |
| GET | `/api/matches/:id/polls` | All current-cycle fan prediction challenges and the signed-in user's entry |
| POST | `/api/polls/:pollId/vote` | Submit `{ optionIndex }` for an active challenge (one entry per account) |
| POST | `/api/admin/polls/:pollId/settle` | Admin-only settlement with `{ correctOptionIndex }`; awards 10 points for a correct entry |
| GET | `/api/matches/:id/poll-leaderboard` | Leaderboard for settled fan prediction challenges |
| POST | `/api/matches/:id/poll/vote` | Vote with `{ optionIndex }` (one vote per account) |
| GET | `/api/matches/:id/moments` | Shareable boundaries and wicket moments |
| GET | `/api/matches/:id/analytics` | Full-cycle delivery-derived charts and scoring aggregates |
| GET | `/api/players/:name/stats` | Player career aggregates from deliveries recorded in this application |
| GET | `/api/push/public-key` | Public VAPID key and background-push availability |
| POST | `/api/push/subscribe` | Authenticated match-scoped browser push subscription |
| DELETE | `/api/push/subscribe` | Remove the authenticated browser push subscription |
| GET | `/api/matches/:id/snapshots` | Persisted over-boundary score snapshots |
| GET | `/api/admin/operations` | Admin-only runtime and WebSocket telemetry |
| GET | `/api/admin/matches/:id/integrity` | Admin-only database and ball-sequence integrity report |
| GET | `/api/admin/matches/:id/score-audit` | Admin-only independent scorecard consistency audit |
| GET | `/api/admin/matches/:id/corrections` | Admin-only immutable delivery correction history for the active cycle |
| GET | `/api/admin/matches/:id/correction-analytics` | Admin-only correction volume, distinct deliveries corrected, correction rate, and change categories for the active cycle |
| POST | `/api/admin/matches/:id/deliveries/:ballId/correct` | Admin-only correction of the latest delivery; requires `{ runs, isWicket, reason }` and accepts optional extras/dismissal details |
| POST | `/api/matches/:id/chat` | Send `{ text }` |
| POST | `/api/matches/:id/ask` | Ask a match-facts question with `{ question }`; returns an answer |
| POST | `/api/matches/:id/simulate` | Admin-only delivery entry, manual player selection, and match controls (pause/resume/new cycle) |

## Current implementation boundaries

- **External cricket data:** `GET /api/cricket/live` fetches and caches SportScore live scores server-side; the homepage displays these separately from the simulator. The free feed does not guarantee full delivery history or uptime. Keep the visible “Powered by SportScore” attribution on pages using this data.
- **Database runtime:** the live server uses synchronous SQLite. PostgreSQL schema migration, SQLite export and a checksum-verified SQLite-to-PostgreSQL import utility are available as migration groundwork only; the application does not yet use PostgreSQL at runtime. The importer requires an already migrated, empty PostgreSQL database and refuses a non-empty target. Review [PostgreSQL migration status](docs/POSTGRESQL_MIGRATION_STATUS.md) before attempting a migration.
- **Multi-instance deployment:** Redis handles event fan-out and selected distributed coordination, but shared PostgreSQL runtime persistence is not implemented. Run one application instance with SQLite.
- **Fantasy teams:** XI selection is a client-side builder, not a persisted server-side fantasy contest.
- **Probability:** the displayed chase estimate is a transparent heuristic. The calibration script evaluates supplied historical samples but does not fit or calibrate that heuristic.
- **Fan challenge scoring:** challenge leaderboard points apply only after an administrator settles a challenge. They are distinct from over-by-over prediction points.

## Verification log

- Automated checks are defined in `.github/workflows/ci.yml`: reproducible `npm ci` installs, separate unit and contract suites, frontend production build and production Docker build.
- `.github/workflows/codeql.yml` runs CodeQL JavaScript security analysis on pushes, pull requests and a weekly schedule. Dependabot checks server/client npm dependencies and GitHub Actions weekly.
- Local test/build results are intentionally not claimed here until run against the current commit.
- Deployed application: https://krikbuzz-live-1-70q5.onrender.com (deployment and long-term availability should be rechecked immediately before submission).

## Architecture and walkthrough

See [ARCHITECTURE.md](ARCHITECTURE.md) for the component diagram, database model, replay sequence and scaling trade-offs. The most important design decision is that the live score is derived from persisted ball records, while optional integrations never sit on the critical path for publishing a delivery.


### Optional win-probability calibration

The default chase estimate remains a transparent heuristic. A calibrated curve is only loaded when `WIN_PROBABILITY_CALIBRATION_FILE` points to an artifact produced from real completed-match observations. The Cricsheet dataset builder samples the current heuristic once per completed over in real second innings and labels it against the actual result. The training script requires at least 500 observations across 20 distinct match IDs, assigns whole matches to train/holdout partitions, and reports Brier score and expected calibration error on the untouched holdout:

```bash
node server/scripts/build-cricsheet-win-probability-dataset.js data/cricsheet/t20s data/win-probability-history.json
node server/scripts/calibrate-win-probability.js data/win-probability-history.json data/win-probability-calibration.json
```

Each input row contains `matchId`, `probability` (the pre-outcome heuristic probability from 0 to 1), and `outcome` (1 for a successful chase, 0 otherwise). The builder uses one snapshot per over to reduce within-match dependence. Do not use synthetic, simulated, or duplicate delivery-level rows as historical evidence. Cricsheet source data is ODC-By; preserve attribution. The generated artifact is not automatically enabled; set `WIN_PROBABILITY_CALIBRATION_FILE` only after verifying the dataset provenance and holdout improvement. No real historical dataset is bundled with this repository, so the live default remains explicitly uncalibrated.

## Render production hardening and verification

### Persistent SQLite volume (single application instance)

The application currently uses SQLite at runtime; PostgreSQL is migration groundwork, not an active runtime adapter. In Render, attach a persistent disk to the web service with mount path `/app/data` (1 GB is sufficient for this demo), then set:

```env
DB_PATH=/app/data/krikbuzz.db
PERSISTENT_DATA_DIR=/app/data
REQUIRE_PERSISTENT_DB=true
```

The application now refuses to start when the required persistent directory is missing from configuration or `DB_PATH` is outside it. This validates the configured path, **not the existence/health of a Render disk**; verify the disk attachment in the Render dashboard and retain backups. Keep exactly one web-service instance while SQLite is the runtime database. Do not scale the service horizontally: Redis does not make separate SQLite files a shared database.

### Redis-backed fan-out

Create a Render Redis/Key Value instance and set its internal connection URL as `REDIS_URL` on the web service. Also set:

```env
REDIS_REQUIRED=true
```

With this flag, startup refuses to use process-local memory when `REDIS_URL` is missing. The startup log must say `Pub/Sub Mode: redis`. Redis supports cross-process WebSocket fan-out, shared rate limits and simulator leader election; it does not replace the SQLite persistence layer. Keep one application instance until a shared PostgreSQL runtime is implemented.

### Live WebSocket fan-out measurement

After deployment, run from a machine with network access to the public Render URL:

```bash
npm ci --prefix server
node server/scripts/benchmark-live-ws.js https://krikbuzz-live-1-70q5.onrender.com 50 10
```

The script opens 50 simultaneous WebSocket clients and measures earliest-to-latest receipt spread plus server-ball-timestamp-to-client receipt latency for 10 live balls. It fails if any target ball misses a client or either maximum latency reaches 1,000 ms. The timestamp metric assumes the Render host and benchmark machine clocks are synchronized. This is a useful production smoke benchmark, **not a full sustained load test**; run it from a stable external host. Save the JSON output with the submission evidence; do not claim the threshold passed until a real run reports `"pass": true`.

### AI commentary behavior for the walkthrough

A deterministic, ball-grounded line is attached to each persisted ball and broadcast immediately; the live feed never waits for Gemini. Gemini commentary is requested asynchronously and can replace the fallback through a later `commentary_update` event only when its response passes the current-ball grounding checks. If Gemini times out or returns an unsupported claim, the deterministic line remains. This design prioritizes score delivery correctness over model latency. Verify remote AI success through the admin AI metrics; a configured API key alone is not proof of a successful provider call.

### Secret scanning and repository age

A GitHub Actions workflow now runs Gitleaks against the complete Git history (`fetch-depth: 0`) on pushes, pull requests and manual dispatch. Review the workflow result before submission. A clean scan reduces risk but does not prove that a previously exposed key has been revoked; rotate any credential ever committed, even if the offending commit was later amended or deleted.

Confirm the repository creation timestamp in GitHub repository metadata and compare it with the challenge's 21 Dec 2026, 00:00 IST eligibility cutoff. The creation date cannot be changed by adding a new commit.

### PostgreSQL status

PostgreSQL migrations and SQLite import tooling are tested in CI, but the live application database adapter is still SQLite. Do not set `DATABASE_URL` or claim PostgreSQL runtime support. A real PostgreSQL adapter is a separate engineering migration and should not be rushed into the submission build without transactional, migration, and end-to-end testing.
