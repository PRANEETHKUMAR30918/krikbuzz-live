import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../scripts/build-cricsheet-win-probability-dataset.js', import.meta.url));

function delivery(runs, extras = undefined) {
  return {
    batter: 'Batter',
    bowler: 'Bowler',
    non_striker: 'Partner',
    runs: { batter: runs, extras: extras ? 1 : 0, total: runs + (extras ? 1 : 0) },
    ...(extras ? { extras } : {}),
  };
}

test('Cricsheet dataset builder samples one observation per completed over and excludes no-result games', () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'krikbuzz-cricsheet-'));
  try {
    const input = path.join(temp, 'input');
    fs.mkdirSync(input);
    const firstInnings = { team: 'Team A', overs: [{ over: 0, deliveries: [delivery(16)] }] };
    const secondDeliveries = [delivery(0, { wides: 1 }), ...Array.from({ length: 18 }, () => delivery(1))];
    const valid = {
      info: { match_type: 'T20', overs: 3, teams: ['Team A', 'Team B'], outcome: { winner: 'Team B' } },
      innings: [
        firstInnings,
        { team: 'Team B', overs: [
          { over: 0, deliveries: secondDeliveries.slice(0, 7) },
          { over: 1, deliveries: secondDeliveries.slice(7, 13) },
          { over: 2, deliveries: secondDeliveries.slice(13, 19) },
        ] },
      ],
    };
    const noResult = {
      info: { match_type: 'T20', overs: 3, teams: ['Team C', 'Team D'], outcome: { result: 'no result' } },
      innings: [firstInnings, { team: 'Team D', overs: [{ over: 0, deliveries: Array.from({ length: 6 }, () => delivery(0)) }] }],
    };
    fs.writeFileSync(path.join(input, 'valid.json'), JSON.stringify(valid));
    fs.writeFileSync(path.join(input, 'no-result.json'), JSON.stringify(noResult));
    const output = path.join(temp, 'samples.json');
    const run = spawnSync(process.execPath, [script, input, output], { encoding: 'utf8' });
    assert.equal(run.status, 0, run.stderr);
    const samples = JSON.parse(fs.readFileSync(output, 'utf8'));
    assert.equal(samples.length, 2);
    assert.ok(samples.every((row) => row.matchId === 'valid'));
    assert.ok(samples.every((row) => row.outcome === 1));
    assert.ok(samples.every((row) => row.source === 'Cricsheet'));
    assert.ok(samples.every((row) => row.probability > 0 && row.probability < 1));
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
});
