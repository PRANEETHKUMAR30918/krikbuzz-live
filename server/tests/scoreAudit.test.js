import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMatchScoreAudit } from '../src/scoreAudit.js';

const match = { id: 'audit-match', cycle: 3, maxOvers: 5 };

function delivery(overrides = {}) {
  return {
    id: 'ball',
    seq: 1,
    innings: 1,
    over: 1,
    ballInOver: 1,
    isLegal: true,
    extraType: null,
    batterRuns: 0,
    extras: 0,
    totalRuns: 0,
    isWicket: false,
    wicketType: null,
    dismissedBatter: null,
    batter: 'Batter A',
    nonStriker: 'Batter B',
    bowler: 'Bowler A',
    ...overrides,
  };
}

test('score audit compares independent and canonical totals for both innings', () => {
  const balls = [
    delivery({ seq: 1, batterRuns: 1, totalRuns: 1 }),
    delivery({ seq: 2, ballInOver: 2, batterRuns: 4, totalRuns: 4 }),
    delivery({ seq: 3, ballInOver: 3, isLegal: false, extraType: 'wide', extras: 1, totalRuns: 1 }),
    delivery({ seq: 4, ballInOver: 4, extraType: 'bye', extras: 1, totalRuns: 1 }),
    delivery({ seq: 5, ballInOver: 5, batterRuns: 0, isWicket: true, wicketType: 'caught', dismissedBatter: 'Batter A' }),
    delivery({ seq: 6, innings: 2, over: 1, ballInOver: 1, batter: 'Batter C', nonStriker: 'Batter D', bowler: 'Bowler B', batterRuns: 2, totalRuns: 2 }),
  ];

  const audit = buildMatchScoreAudit(match, balls);
  assert.equal(audit.status, 'consistent');
  assert.equal(audit.deliveryCount, 6);
  assert.equal(audit.failedChecks.length, 0);
  assert.equal(audit.innings[0].canonical.runs, 7);
  assert.equal(audit.innings[0].canonical.wickets, 1);
  assert.equal(audit.innings[0].canonical.legalBalls, 4);
  assert.equal(audit.innings[0].canonical.extras.total, 2);
  assert.equal(audit.innings[1].canonical.runs, 2);
  assert.equal(audit.innings[0].passed, true);
  assert.equal(audit.innings[1].passed, true);
});

test('score audit returns a consistent empty report before the first delivery', () => {
  const audit = buildMatchScoreAudit(match, []);
  assert.equal(audit.status, 'consistent');
  assert.equal(audit.totalChecks, 24);
  assert.equal(audit.passedChecks, 24);
  assert.deepEqual(audit.failedChecks, []);
});
