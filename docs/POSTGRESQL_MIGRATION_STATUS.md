# PostgreSQL schema baseline (not yet the application runtime)

This folder provides the first PostgreSQL DDL baseline, translated from the current SQLite schema. It covers 13 tables and 9 indexes.

## Apply the schema

Requirements: PostgreSQL and the `psql` client installed, and a database already created.

```bash
DATABASE_URL=postgresql://USER:PASSWORD@HOST:5432/DBNAME node server/scripts/migrate-postgres.js
```

The migration runs in a transaction and creates a `schema_migrations` ledger. It is safe to re-run because DDL and the ledger insert are idempotent.

## Important limitation

**This does not switch Krikbuzz Live to PostgreSQL.** The running application still uses Node's synchronous `node:sqlite` repository. HTTP handlers, WebSocket hydration, simulator, authentication and scoring logic rely on synchronous return values. The PostgreSQL DDL is a prerequisite for the repository migration, not proof that the app can run against PostgreSQL.

The runtime conversion must:
1. Introduce a fully asynchronous repository contract.
2. Implement PostgreSQL methods using parameterized queries.
3. make ball insert + match sequence advancement + snapshot/correction writes transactional.
4. Convert every HTTP, WebSocket, simulator, push and auth callsite to await repository operations.
5. Run all existing tests against PostgreSQL and retain SQLite compatibility during migration.
6. Verify two independent app processes share the same PostgreSQL database and Redis pub/sub.

Do not set a production `DATABASE_URL` or claim multi-instance persistence is PostgreSQL-backed until those steps and integration tests pass.


## SQLite data import (migration utility)

After applying the PostgreSQL baseline to a **new, empty** database, export the SQLite database using the documented export script, then run:

```bash
DATABASE_URL=postgresql://USER:PASSWORD@HOST:5432/DBNAME node server/scripts/import-sqlite-to-postgres.js data/sqlite-export.json
```

The importer verifies the export format, SHA-256 checksum, table set and per-table row counts before generating SQL. The import runs in one PostgreSQL transaction, verifies imported row counts, and refuses to write into a non-empty application-table target. The integration test exercises valid import, tamper rejection and duplicate-target refusal.

The importer is a one-time data migration utility, **not** a runtime database adapter. It does not make application queries use PostgreSQL. Back up both source and target databases and rehearse the migration on a disposable target before any production migration. The export contains authentication hashes and push subscription secrets; protect it as sensitive data and securely remove temporary copies after a verified migration.
