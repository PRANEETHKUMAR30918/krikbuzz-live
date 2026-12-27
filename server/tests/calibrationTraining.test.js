import test from 'node:test';
import assert from 'node:assert/strict';
import { applyIsotonicCalibration, fitIsotonicCalibration } from '../src/calibration.js';

function fixture() {
  const rows = [];
  for (let match = 0; match < 120; match++) {
    for (let i = 0; i < 10; i++) {
      const probability = (i + 0.5) / 10;
      rows.push({ matchId: 'match-' + match, probability, outcome: probability >= 0.5 ? 1 : 0 });
    }
  }
  return rows;
}

test('isotonic calibration trains with match-level holdout and reports holdout metrics', () => {
  const result = fitIsotonicCalibration(fixture());
  assert.equal(result.method, 'isotonic-regression-match-grouped-v1');
  assert.equal(result.sampleCount, 1200);
  assert.ok(result.matchCount >= 20);
  assert.ok(result.holdoutSampleCount >= 50);
  assert.ok(result.knots.length > 0);
  assert.ok(result.holdout.calibratedBrierScore <= result.holdout.rawBrierScore);
  assert.equal(applyIsotonicCalibration(0.1, result.knots), 0);
  assert.equal(applyIsotonicCalibration(0.9, result.knots), 1);
});

test('isotonic calibration refuses missing match identifiers and small datasets', () => {
  assert.throws(() => fitIsotonicCalibration([{ probability: 0.5, outcome: 1 }]), /Invalid calibration sample/);
  assert.throws(() => fitIsotonicCalibration([{ matchId: 'one', probability: 0.5, outcome: 1 }]), /Insufficient calibration data/);
});

test('calibration application validates probability and curve', () => {
  assert.throws(() => applyIsotonicCalibration(1.1, [{ upperBound: 1, calibratedProbability: 1 }]), RangeError);
  assert.throws(() => applyIsotonicCalibration(0.5, []), TypeError);
});
