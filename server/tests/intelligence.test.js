import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateChaseProbability, buildWhatIfScenarios } from '../src/intelligence.js';

const match = {
  id: 'test-match',
  teamA: { shortName: 'IND' },
  teamB: { shortName: 'AUS' },
};
const state = {
  innings: 2,
  target: 151,
  resultText: null,
  innings2: {
    runs: 75,
    wickets: 3,
    legalBalls: 60,
    ballsRemaining: 60,
    runsNeeded: 76,
    requiredRunRate: 7.6,
    runRate: 7.5,
    isComplete: false,
  },
};

test('first innings does not fabricate a chase win probability', () => {
  const result = calculateChaseProbability(match, { ...state, innings: 1 });
  assert.equal(result.available, false);
});

test('live chase probability is bounded and exposes its factors', () => {
  const result = calculateChaseProbability(match, state);
  assert.equal(result.available, true);
  assert.ok(result.battingWinProbability >= 1 && result.battingWinProbability <= 99);
  assert.equal(result.battingTeam, 'AUS');
  assert.equal(result.factors.runsNeeded, 76);
  assert.equal(result.method, 'heuristic-v1');
});

test('what-if scenarios are deterministic and include four next-over outcomes', () => {
  const scenarios = buildWhatIfScenarios(match, state);
  assert.equal(scenarios.length, 4);
  assert.deepEqual(scenarios.map((s) => s.id), ['quiet-over', 'par-over', 'big-over', 'wicket-over']);
  assert.ok(scenarios.every((s) => Number.isInteger(s.battingWinProbability)));
  assert.ok(scenarios.find((s) => s.id === 'big-over').probabilityChange >=
    scenarios.find((s) => s.id === 'quiet-over').probabilityChange);
});

test('completed chase returns a final outcome rather than a live estimate', () => {
  const result = calculateChaseProbability(match, {
    ...state,
    innings2: { ...state.innings2, runs: 151, isComplete: true, runsNeeded: 0, ballsRemaining: 2 },
  });
  assert.equal(result.battingWinProbability, 100);
  assert.equal(result.status, 'chased');
});
