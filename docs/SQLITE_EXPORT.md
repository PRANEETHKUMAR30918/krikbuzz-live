# SQLite-to-PostgreSQL data import

The export utility creates a versioned JSON snapshot of all 13 application tables, preserves row order, records per-table row counts, and adds a SHA-256 checksum over the exported payload.

## Export from SQLite

Run against a stopped or otherwise quiesced application database so the snapshot represents one consistent application state:

```bash
DB_PATH=./data/krikbuzz.db node server/scripts/export-sqlite.js ./secure-backup/krikbuzz-sqlite-export.json
```

The exporter opens SQLite read-only, refuses to overwrite an existing export, writes atomically, and sets the output file to owner read/write only (`0600`).

## Import into PostgreSQL

First apply the PostgreSQL schema baseline to an empty database:

```bash
DATABASE_URL=postgresql://USER:PASSWORD@HOST:5432/DBNAME node server/scripts/migrate-postgres.js
```

Then import the verified export:

```bash
DATABASE_URL=postgresql://USER:PASSWORD@HOST:5432/DBNAME node server/scripts/import-sqlite-to-postgres.js ./secure-backup/krikbuzz-sqlite-export.json
```

The importer verifies the export format, version, SHA-256 checksum, all 13 table arrays, and their row counts before connecting. It inserts rows in foreign-key dependency order inside one PostgreSQL transaction, verifies imported row counts, and rolls back on failure. **It refuses to import if any application table already contains rows.** Use a fresh target database; this is not an incremental sync or merge tool.

## Sensitive data

The export contains password hashes and push subscription credentials. Encrypt it at rest, transfer it securely, restrict access, and never commit it to Git. Delete temporary plaintext copies securely according to your data-handling policy after migration verification.

## Important runtime limitation

**This workflow does not switch Krikbuzz Live to PostgreSQL.** The application still uses Node's synchronous `node:sqlite` repository. The PostgreSQL importer only moves data into the baseline schema. The asynchronous PostgreSQL runtime repository and complete application call-site conversion remain outstanding. Do not point a production deployment at PostgreSQL or delete the SQLite source until that runtime work and PostgreSQL-backed integration tests are complete.
