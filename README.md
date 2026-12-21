# Krikbuzz Live 🏏

A real-time, mobile-first AI cricket match centre built with **Node.js + Express + `ws` + SQLite (`node:sqlite`)** and **React + Vite + Tailwind CSS PWA**.

## Features Implemented

### Mandatory (M1–M7)
- **M1 · Auth & Roles**: Sign up and log in with `scrypt` password hashing (per-user salt + `timingSafeEqual`) and JWT Bearer tokens. Roles (`fan` and `admin`) are enforced strictly server-side (`POST /api/auth/signup` always assigns `fan`). `POST /api/matches/:id/simulate` is admin-only (`401` unauthenticated, `403` fan).
- **M2 · Live Feed & Data Model**: Every delivery is stored with a strictly monotonically increasing `seq` (`UNIQUE(match_id, seq)`). Scorecard computes runs, wickets, **legal-ball-only overs**, run rate, batting/bowling tables, extras, dot balls, and fall of wickets accurately from stored deliveries.
- **M3 · Realtime & Replay**: Native WebSocket hub at `/ws?matchId=<id>&since=<seq>` pre-serializes each ball once and fans it out to every connected client in milliseconds (< 50 ms for 50 clients). Reconnecting clients send `since=<lastSeq>` and receive every missed ball strictly in order before switching to live delivery (using a per-socket live buffer to eliminate race-condition gaps).
- **M4 · Predictions & Leaderboard**: Fans predict the next over's runs bucket (`0-5`, `6-10`, `11+`) before the over starts. Locked on the first delivery (`409 Conflict`), one prediction per fan per over enforced at the DB level (`UNIQUE`), auto-scored when the over finishes (**10 pts exact**, **3 pts adjacent**, **0 pts miss**), and broadcast live to the leaderboard.
- **M5 · Fan Chat**: Realtime per-match chat with sliding-window rate limiting (**5 messages / 10 seconds**, HTTP `429`) and layered AI moderation blocking abusive/hateful/obfuscated content (HTTP `422`).
- **M6 · Grounded AI**:
  - **One-line commentary** on every ball, generated immediately from ball facts (never blocking the live feed), with optional async remote LLM upgrade (`commentary_update` event) when an API key is configured.
  - **"Ask the match"** Q&A supporting Gemini, Groq, OpenRouter, or OpenAI-compatible models with a **numeric hallucination guardrail** and a **strictly grounded deterministic fallback** that refuses out-of-scope questions (weather, ball speed, DRS, toss, career stats, attendance, etc.).
- **M7 · Product Quality**: Mobile-first broadcast UI with bottom thumb nav on phones, 2-column desktop stadium layout, loading skeletons, empty/error states, ARIA live regions, keyboard focus rings, and offline banner.

### Good to Have & Bonus
- **G1 · Redis Pub/Sub Scaling**: Plug-and-play Redis adapter (`server/src/pubsub.js`) enabled automatically via `REDIS_URL`, with `docker-compose.yml` running 2 API/WS instances side by side.
- **G2 · AI Innings Summary**: Automatically generates and broadcasts an innings summary with **3 highlights** when an innings completes.
- **Bonus · Push Wicket Notifications**: Browser Notification API toggle alerts fans whenever a wicket falls live.
- **Bonus · Offline PWA Scorecard**: `manifest.json` + Service Worker (`sw.js`) + `localStorage` snapshot cache keep the scorecard viewable offline.
- **Bonus · Voice "Ask the Match"**: Web Speech API microphone button inside Ask the Match lets fans speak questions hands-free.

---

## Quick Start

```bash
# 1. Install dependencies
npm run install:all

# 2. Build the React PWA frontend
npm run build

# 3. Start the server (serves API, WebSocket /ws, simulator, and built frontend on :4000)
npm start
```

Open **http://localhost:4000** in your browser.

For frontend hot-reload during development:
```bash
# Terminal 1
npm start
# Terminal 2
npm --prefix client run dev   # http://localhost:5173 (proxies /api & /ws to :4000)
```

### Seeded Accounts
| Role | Email | Password |
| :--- | :--- | :--- |
| **Admin** | `admin@krikbuzz.live` | `admin123` |
| **Fan** | `fan@krikbuzz.live` | `fan123` |

### Optional LLM & Redis Config
Copy `.env.example` to set environment variables:
- `GEMINI_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY`, or `OPENAI_API_KEY` — enables remote LLM commentary upgrades, Q&A, innings summaries, and secondary chat moderation. Works 100% offline with grounded deterministic logic when unset.
- `REDIS_URL=redis://localhost:6379` — enables cross-instance WebSocket fan-out across multiple servers (see `docker-compose.yml`).

---

## Running Tests

```bash
# Unit tests (scorecard math, predictions scoring, locking, moderation, AI grounding)
npm run test:unit

# Full contract tests + 50-client WS latency (< 1s) + gapless reconnect replay
npm run test:contract

# Run everything
npm test
```

---

## API Contract Reference

| Method & Path | Auth | Description |
| :--- | :--- | :--- |
| `GET /api/health` | Public | Returns `{ "status": "ok", ... }` |
| `POST /api/auth/signup` | Public | Creates `fan` user, returns `{ token, user }` |
| `POST /api/auth/login` | Public | Authenticates user, returns `{ token, user }` |
| `GET /api/matches` | Public | Lists matches with live computed scorecards |
| `GET /api/matches/:id/balls?since=<seq>` | Public | Every ball strictly after `seq`, ordered ascending |
| `WS /ws?matchId=<id>&since=<seq>` | Public | Gapless replay + live `{ "type": "ball", "seq": ... }` |
| `POST /api/matches/:id/predictions` | Bearer | Submit `{ innings, over, bucket }` (`0-5`, `6-10`, `11+`) |
| `GET /api/matches/:id/leaderboard` | Public | Live predictions leaderboard |
| `POST /api/matches/:id/chat` | Bearer | Send `{ text }` (5/10s limit `429`, moderation `422`) |
| `POST /api/matches/:id/ask` | Public | Grounded Q&A `{ question } → { answer, grounded, refused }` |
| `POST /api/matches/:id/simulate` | Admin | Simulate ball(s), pause, resume, or start new cycle |

---

## Walkthrough Guide (Key Architecture Questions)

### 1. How does a reconnecting fan get every missed ball without gaps or duplicates?
1. The client tracks `lastSeqRef` (the highest `seq` it has rendered).
2. When the socket drops and reconnects, it opens `/ws?matchId=<id>&since=<lastSeq>`.
3. On the server (`server/src/wsHub.js`), the socket is **registered into the room in `replaying: true` mode FIRST**, so any live ball arriving while querying SQLite is pushed into `client.liveBuffer` instead of racing ahead.
4. The server reads all persisted balls with `seq > since` ordered `ASC`, sends each with `type: "ball"` and its monotonic `seq`, and advances `client.lastSentSeq`.
5. It then sorts and flushes `client.liveBuffer` (skipping any `seq <= lastSentSeq`), switches `replaying = false`, and continues live delivery.
6. Bonus safeguard: when the `demo` match loops to a new match cycle, **`seq` never resets to 0** — it continues monotonically forever while `cycle` isolates each match's scorecard!

### 2. How do you stop the AI from inventing stats?
1. **Single source of truth**: Every number passed to the AI comes from `buildMatchFacts()`, computed deterministically from SQLite ball records.
2. **Pre-filter scope guardrail**: Questions asking for unstored data (weather, ball speed, DRS/UltraEdge, toss, attendance, salaries, career history, future certainty) are deterministically refused before any LLM call.
3. **Low-temperature facts-only prompt**: When a remote LLM is enabled, it only sees `MATCH_FACTS` JSON with explicit instructions not to extrapolate.
4. **Post-generation numeric verification (`verifyNumericGrounding`)**: Every numeric token in the LLM's reply is checked against the numbers present in `MATCH_FACTS`. If an unsupported number appears, the reply is discarded and replaced by the verified deterministic answer.
5. **Non-blocking commentary**: Commentary is never on the critical path of WebSocket delivery — balls broadcast immediately with instant fact-based commentary, and optional LLM upgrades arrive asynchronously as `commentary_update` events.

### 3. What breaks first at 100,000 concurrent fans — and how to scale it?
1. **Single-node WebSocket fan-out & event loop**: One Node process handles ~10k–30k idle WS connections comfortably, but broadcasting JSON every 2.5 s to 100k sockets synchronously stalls the event loop and saturates one box's NIC/memory. **Fix**: Shard across 10–20 stateless WS gateway nodes behind an L4/L7 load balancer, connected via **Redis Pub/Sub** (or Kafka/NATS). Already architected via `server/src/pubsub.js` (G1).
2. **SQLite write lock & replay read storms**: At 100k fans reconnecting together after a brief ISP hiccup, 100k simultaneous `SELECT ... WHERE seq > ?` queries will thrash SQLite's disk I/O. **Fix**: Move primary storage to **Postgres** (with read replicas), keep the last ~500 balls in **Redis Sorted Sets (`ZRANGEBYSCORE`)** for O(log N + M) in-memory replay, and add **client jittered exponential backoff** (already implemented in `useMatchSocket.js`).
3. **Chat fan-out & hot-match moderation**: 100k fans reading/writing one chat room causes quadratic fan-out and LLM rate-limit exhaustion. **Fix**: Partition chat into shard rooms or slow-mode sampling, enforce rate limits in Redis, and keep rule-based moderation in front of batched async LLM moderation.
4. **Prediction settlement**: Scoring 100k rows inside the ball-simulator hot path would spike latency at the end of every over. **Fix**: Offload over-end settlement to a background worker queue and push leaderboard top-N snapshots asynchronously.
