import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { SQLITE_EXPORT_TABLES } from '../src/sqlitePostgresImport.js';

const databaseUrl = process.env.DATABASE_URL;
assert.ok(databaseUrl, 'DATABASE_URL is required for the PostgreSQL import integration test');

const tables = Object.fromEntries(SQLITE_EXPORT_TABLES.map((table) => [table, []]));
tables.users.push({
  id: 'pg-import-ci-user',
  email: 'pg-import-ci@example.test',
  password_hash: 'test-only-password-hash',
  name: 'PostgreSQL Import CI',
  role: 'fan',
  created_at: '2026-12-27T00:00:00.000Z',
});
tables.matches.push({
  id: 'pg-import-ci-match',
  title: 'PostgreSQL import verification',
  format: 'T5',
  venue: 'CI venue',
  max_overs: 5,
  team_a_json: JSON.stringify({ name: 'A', players: [] }),
  team_b_json: JSON.stringify({ name: 'B', players: [] }),
  status: 'paused',
  cycle: 1,
  last_seq: 0,
  created_at: '2026-12-27T00:00:00.000Z',
  updated_at: '2026-12-27T00:00:00.000Z',
});
const payload = {
  format: 'krikbuzz-sqlite-export',
  version: 1,
  exportedAt: '2026-12-27T00:00:00.000Z',
  source: 'postgres-import-ci-fixture',
  tables,
  counts: Object.fromEntries(SQLITE_EXPORT_TABLES.map((table) => [table, tables[table].length])),
};
const checksum = crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex');
const validDocument = { ...payload, checksum };
const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'krikbuzz-pg-import-'));
const validPath = path.join(directory, 'valid-export.json');
const tamperedPath = path.join(directory, 'tampered-export.json');
const importScript = path.resolve('scripts/import-sqlite-to-postgres.js');

function runImport(file) {
  return spawnSync(process.execPath, [importScript, file], {
    encoding: 'utf8',
    env: process.env,
  });
}

try {
  fs.writeFileSync(validPath, JSON.stringify(validDocument), { mode: 0o600 });
  fs.writeFileSync(tamperedPath, JSON.stringify({ ...validDocument, source: 'tampered' }), { mode: 0o600 });

  const tampered = runImport(tamperedPath);
  assert.notEqual(tampered.status, 0, 'tampered export must be rejected');
  assert.match(tampered.stderr, /checksum mismatch/i);

  const imported = runImport(validPath);
  assert.equal(imported.status, 0, `valid export should import: ${imported.stderr}`);

  const counts = spawnSync('psql', [
    databaseUrl, '-X', '-At', '-v', 'ON_ERROR_STOP=1',
    '-c', "SELECT (SELECT COUNT(*) FROM users WHERE id = 'pg-import-ci-user') || '|' || (SELECT COUNT(*) FROM matches WHERE id = 'pg-import-ci-match')",
  ], { encoding: 'utf8', env: process.env });
  assert.equal(counts.status, 0, counts.stderr);
  assert.equal(counts.stdout.trim(), '1|1');

  const duplicate = runImport(validPath);
  assert.notEqual(duplicate.status, 0, 'import must refuse a non-empty target');
  assert.match(duplicate.stderr, /target must be empty/i);
} finally {
  fs.rmSync(directory, { recursive: true, force: true });
}
