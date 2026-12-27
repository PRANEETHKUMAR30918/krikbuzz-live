#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const migrationFiles = [
  '../migrations/postgres/001_initial_schema.sql',
  '../migrations/postgres/002_fantasy_teams.sql',
].map((file) => fileURLToPath(new URL(file, import.meta.url)));
const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  console.error('DATABASE_URL is required to apply PostgreSQL migrations.');
  process.exit(1);
}

for (const migrationFile of migrationFiles) {
  const result = spawnSync('psql', [databaseUrl, '-v', 'ON_ERROR_STOP=1', '-f', migrationFile], {
    stdio: 'inherit',
    env: process.env,
  });
  if (result.error) {
    console.error('Could not start psql. Install the PostgreSQL client and ensure psql is on PATH.', result.error.message);
    process.exit(1);
  }
  if (result.signal) {
    console.error('PostgreSQL migration interrupted by ' + result.signal);
    process.exit(1);
  }
  if (result.status !== 0) process.exit(result.status || 1);
}
