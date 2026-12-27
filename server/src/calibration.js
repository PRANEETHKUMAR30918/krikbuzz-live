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
