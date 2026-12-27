# SQLite data export for the PostgreSQL migration

The export utility creates a versioned JSON snapshot of all 13 application tables, preserves row order, records per-table row counts, and adds a SHA-256 checksum over the exported payload.

Run it before migration:

```bash
DB_PATH=./data/krikbuzz.db node server/scripts/export-sqlite.js ./secure-backup/krikbuzz-sqlite-export.json
```

The script opens SQLite read-only, refuses to overwrite an existing export, writes atomically, and sets the output file to owner read/write only (`0600`). The export contains user password hashes and push subscription credentials. Treat it as sensitive production data: encrypt it at rest, transfer it securely, restrict access, and never commit it to Git.

This is the export half of the migration workflow. A PostgreSQL importer and runtime repository adapter are still outstanding; do not delete the source SQLite database after exporting.
