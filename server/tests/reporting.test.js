import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMatchReportCsv } from '../src/reporting.js';

test('CSV report includes match summary and ordered delivery records', () => {
  const match = { title: 'Final', format: 'T20', venue: 'Oval', status: 'completed', teamA: { name: 'A' }, teamB: { name: 'B' } };
  const state = { innings1: { runs: 10, wickets: 1, overs: '2.0' }, innings2: { runs: 8, wickets: 2, overs: '2.0' }, resultText: 'A won' };
  const csv = buildMatchReportCsv(match, [
    { seq: 2, innings: 1, over: 1, ballInOver: 2, batter: 'B', nonStriker: 'A', bowler: 'X', batterRuns: 4, extras: 0, totalRuns: 4, isWicket: false, commentary: 'FOUR' },
    { seq: 1, innings: 1, over: 1, ballInOver: 1, batter: 'A', nonStriker: 'B', bowler: 'X', batterRuns: 1, extras: 0, totalRuns: 1, isWicket: false, commentary: 'single' },
  ], state);
  assert.match(csv, /"Match","Final"/);
  assert.ok(csv.indexOf('"1","1"') < csv.indexOf('"2","1"'));
  assert.match(csv, /"A won"/);
});

test('CSV report escapes quotes and neutralizes spreadsheet formulas', () => {
  const csv = buildMatchReportCsv(
    { title: '=HYPERLINK("bad")', format: 'T20', venue: 'Oval', status: 'live', teamA: {}, teamB: {} },
    [{ seq: 1, batter: '+CMD', nonStriker: 'A', bowler: 'B', commentary: 'hello, "world"', isWicket: false }],
    { innings1: { runs: 0, wickets: 0, overs: '0.0' }, innings2: { runs: 0, wickets: 0, overs: '0.0' }, resultText: null },
  );
  assert.match(csv, /"'=HYPERLINK(""bad"")"/);
  assert.match(csv, /"'+CMD"/);
  assert.match(csv, /"hello, ""world"""/);
});
