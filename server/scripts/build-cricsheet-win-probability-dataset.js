#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const inputDir = process.argv[2];
const outputPath = process.argv[3] || 'data/win-probability-history.json';
if (!inputDir) {
  console.error('Usage: node server/scripts/build-cricsheet-win-probability-dataset.js <extracted-cricsheet-json-dir> [output.json]');
  process.exit(2);
}

function oversToBalls(value) {
  const overs = Number(value);
  if (!Number.isFinite(overs) || overs <= 0) return 0;
  const whole = Math.floor(overs);
  const balls = Math.round((overs - whole) * 10);
  if (balls < 0 || balls > 5) return 0;
  return whole * 6 + balls;
}

function totalRuns(innings) {
  let runs = Number(innings?.penalty_runs?.pre || 0) + Number(innings?.penalty_runs?.post || 0);
  for (const over of innings?.overs || []) {
    for (const delivery of over.deliveries || []) runs += Number(delivery?.runs?.total || 0);
  }
  return runs;
}

function listJsonFiles(directory) {
  const result = [];
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) result.push(...listJsonFiles(fullPath));
    else if (entry.isFile() && entry.name.toLowerCase().endsWith('.json')) result.push(fullPath);
  }
  return result;
}

function isLegalDelivery(delivery) {
  const extras = delivery?.extras || {};
  return Number(extras.wides || 0) === 0 &&
    Number(extras.noballs || extras.no_balls || 0) === 0;
}

function heuristicProbability(runs, wickets, legalBalls, ballsRemaining, target) {
  const runsNeeded = Math.max(0, target - runs);
  const currentRunsPerBall = legalBalls > 0 ? runs / legalBalls : 1.25;
  const wicketAdjustedBaseline = Math.max(0.65, 1.35 - wickets * 0.055);
  const expectedRunsPerBall = Math.max(0.55, Math.min(2.1, currentRunsPerBall * 0.58 + wicketAdjustedBaseline * 0.42));
  const expectedRemainingRuns = expectedRunsPerBall * ballsRemaining;
  const uncertainty = Math.sqrt(Math.max(4, ballsRemaining * (1.55 + wickets * 0.08)));
  const z = (expectedRemainingRuns - runsNeeded) / uncertainty;
  return Math.max(0.01, Math.min(0.99, 1 / (1 + Math.exp(-z))));
}

if (!fs.existsSync(inputDir) || !fs.statSync(inputDir).isDirectory()) {
  console.error('Input directory does not exist: ' + inputDir);
  process.exit(1);
}
const files = listJsonFiles(inputDir);
if (!files.length) {
  console.error('No Cricsheet JSON files found in ' + inputDir);
  process.exit(1);
}

const samples = [];
let eligibleMatches = 0;
for (const file of files) {
  let match;
  try { match = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { continue; }
  const info = match?.info || {};
  const innings = match?.innings || [];
  const format = String(info.match_type || '').toUpperCase();
  if (!['T20', 'IT20', 'ODI', 'ODM'].includes(format) || innings.length < 2) continue;

  const outcome = info.outcome || {};
  const winner = outcome.winner || outcome.eliminator || outcome.bowl_out;
  if (!winner || /no result|draw/i.test(String(outcome.result || ''))) continue;
  const first = innings[0];
  const second = innings[1];
  const battingTeam = String(second.team || '');
  if (!battingTeam || !Array.isArray(second.overs)) continue;

  const target = Number(second.target?.runs || (totalRuns(first) + 1));
  const defaultOvers = format === 'ODI' || format === 'ODM' ? 50 : 20;
  const availableBalls = oversToBalls(second.target?.overs || info.overs || defaultOvers);
  if (!Number.isFinite(target) || target <= 0 || availableBalls <= 0) continue;

  const matchId = path.basename(file, '.json');
  const initialSampleCount = samples.length;
  let runs = Number(second.penalty_runs?.pre || 0);
  let wickets = 0;
  let legalBalls = 0;
  for (const over of second.overs) {
    for (const delivery of over.deliveries || []) {
      runs += Number(delivery?.runs?.total || 0);
      for (const wicket of delivery?.wickets || []) {
        if (String(wicket.kind || '').toLowerCase() !== 'retired hurt') wickets += 1;
      }
      if (isLegalDelivery(delivery)) legalBalls += 1;
      const ballsRemaining = Math.max(0, availableBalls - legalBalls);
      if (legalBalls > 0 && legalBalls % 6 === 0 && runs < target && wickets < 10 && ballsRemaining > 0) {
        samples.push({
          matchId,
          probability: Number(heuristicProbability(runs, wickets, legalBalls, ballsRemaining, target).toFixed(6)),
          outcome: winner === battingTeam ? 1 : 0,
          source: 'Cricsheet',
          format,
        });
      }
      if (runs >= target || wickets >= 10 || legalBalls >= availableBalls) break;
    }
    if (runs >= target || wickets >= 10 || legalBalls >= availableBalls) break;
  }
  if (samples.length > initialSampleCount) eligibleMatches += 1;
}

if (!samples.length) {
  console.error('No eligible second-innings snapshots were produced. Check that the archive contains completed limited-overs matches.');
  process.exit(1);
}
fs.mkdirSync(path.dirname(path.resolve(outputPath)), { recursive: true });
fs.writeFileSync(outputPath, JSON.stringify(samples, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
process.stdout.write(JSON.stringify({
  outputPath,
  sampleCount: samples.length,
  matchCount: new Set(samples.map((row) => row.matchId)).size,
  eligibleMatches,
  source: 'Cricsheet JSON',
  license: 'Open Data Commons Attribution License (ODC-By)',
  note: 'One sample per completed over; verify competition coverage and holdout metrics before enabling calibration.',
}, null, 2) + '\n');
