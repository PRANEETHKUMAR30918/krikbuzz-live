#!/usr/bin/env node
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { fitIsotonicCalibration } from '../src/calibration.js';

const inputPath = process.argv[2];
const outputPath = process.argv[3] || 'data/win-probability-calibration.json';
if (!inputPath) {
  console.error('Usage: node server/scripts/calibrate-win-probability.js <historical-samples.json> [output.json]');
  process.exit(2);
}
try {
  const raw = fs.readFileSync(inputPath);
  const samples = JSON.parse(raw.toString('utf8'));
  const model = fitIsotonicCalibration(samples);
  const artifact = {
    ...model,
    datasetSha256: crypto.createHash('sha256').update(raw).digest('hex'),
    datasetSource: samples.length > 0 && samples.every((sample) => sample.source === 'Cricsheet') ? 'Cricsheet ball-by-ball JSON' : 'User-supplied historical match observations',
    datasetLicense: samples.length > 0 && samples.every((sample) => sample.source === 'Cricsheet') ? 'Open Data Commons Attribution License (ODC-By)' : 'Not asserted; verify source licensing before deployment',
    trainedAt: new Date().toISOString(),
  };
  fs.mkdirSync(path.dirname(path.resolve(outputPath)), { recursive: true });
  fs.writeFileSync(outputPath, JSON.stringify(artifact, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  process.stdout.write(JSON.stringify({ outputPath, ...artifact }, null, 2) + '\n');
  if (!artifact.holdout.brierImproved || !artifact.holdout.calibrationErrorImproved) process.exitCode = 1;
} catch (error) {
  console.error('Calibration training failed: ' + error.message);
  process.exitCode = 1;
}
