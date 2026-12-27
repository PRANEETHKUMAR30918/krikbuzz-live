# Krikbuzz Live — 30-Feature Evaluator Matrix

This matrix maps the product's highest-value capabilities to the implementation and the evidence an evaluator can inspect. It distinguishes implemented application behaviour from optional deployment configuration.

| # | Capability | Implementation / evaluator evidence |
|---:|---|---|
| 1 | Fan registration and login | `POST /api/auth/signup`, `POST /api/auth/login` |
| 2 | Server-enforced admin/fan roles | Auth middleware and admin-only scoring/operations routes |
| 3 | Password hashing and JWT sessions | `server/src/auth.js`; scrypt password hashes and signed tokens |
| 4 | Authentication abuse throttling | IP-based retry window; Redis-backed when configured |
| 5 | Match discovery and live/result filters | Responsive searchable homepage and match cards |
| 6 | Persistent ball-by-ball scoring | SQLite delivery records with monotonically increasing per-match sequence |
| 7 | Authoritative scorecards | Runs, wickets, batter/bowler figures, extras, fall of wickets and over summaries derived from deliveries |
| 8 | Correct legal-ball over accounting | Wides/no-balls do not consume a legal ball; byes/leg-byes do |
| 9 | Extras and penalty-run handling | Wide, no-ball, bye and leg-bye totals are represented separately |
| 10 | Dismissal-rule validation | Run-outs on extras; wide-ball stumpings/hit-wicket; no-ball dismissals restricted to supported run-outs |
| 11 | Format-aware bowler quotas | One-fifth of scheduled innings overs, rounded up; batch scoring is quota-guarded |
| 12 | Admin manual scoring | Select striker, non-striker, bowler, runs, extras and dismissal |
| 13 | Audited delivery correction | Latest-delivery correction with mandatory reason and immutable before/after snapshots |
| 14 | Correction analytics | Admin-only correction counts, affected deliveries, rate and change categories |
| 15 | Independent score audit | Separate delivery aggregation checks scorecard totals and reports discrepancies |
| 16 | Real-time WebSocket score updates | Delivery events broadcast without waiting for remote AI |
| 17 | Reconnect and ordered replay | Sequence cursor replays missed deliveries after reconnect |
| 18 | 50-client fan-out test | Contract test verifies concurrent clients receive every ball and reconnect replay |
| 19 | Over-by-over fan predictions | Pre-over prediction buckets, locking and deterministic scoring |
| 20 | Prediction leaderboard and achievements | Points, ranking and participation/exact-prediction badges |
| 21 | Moderated fan chat | Persisted chat, abuse checks and rate limits |
| 22 | Match polls | Authenticated one-vote-per-account poll with live totals |
| 23 | Tournament and fixture administration | Admin create/update flows and public schedules |
| 24 | Tournament standings and net run rate | Completed linked results, points, and delivery-derived NRR |
| 25 | Full-feed match analytics | Manhattan/worm, partnerships, scoring distribution and run-rate progression |
| 26 | Match intelligence | Deterministic chase-probability estimate and what-if scenarios, labelled heuristic |
| 27 | Grounded AI commentary and Q&A | Rule-based instant commentary, validated AI upgrades and match-fact-grounded answers |
| 28 | Innings summaries | Persisted summary with exactly three highlights and deterministic fallback |
| 29 | Voice interaction | Browser voice input and spoken answers where browser support is available |
| 30 | Wicket notifications | Foreground notifications and optional authenticated VAPID Web Push |

## Verification and deployment boundaries

- Run `npm test` and `npm run build` locally; GitHub Actions CI is the authoritative record for a specific commit.
- CodeQL is configured separately and must be checked on the exact final commit.
- Web Push requires HTTPS and server-side VAPID configuration.
- Remote AI upgrades require a configured provider key; deterministic fallbacks remain available in development.
- The seeded India vs Australia match is a simulator demo, not a licensed external live-cricket feed.
- Redis coordinates pub/sub, rate limits and simulator leadership, but SQLite remains single-instance persistence. Do not claim horizontally scalable multi-writer storage until shared database persistence and deployment smoke tests are completed.

## Recent scoring-engine hardening

The latest scoring work additionally covers wide-ball stumpings and hit-wicket dismissals, correct wide-run bowling figures, format-aware bowler quotas, non-fabricated catcher/keeper labels, and ball badges that preserve extra runs when a wicket falls. These changes are covered by unit/contract tests. Check the Actions run attached to the exact commit being evaluated for its verification result.


## Additional implemented capabilities (outside the 30-item evaluator list)

| Capability | Current behaviour | Boundary / limitation |
|---|---|---|
| Player career profiles | `GET /api/players/:name/stats` aggregates recorded deliveries across stored match cycles. | Only data recorded by this application is represented; it is not an external cricket data feed. |
| Fan prediction challenges | Match winner, player of the match and top-run-scorer challenges support one vote per account, admin settlement and a 10-point correct-answer leaderboard. | Points are awarded only after admin settlement; no external result provider is connected. |
| Fantasy XI builder | Authenticated fans can save one 11-player XI per match cycle; server validates player membership, uniqueness, captain and vice-captain, and supports reload/update/delete. | One XI per user per match cycle; no paid contest, prize, wagering, or external fantasy scoring provider. |
| Win-probability evaluation | Offline evaluator plus match-grouped isotonic training/holdout pipeline; refuses small datasets and reports holdout Brier/ECE before/after. | No verified historical prediction/outcome dataset is present, so no calibration curve is enabled in the live heuristic yet. |
| PostgreSQL migration groundwork | DDL baseline, SQLite export, checksum-verified import, row-count checks and CI integration test. | The live application still uses SQLite; PostgreSQL is not a runtime adapter and horizontal multi-writer deployment is not ready. |
| Commentary evaluation dataset | A deterministic 10-case golden suite covers wickets, wides, no-balls, byes, leg-byes, boundaries, dots and running between wickets for the rule-based fallback. | It verifies deterministic output, not remote LLM quality or factual performance on real match feeds. |
| Browser and accessibility checks | Playwright smoke journeys across Chromium, Firefox and WebKit, with axe checks on selected screens. | This is not exhaustive cross-browser coverage or a full application-wide accessibility certification. |
| Public demo | Local seeded simulator and container deployment instructions. | No permanent public demo URL is configured in this repository. |
