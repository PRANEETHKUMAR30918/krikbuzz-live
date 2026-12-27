/**
 * Reliability evaluator for historical win-probability predictions.
 * Input rows must contain probability (0..1) and outcome (0 or 1).
 * This module evaluates a model; it does not train or claim calibration.
 */
export function evaluateProbabilityCalibration(samples, {
  minSamples = 100,
  binCount = 10,
  maxExpectedCalibrationError = 0.05,
} = {}) {
  if (!Array.isArray(samples)) throw new TypeError('samples must be an array');
  if (!Number.isInteger(minSamples) || minSamples < 1) throw new RangeError('minSamples must be a positive integer');
  if (!Number.isInteger(binCount) || binCount < 2 || binCount > 50) throw new RangeError('binCount must be between 2 and 50');
  if (!Number.isFinite(maxExpectedCalibrationError) || maxExpectedCalibrationError < 0 || maxExpectedCalibrationError > 1) {
    throw new RangeError('maxExpectedCalibrationError must be between 0 and 1');
  }
  const rows = samples.map((sample, index) => {
    const probability = Number(sample?.probability);
    const outcome = Number(sample?.outcome);
    if (!Number.isFinite(probability) || probability < 0 || probability > 1 || ![0, 1].includes(outcome)) {
      throw new RangeError('Invalid calibration sample at index ' + index + ': expected probability 0..1 and binary outcome');
    }
    return { probability, outcome };
  });
  const count = rows.length;
  if (!count) return {
    sampleCount: 0, sufficientSamples: false, calibrated: false,
    brierScore: null, expectedCalibrationError: null, bins: [],
    reason: 'No historical prediction outcomes were supplied.',
  };
  const brierScore = rows.reduce((sum, row) => sum + (row.probability - row.outcome) ** 2, 0) / count;
  const bins = Array.from({ length: binCount }, (_, index) => ({
    index, lowerBound: index / binCount, upperBound: (index + 1) / binCount,
    count: 0, probabilitySum: 0, outcomeSum: 0,
  }));
  for (const row of rows) {
    const index = Math.min(binCount - 1, Math.floor(row.probability * binCount));
    bins[index].count += 1;
    bins[index].probabilitySum += row.probability;
    bins[index].outcomeSum += row.outcome;
  }
  let expectedCalibrationError = 0;
  const summarizedBins = bins.map((bin) => {
    if (!bin.count) return { index: bin.index, lowerBound: bin.lowerBound, upperBound: bin.upperBound, count: 0, meanPredicted: null, observedRate: null, gap: null };
    const meanPredicted = bin.probabilitySum / bin.count;
    const observedRate = bin.outcomeSum / bin.count;
    const gap = Math.abs(meanPredicted - observedRate);
    expectedCalibrationError += (bin.count / count) * gap;
    return {
      index: bin.index, lowerBound: bin.lowerBound, upperBound: bin.upperBound,
      count: bin.count, meanPredicted: Number(meanPredicted.toFixed(4)),
      observedRate: Number(observedRate.toFixed(4)), gap: Number(gap.toFixed(4)),
    };
  });
  const sufficientSamples = count >= minSamples;
  const calibrated = sufficientSamples && expectedCalibrationError <= maxExpectedCalibrationError;
  return {
    sampleCount: count,
    sufficientSamples,
    calibrated,
    brierScore: Number(brierScore.toFixed(5)),
    expectedCalibrationError: Number(expectedCalibrationError.toFixed(5)),
    maxExpectedCalibrationError,
    bins: summarizedBins,
    reason: !sufficientSamples
      ? 'Insufficient historical outcomes; collect at least ' + minSamples + ' independent predictions before judging calibration.'
      : calibrated
        ? 'Sample-size and expected calibration error thresholds passed; validate on a separate holdout set before production.'
        : 'Calibration error exceeds the configured threshold; recalibration and holdout evaluation are required.',
  };
}


function matchPartition(matchId) {
  let hash = 2166136261;
  for (const character of String(matchId)) {
    hash ^= character.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % 5;
}

function isotonicKnots(samples) {
  const sorted = [...samples].sort((a, b) => a.probability - b.probability);
  const blocks = [];
  for (const sample of sorted) {
    blocks.push({
      upperBound: sample.probability,
      count: 1,
      outcomeSum: sample.outcome,
    });
    while (blocks.length > 1) {
      const right = blocks[blocks.length - 1];
      const left = blocks[blocks.length - 2];
      if (left.outcomeSum / left.count <= right.outcomeSum / right.count) break;
      blocks.splice(-2, 2, {
        upperBound: right.upperBound,
        count: left.count + right.count,
        outcomeSum: left.outcomeSum + right.outcomeSum,
      });
    }
  }
  return blocks.map((block) => ({
    upperBound: Number(block.upperBound.toFixed(6)),
    calibratedProbability: Number((block.outcomeSum / block.count).toFixed(6)),
    sampleCount: block.count,
  }));
}

export function applyIsotonicCalibration(probability, knots) {
  if (!Number.isFinite(probability) || probability < 0 || probability > 1) {
    throw new RangeError('probability must be between 0 and 1');
  }
  if (!Array.isArray(knots) || knots.length === 0) {
    throw new TypeError('a non-empty isotonic calibration curve is required');
  }
  const knot = knots.find((entry) => probability <= entry.upperBound) || knots[knots.length - 1];
  return knot.calibratedProbability;
}

/**
 * Fit an isotonic mapping using match-grouped train/holdout separation.
 * Each match is assigned wholly to one partition to prevent delivery leakage.
 * This function deliberately requires real match IDs and a substantial sample.
 */
export function fitIsotonicCalibration(samples, {
  minSamples = 500,
  minMatches = 20,
  minHoldoutSamples = 50,
} = {}) {
  if (!Array.isArray(samples)) throw new TypeError('samples must be an array');
  const rows = samples.map((sample, index) => {
    const probability = Number(sample?.probability);
    const outcome = Number(sample?.outcome);
    const matchId = typeof sample?.matchId === 'string' ? sample.matchId.trim() : '';
    if (!matchId || !Number.isFinite(probability) || probability < 0 || probability > 1 || ![0, 1].includes(outcome)) {
      throw new RangeError('Invalid calibration sample at index ' + index + ': matchId, probability 0..1 and binary outcome are required');
    }
    return { matchId, probability, outcome };
  });
  const matchIds = [...new Set(rows.map((row) => row.matchId))];
  if (rows.length < minSamples || matchIds.length < minMatches) {
    throw new RangeError('Insufficient calibration data: require at least ' + minSamples + ' predictions across ' + minMatches + ' distinct matches');
  }
  const train = rows.filter((row) => matchPartition(row.matchId) !== 0);
  const holdout = rows.filter((row) => matchPartition(row.matchId) === 0);
  if (holdout.length < minHoldoutSamples || new Set(train.map((row) => row.matchId)).size < 2) {
    throw new RangeError('Match-grouped split produced an insufficient holdout or training set; collect more distinct matches');
  }
  const knots = isotonicKnots(train);
  const raw = evaluateProbabilityCalibration(holdout, { minSamples: minHoldoutSamples });
  const calibratedSamples = holdout.map((row) => ({
    probability: applyIsotonicCalibration(row.probability, knots),
    outcome: row.outcome,
  }));
  const calibrated = evaluateProbabilityCalibration(calibratedSamples, { minSamples: minHoldoutSamples });
  return {
    method: 'isotonic-regression-match-grouped-v1',
    sampleCount: rows.length,
    matchCount: matchIds.length,
    trainingSampleCount: train.length,
    holdoutSampleCount: holdout.length,
    knots,
    holdout: {
      rawBrierScore: raw.brierScore,
      calibratedBrierScore: calibrated.brierScore,
      rawExpectedCalibrationError: raw.expectedCalibrationError,
      calibratedExpectedCalibrationError: calibrated.expectedCalibrationError,
      brierImproved: calibrated.brierScore < raw.brierScore,
      calibrationErrorImproved: calibrated.expectedCalibrationError < raw.expectedCalibrationError,
    },
    warning: 'Do not enable this curve in production unless the dataset is sourced from real completed matches and the untouched holdout improves reliability. Re-evaluate after every scoring or model change.',
  };
}
