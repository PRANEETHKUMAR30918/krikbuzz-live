#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { loadConfig } from '../src/config.js';

const TABLES = [
  'users',
  'matches',
  'tournaments',
  'fixtures',
  'balls',
  'ball_corrections',
  'predictions',
  'chat_messages',
  'innings_summaries',
  'fan_polls',
  'fan_poll_votes',
  'match_snapshots',
  'push_subscriptions',
  'fantasy_teams',
];

const config = loadConfig();
const sourcePath = config.dbPath;
const outputPath = path.resolve(process.argv[2] || 'data/sqlite-export.json');

if (sourcePath === ':memory:' || !fs.existsSync(sourcePath)) {
  console.error('A file-backed SQLite database must exist before it can be exported.');
  process.exit(1);
}
if (path.resolve(sourcePath) === outputPath) {
  console.error('Export output must not overwrite the SQLite database.');
  process.exit(1);
}
if (fs.existsSync(outputPath)) {
  console.error(`Refusing to overwrite existing export: ${outputPath}`);
  process.exit(1);
}

const db = new DatabaseSync(sourcePath, { readOnly: true });
try {
  const existing = new Set(
    db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((row) => row.name)
  );
  const missing = TABLES.filter((table) => !existing.has(table));
  if (missing.length) {
    throw new Error(`SQLite database is missing required tables: ${missing.join(', ')}`);
  }

  const tables = {};
  const counts = {};
  for (const table of TABLES) {
    const rows = db.prepare(`SELECT * FROM "${table}" ORDER BY rowid ASC`).all();
    tables[table] = rows;
    counts[table] = rows.length;
  }

  const payload = {
    format: 'krikbuzz-sqlite-export',
    version: 1,
    exportedAt: new Date().toISOString(),
    source: path.basename(sourcePath),
    tables,
    counts,
  };
  const serialized = JSON.stringify(payload);
  const checksum = crypto.createHash('sha256').update(serialized).digest('hex');
  const document = JSON.stringify({ ...payload, checksum }, null, 2) + '\n';

  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  const temporaryPath = `${outputPath}.tmp-${process.pid}`;
  fs.writeFileSync(temporaryPath, document, { encoding: 'utf8', mode: 0o600, flag: 'wx' });
  fs.renameSync(temporaryPath, outputPath);
  fs.chmodSync(outputPath, 0o600);

  console.log(JSON.stringify({ outputPath, checksum, counts }, null, 2));
} finally {
  db.close();
}
