import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createDatabase } from '../src/db.js';
import { loadConfig } from '../src/config.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const exporter = path.join(root, 'server/scripts/export-sqlite.js');

test('SQLite migration export preserves all application tables and writes a checksum-protected private file', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'krikbuzz-export-'));
  const databasePath = path.join(directory, 'source.sqlite');
  const outputPath = path.join(directory, 'export.json');
  const config = loadConfig({
    dbPath: databasePath,
    adminEmail: 'admin@migration.test',
    adminPassword: 'migration-admin-password',
    adminName: 'Migration Admin',
    fanEmail: 'fan@migration.test',
    fanPassword: 'migration-fan-password',
    fanName: 'Migration Fan',
    demoOvers: 5,
  });
  const db = createDatabase(config);
  db.close();

  const result = spawnSync(process.execPath, [exporter, outputPath], {
    cwd: root,
    env: { ...process.env, DB_PATH: databasePath },
    encoding: 'utf8',
  });

  try {
    assert.equal(result.status, 0, result.stderr || result.stdout);
    const exported = JSON.parse(fs.readFileSync(outputPath, 'utf8'));
    assert.equal(exported.format, 'krikbuzz-sqlite-export');
    assert.equal(exported.version, 1);
    assert.match(exported.checksum, /^[a-f0-9]{64}$/);
    assert.equal(exported.counts.users, 2);
    assert.equal(exported.counts.matches, 2);
    assert.equal(exported.tables.users.length, 2);
    assert.equal(fs.statSync(outputPath).mode & 0o777, 0o600);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
