# Deployment runbook

## Current safe topology

Until the PostgreSQL runtime adapter is implemented, deploy **one application instance only** with a persistent disk mounted at /var/data and set:

- NODE_ENV=production
- DB_PATH=/var/data/krikbuzz.db
- SIMULATOR_ENABLED=true only if the demo match is intentionally shown
- REDIS_URL only when Redis is available; Redis does not make SQLite a shared database
- CORS_ORIGIN to the exact public origin, for example https://your-service.example
- a unique JWT_SECRET of at least 32 characters
- unique ADMIN_EMAIL / ADMIN_PASSWORD and FAN_EMAIL / FAN_PASSWORD
- one remote AI provider key (Gemini, Groq, OpenRouter or OpenAI) if remote AI is required
- CRICKET_LIVE_ENABLED=true to display the separate SportScore feed

Do not scale this SQLite deployment horizontally. Two instances with separate local SQLite files will diverge even if both connect to the same Redis Pub/Sub service. Do not mount the same SQLite file into multiple independent application processes.

## Render deployment

1. Connect this GitHub repository to a Render Web Service.
2. Choose Docker as the runtime and use the repository Dockerfile.
3. Configure a persistent disk mounted at /var/data.
4. Set DB_PATH=/var/data/krikbuzz.db and the production secrets above in Render's environment settings.
5. Keep the instance count at one.
6. Wait for the production image build and health check to pass.
7. Open the generated onrender.com URL and verify /api/health, /api/ai/status, /api/cricket/live, sign-in, a match bootstrap and a WebSocket reconnect.
8. Add the actual generated URL to the README only after these checks pass.

A free ephemeral filesystem is not a durable SQLite deployment. Persistent storage and a stable live URL require an actual hosting account and successful deployment; repository changes alone cannot create or verify that URL.

## PostgreSQL and horizontal scaling gate

The current runtime uses synchronous node:sqlite calls throughout HTTP handlers, auth, WebSocket replay, simulator and scoring. PostgreSQL support is not complete until the application has an asynchronous repository adapter, all callers await it, transaction-sensitive delivery sequencing/corrections/poll settlement are atomic, and the full CI suite runs against PostgreSQL. Keep the existing startup guard against DATABASE_URL; never silently fall back to SQLite. Only enable multiple app instances after shared PostgreSQL persistence and multi-instance integration tests pass.
