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

The latest scoring work additionally covers wide-ball stumpings and hit-wicket dismissals, correct wide-run bowling figures, format-aware bowler quotas, non-fabricated catcher/keeper labels, and ball badges that preserve extra runs when a wicket falls. These changes are covered by unit/contract tests and are being verified by CI on the current `main` head.
