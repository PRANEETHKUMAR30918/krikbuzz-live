#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { buildSqliteImportSql, verifySqliteExport } from '../src/sqlitePostgresImport.js';

const databaseUrl = process.env.DATABASE_URL;
const inputPath = path.resolve(process.argv[2] || 'data/sqlite-export.json');

if (!databaseUrl) {
  console.error('DATABASE_URL is required to import SQLite data into PostgreSQL.');
  process.exit(1);
}
if (!fs.existsSync(inputPath) || !fs.statSync(inputPath).isFile()) {
  console.error(`SQLite export file not found: ${inputPath}`);
  process.exit(1);
}

try {
  const document = JSON.parse(fs.readFileSync(inputPath, 'utf8'));
  verifySqliteExport(document);
  const sql = buildSqliteImportSql(document);
  const result = spawnSync('psql', [databaseUrl, '-X', '-v', 'ON_ERROR_STOP=1'], {
    input: sql,
    encoding: 'utf8',
    stdio: ['pipe', 'inherit', 'inherit'],
    env: process.env,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status || 1);
  console.log(JSON.stringify({
    imported: true,
    inputPath,
    checksum: document.checksum,
    counts: document.counts,
  }, null, 2));
} catch (error) {
  console.error(`PostgreSQL import failed: ${error.message}`);
  process.exitCode = 1;
}
