# PostgreSQL migration status

## Current verified architecture

The application currently uses Node's synchronous `node:sqlite` API. The database module exposes a synchronous repository contract (`getUserByEmail`, `getMatch`, `getCycleBalls`, `createBall`, and many more). HTTP handlers, WebSocket hydration, the simulator, authentication middleware, and tests call these methods synchronously.

A PostgreSQL driver such as `pg` is asynchronous. Replacing SQLite with PostgreSQL is therefore not a connection-string change: it requires converting the repository contract and every call site to async, introducing ordered migrations and transaction boundaries, and validating concurrent scoring/idempotency semantics.

## Safety decision

Do not enable a PostgreSQL URL while the synchronous SQLite repository is still active. Do not claim multi-instance persistence is solved by adding a PostgreSQL package or a schema file. Doing so would create a misleading deployment mode and risk losing or reordering ball events.

## Required migration sequence

1. Define a repository interface and make every persistence method async.
2. Implement the PostgreSQL repository with parameterized queries and explicit transactions for ball insertion, match sequence advancement, correction audit, poll voting, and snapshots.
3. Add versioned PostgreSQL migrations for all tables, constraints, and indexes.
4. Add a one-time SQLite export/import utility with row counts, foreign-key checks, and deterministic ID preservation.
5. Run the existing unit and contract suites against both adapters; run multi-instance tests against a shared PostgreSQL service and Redis.
6. Only then make PostgreSQL the production default and remove SQLite-only deployment claims.

## Current status

**Not complete.** SQLite remains the only application database. The CI work added in this change improves browser and accessibility verification, but does not change that fact.
