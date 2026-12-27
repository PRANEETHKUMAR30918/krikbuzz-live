import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateProbabilityCalibration } from '../src/calibration.js';

test('calibration evaluator reports Brier score and reliability bins', () => {
  const rows = Array.from({ length: 200 }, (_, index) => ({
    probability: index < 100 ? 0.25 : 0.75,
    outcome: index < 100 ? (index < 25 ? 1 : 0) : (index < 175 ? 1 : 0),
  }));
  const result = evaluateProbabilityCalibration(rows);
  assert.equal(result.sampleCount, 200);
  assert.equal(result.sufficientSamples, true);
  assert.equal(result.calibrated, true);
  assert.equal(result.brierScore, 0.1875);
  assert.equal(result.bins.reduce((sum, bin) => sum + bin.count, 0), 100);
});

test('calibration evaluator refuses to certify small or empty samples', () => {
  const small = evaluateProbabilityCalibration([{ probability: 0.8, outcome: 1 }]);
  assert.equal(small.sufficientSamples, false);
  assert.equal(small.calibrated, false);
  assert.equal(evaluateProbabilityCalibration([]).brierScore, null);
});

test('calibration evaluator validates outcomes and probabilities', () => {
  assert.throws(() => evaluateProbabilityCalibration([{ probability: 1.2, outcome: 1 }]), RangeError);
  assert.throws(() => evaluateProbabilityCalibration([{ probability: 0.5, outcome: 2 }]), RangeError);
});
