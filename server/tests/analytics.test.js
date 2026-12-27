import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMatchAnalytics, calculateNetRunRate } from '../src/analytics.js';

const ball = (overrides = {}) => ({
  seq: 1,
  innings: 1,
  over: 1,
  ballInOver: 1,
  isLegal: true,
  batter: 'A Batter',
  nonStriker: 'B Batter',
  bowler: 'C Bowler',
  batterRuns: 0,
  extras: 0,
  totalRuns: 0,
  isWicket: false,
  ...overrides,
});

test('analytics aggregates innings overs, run rates and scoring outcomes', () => {
  const result = buildMatchAnalytics([
    ball({ seq: 1, batterRuns: 4, totalRuns: 4 }),
    ball({ seq: 2, ballInOver: 2, batterRuns: 1, totalRuns: 1 }),
    ball({ seq: 3, ballInOver: 3, isLegal: false, extraType: 'wide', extras: 1, totalRuns: 1 }),
    ball({ seq: 4, innings: 2, over: 1, ballInOver: 1, batterRuns: 6, totalRuns: 6 }),
  ]);

  assert.equal(result.deliveryCount, 4);
  assert.equal(result.overs.length, 2);
  assert.deepEqual(result.overs.map((row) => row.runs), [6, 6]);
  assert.equal(result.overs[0].legalBalls, 2);
  assert.equal(result.runRateByOver[0].runRate, 18);
  assert.equal(result.scoringDistribution.four, 1);
  assert.equal(result.scoringDistribution.one, 2);
  assert.equal(result.scoringDistribution.fivePlus, 1);
  assert.equal(result.boundaries.fours, 1);
  assert.equal(result.boundaries.sixes, 1);
  assert.equal(result.worm.at(-1).score, 6);
});

test('analytics closes and starts partnerships at wickets and innings changes', () => {
  const result = buildMatchAnalytics([
    ball({ seq: 1, batterRuns: 2, totalRuns: 2 }),
    ball({ seq: 2, ballInOver: 2, batterRuns: 0, totalRuns: 0, isWicket: true, dismissedBatter: 'A Batter' }),
    ball({ seq: 3, ballInOver: 3, batter: 'C Batter', nonStriker: 'B Batter', batterRuns: 1, totalRuns: 1 }),
    ball({ seq: 4, innings: 2, over: 1, ballInOver: 1, batter: 'X Batter', nonStriker: 'Y Batter', batterRuns: 4, totalRuns: 4 }),
  ]);

  assert.equal(result.partnerships.length, 3);
  assert.deepEqual(result.partnerships.map((stand) => stand.runs), [2, 1, 4]);
  assert.equal(result.partnerships[0].wickets, 1);
  assert.equal(result.partnerships[0].balls, 2);
  assert.equal(result.partnerships[1].innings, 1);
  assert.equal(result.partnerships[2].innings, 2);
  assert.equal(result.boundaries.wickets, 1);
});

test('analytics handles an empty match without fabricated values', () => {
  const result = buildMatchAnalytics([]);
  assert.equal(result.deliveryCount, 0);
  assert.deepEqual(result.overs, []);
  assert.deepEqual(result.worm, []);
  assert.deepEqual(result.partnerships, []);
  assert.deepEqual(result.boundaries, { fours: 0, sixes: 0, wickets: 0, extras: 0 });
});

test('net run rate compares scoring rates using legal balls faced', () => {
  assert.equal(calculateNetRunRate({
    runsScored: 120,
    ballsFaced: 120,
    runsConceded: 100,
    ballsBowled: 120,
  }), 1);
  assert.equal(calculateNetRunRate({
    runsScored: 60,
    ballsFaced: 30,
    runsConceded: 60,
    ballsBowled: 36,
  }), 2);
});

test('net run rate safely handles zero-ball innings and rejects invalid totals', () => {
  assert.equal(calculateNetRunRate({
    runsScored: 0,
    ballsFaced: 0,
    runsConceded: 0,
    ballsBowled: 0,
  }), 0);
  assert.throws(() => calculateNetRunRate({ runsScored: -1 }), RangeError);
  assert.throws(() => calculateNetRunRate({ ballsFaced: Number.NaN }), RangeError);
});


test('player and bowling analysis is derived from deliveries without inventing location data', () => {
  const result = buildMatchAnalytics([
    ball({ seq: 1, batter: 'A Batter', bowler: 'C Bowler', batterRuns: 4, totalRuns: 4 }),
    ball({ seq: 2, ballInOver: 2, batter: 'B Batter', bowler: 'C Bowler', batterRuns: 1, totalRuns: 1 }),
    ball({ seq: 3, ballInOver: 3, batter: 'A Batter', bowler: 'C Bowler', isLegal: false, extraType: 'wide', extras: 1, totalRuns: 1 }),
    ball({ seq: 4, innings: 2, over: 1, ballInOver: 1, batter: 'X Batter', bowler: 'Y Bowler', batterRuns: 6, totalRuns: 6 }),
  ]);
  const batter = result.playerProfiles.find((row) => row.name === 'A Batter');
  assert.equal(batter.runs, 4);
  assert.equal(batter.ballsFaced, 1);
  assert.equal(batter.strikeRate, 400);
  const bowler = result.bowlingAnalysis.find((row) => row.name === 'C Bowler');
  assert.equal(bowler.runsConceded, 6);
  assert.equal(bowler.legalBalls, 2);
  assert.equal(bowler.economy, 18);
  assert.equal(result.wagonWheel.available, false);
  assert.match(result.wagonWheel.reason, /coordinates/i);
});
