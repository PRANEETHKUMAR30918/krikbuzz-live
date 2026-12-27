import fs from 'node:fs';
import { evaluateProbabilityCalibration } from '../src/calibration.js';

const input = process.argv[2];
if (!input) {
  console.error('Usage: node server/scripts/evaluate-win-probability.js <historical-predictions.json>');
  process.exit(2);
}
const samples = JSON.parse(fs.readFileSync(input, 'utf8'));
const report = evaluateProbabilityCalibration(samples);
process.stdout.write(JSON.stringify(report, null, 2) + '\n');
if (!report.sufficientSamples || !report.calibrated) process.exitCode = 1;
