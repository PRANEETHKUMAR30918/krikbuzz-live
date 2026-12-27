#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const migrationFile = fileURLToPath(new URL('../migrations/postgres/001_initial_schema.sql', import.meta.url));
const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  console.error('DATABASE_URL is required to apply PostgreSQL migrations.');
  process.exit(1);
}

const child = spawn('psql', [databaseUrl, '-v', 'ON_ERROR_STOP=1', '-f', migrationFile], {
  stdio: 'inherit',
  env: process.env,
});

child.on('error', (error) => {
  console.error('Could not start psql. Install the PostgreSQL client and ensure psql is on PATH.', error.message);
  process.exitCode = 1;
});
child.on('exit', (code, signal) => {
  if (signal) {
    console.error(`PostgreSQL migration interrupted by ${signal}`);
    process.exitCode = 1;
  } else {
    process.exitCode = code ?? 1;
  }
});
