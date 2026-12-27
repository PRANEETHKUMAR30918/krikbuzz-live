# Architecture — Krikbuzz Live

## System overview

```mermaid
flowchart LR
  Browser[React + Vite PWA] <-->|HTTP JSON| API[Express API]
  Browser <-->|WebSocket /ws| WS[WebSocket hub]
  API --> DB[(SQLite database)]
  WS --> DB
  API --> AI[AI service]
  Simulator[Demo / admin simulator] --> DB
  Simulator --> WS
  WS <--> Bus[Pub/Sub adapter]
  Bus -. optional Redis .-> Other[Other API process]
```

The browser uses the same-origin API and WebSocket endpoints in production. Vite proxies `/api` and `/ws` to the local API during development. The server serves the built client from `client/dist` when that directory exists.

## Main components

- `server/src/index.js`: composition root; creates config, database, pub/sub, AI service, WebSocket hub, simulator and Express app.
- `server/src/app.js`: HTTP routes, authentication/role checks, prediction submission, chat moderation/rate limits and Ask the Match.
- `server/src/db.js`: SQLite schema, seed data and persistence operations.
- `server/src/cricket.js`: scorecard and match-state calculations from recorded deliveries.
- `server/src/simulator.js`: demo and admin-triggered delivery generation, score settlement and AI commentary orchestration. The seeded `demo` loop targets a 2,000 ms interval by default (configurable from 500–3,000 ms); completed cycles roll directly into a fresh cycle without a deliberate cooldown. Host load and slow I/O can still delay individual deliveries.
- `server/src/wsHub.js`: WebSocket room membership, snapshot, replay, live event fan-out, heartbeat and delivery telemetry.
- `server/src/pubsub.js`: in-process EventEmitter by default, Redis Pub/Sub when `REDIS_URL` is configured; production startup fails closed if an explicitly configured Redis service is unavailable.
- `server/src/ai.js`: provider adapters, deterministic fallback answers, commentary, innings summary and numeric grounding checks.
- `server/src/auth.js`: scrypt password hashing, JWT signing/verification and role resolution.
- `server/src/predictions.js`: prediction bucket validation, lock rules and settlement scoring.
- `server/src/moderation.js`: deterministic chat filter plus optional remote AI moderation.
- `server/src/ratelimit.js`: per-process sliding-window rate limits for chat and authentication.
- `server/src/intelligence.js`: deterministic chase-probability heuristic and bounded next-over what-if scenarios; outputs are explicitly uncalibrated.

## Data model

- `users`: unique email, scrypt password hash, name and server-controlled role.
- `matches`: teams, format, status, cycle and last assigned delivery sequence.
- `balls`: ordered delivery records with unique `(match_id, seq)`; cycle identifies the current innings/match run. The latest delivery may be corrected through the admin workflow, which appends an immutable before/after audit record in `ball_corrections`.
- `predictions`: one row per `(match_id, cycle, user_id, innings, over)`; points are set when an over settles.
- `chat_messages`: persistent match chat entries.
- `innings_summaries`: generated summary and three highlights per completed innings.
- `fan_polls` / `fan_poll_votes`: current-cycle match poll, option totals and one-vote-per-user constraint.
- `match_snapshots`: scorecard checkpoints at completed-over and innings boundaries, keyed by match/cycle/sequence. A correction invalidates checkpoints at and after the corrected delivery so they can be rebuilt from the corrected delivery stream.

The scorecard is derived from stored ball records. Legal-ball count, not raw delivery count, determines overs and run rate. Immutable match snapshots are written at completed-over boundaries and can be fetched for the current cycle through `/api/matches/:id/snapshots`.

## Realtime ordering and reconnect

A WebSocket client connects to `/ws?matchId=<id>`. On reconnect it includes `since=<lastSeq>`. The server adds the socket to its room in replaying mode before reading history. Live ball events are buffered while persisted history is replayed in ascending sequence order. The buffer is then sorted and deduplicated against the last replayed sequence before the socket enters live mode.

The sequence is monotonically increasing per match and is not reset when a new cycle begins. The cycle field scopes scorecards and predictions. REST replay uses `GET /api/matches/:id/balls?since=<seq>`.

## Match intelligence and fan engagement

The `GET /api/matches/:id/intelligence` endpoint derives a chase estimate only after the second innings starts. Its deterministic heuristic blends current scoring pace with a wicket-adjusted baseline and exposes its inputs. It is not trained or calibrated against historical match outcomes; the UI labels it accordingly. What-if cards model a small set of next-over scenarios and are illustrative, not forecasts.

Each seeded match receives a current-cycle poll. Authenticated fans can vote once per poll; the unique database constraint is the final duplicate-vote guard. Vote totals are broadcast through the existing WebSocket event channel. Leaderboard badges are derived from prediction totals, so no client can award itself an achievement. Shareable moments are built from stored boundaries and wickets, not invented commentary.

## Operations telemetry

The admin-only `GET /api/admin/operations` endpoint exposes process uptime and memory usage, pub/sub mode, simulator configuration, active WebSocket connections by match, event broadcast counts, live/replayed ball-delivery counts, sent frame/byte totals, and replay/send errors. It requires an authenticated admin token; public health checks remain intentionally minimal. Counters are process-local and reset on restart, so they are operational diagnostics rather than durable analytics or an SLA report.

## AI trust boundaries

The AI service receives match facts calculated from persisted ball data. Deterministic scope checks and a numeric-grounding check protect Ask the Match; unsupported questions should be refused or answered with the deterministic fallback. Commentary is first generated from delivery facts so the live event does not wait for a remote model. Remote commentary may arrive later as a `commentary_update` event. Provider keys are server-side environment variables and must never be placed in the client bundle.

## Security

- Public signup always creates a fan; admin-only simulator routes check the role on the server.
- Passwords are salted and hashed with Node.js scrypt; JWTs are verified against the current database user.
- Production startup rejects missing/weak JWT and admin/fan credentials and wildcard CORS.
- Use unique secrets and passwords in deployment. Never commit `.env` or real provider keys.
- Chat and authentication rate limits use atomic Redis-backed counters across instances when `REDIS_URL` is configured. Without Redis, the in-memory adapter is process-local and intended only for single-instance development.

## Deployment and scaling trade-offs

The current persistence implementation is SQLite using Node's built-in `node:sqlite` module. It is suitable for a compact single-instance demonstration and avoids an external database service. Deployments must attach a persistent writable volume to the directory containing the SQLite file; an ephemeral filesystem will lose data on restart.

Redis now distributes WebSocket events between processes, applies atomic chat and authentication rate limits, and provides a renewable lease that elects one demo-simulator leader. The lease is renewed on each simulator interval and expires automatically if the leader process stops renewing it. In-memory mode provides only process-local coordination and remains a single-instance development option.

Redis coordination still does **not** make separate SQLite files a shared database or make a SQLite file safe for concurrent writes from multiple hosts. A robust multi-instance production design still requires migration to PostgreSQL (including schema migration and rollback tooling), shared persistence, backup/restore procedures, and a deployment-level failover/reconnect test. Do not claim complete horizontal scaling or production readiness until those items are implemented and verified.

## Verification

Run the commands in the README. GitHub Actions runs server unit tests, server contract tests, and a client production build on pushes to `main` and on pull requests targeting `main`. Performance claims should be made only from a recorded CI or deployment run, not inferred from test source code.
