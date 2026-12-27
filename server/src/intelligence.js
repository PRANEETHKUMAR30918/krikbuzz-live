import { applyIsotonicCalibration } from './calibration.js';

// Transparent, deterministic match intelligence. This is a heuristic estimate,
// not a betting model or a claim of statistical calibration.
export function calculateChaseProbability(match, state, calibrationKnots = null) {
  const innings = state?.innings2;
  if (!innings || state.innings !== 2 || state.target == null) {
    return {
      available: false,
      reason: 'Win probability becomes meaningful once the second innings begins.',
      method: 'heuristic-v1',
    };
  }

  if (innings.isComplete) {
    const result = state.resultText || '';
    const tied = /tied/i.test(result);
    const won = innings.runs >= state.target;
    return {
      available: true,
      battingTeam: match.teamB.shortName,
      bowlingTeam: match.teamA.shortName,
      battingWinProbability: tied ? 50 : won ? 100 : 0,
      status: tied ? 'tied' : won ? 'chased' : 'defended',
      method: 'final-score',
      factors: { runsNeeded: innings.runsNeeded, ballsRemaining: innings.ballsRemaining, wicketsLost: innings.wickets },
    };
  }

  const ballsRemaining = Math.max(0, innings.ballsRemaining);
  const runsNeeded = Math.max(0, state.target - innings.runs);
  const wicketsRemaining = Math.max(0, 10 - innings.wickets);
  if (runsNeeded === 0) {
    return {
      available: true, battingTeam: match.teamB.shortName, bowlingTeam: match.teamA.shortName,
      battingWinProbability: 99, status: 'target-reached', method: 'heuristic-v1',
      factors: { runsNeeded, ballsRemaining, wicketsRemaining },
    };
  }
  if (ballsRemaining === 0 || wicketsRemaining === 0) {
    return {
      available: true, battingTeam: match.teamB.shortName, bowlingTeam: match.teamA.shortName,
      battingWinProbability: 0, status: 'no-resources-left', method: 'heuristic-v1',
      factors: { runsNeeded, ballsRemaining, wicketsRemaining },
    };
  }

  const currentRunsPerBall = innings.legalBalls > 0 ? innings.runs / innings.legalBalls : 1.25;
  const wicketAdjustedBaseline = Math.max(0.65, 1.35 - innings.wickets * 0.055);
  const expectedRunsPerBall = Math.max(0.55, Math.min(2.1, currentRunsPerBall * 0.58 + wicketAdjustedBaseline * 0.42));
  const expectedRemainingRuns = expectedRunsPerBall * ballsRemaining;
  const uncertainty = Math.sqrt(Math.max(4, ballsRemaining * (1.55 + innings.wickets * 0.08)));
  const z = (expectedRemainingRuns - runsNeeded) / uncertainty;
  const probability = 100 / (1 + Math.exp(-z));
  const bounded = Math.round(Math.max(1, Math.min(99, probability)));
  const calibrated = Array.isArray(calibrationKnots) && calibrationKnots.length
    ? Math.round(applyIsotonicCalibration(bounded / 100, calibrationKnots) * 100)
    : bounded;

  return {
    available: true,
    battingTeam: match.teamB.shortName,
    bowlingTeam: match.teamA.shortName,
    battingWinProbability: calibrated,
    status: 'in-progress',
    method: calibrationKnots?.length ? 'isotonic-regression-match-grouped-v1' : 'heuristic-v1',
    calibrationApplied: Boolean(calibrationKnots?.length),
    factors: {
      runsNeeded,
      ballsRemaining,
      wicketsRemaining,
      requiredRunRate: innings.requiredRunRate,
      currentRunRate: innings.runRate,
      expectedRemainingRuns: Number(expectedRemainingRuns.toFixed(1)),
    },
  };
}

export function buildWhatIfScenarios(match, state, calibrationKnots = null) {
  const current = calculateChaseProbability(match, state, calibrationKnots);
  if (!current.available || current.status !== 'in-progress') return [];
  const { runsNeeded, ballsRemaining, wicketsRemaining } = current.factors;
  const balls = Math.min(6, ballsRemaining);
  const scenarios = [
    { id: 'quiet-over', label: 'Quiet over', runs: 3, wickets: 0 },
    { id: 'par-over', label: 'Steady over', runs: 8, wickets: 0 },
    { id: 'big-over', label: 'Big over', runs: 14, wickets: 0 },
    { id: 'wicket-over', label: 'Wicket lost', runs: 6, wickets: 1 },
  ];
  return scenarios.map((scenario) => {
    const remainingAfter = Math.max(0, ballsRemaining - balls);
    const needAfter = Math.max(0, runsNeeded - scenario.runs);
    const wicketsAfter = Math.max(0, wicketsRemaining - scenario.wickets);
    let probability;
    if (needAfter === 0) probability = 99;
    else if (remainingAfter === 0 || wicketsAfter === 0) probability = 0;
    else {
      const baseline = Math.max(0.55, Math.min(2.1, current.factors.currentRunRate / 6 * 0.58 + Math.max(0.65, 1.35 - (10 - wicketsAfter) * 0.055) * 0.42));
      const expected = baseline * remainingAfter;
      const uncertainty = Math.sqrt(Math.max(4, remainingAfter * (1.55 + (10 - wicketsAfter) * 0.08)));
      const rawProbability = Math.max(1, Math.min(99, 100 / (1 + Math.exp(-(expected - needAfter) / uncertainty))));
      probability = calibrationKnots?.length
        ? Math.round(applyIsotonicCalibration(rawProbability / 100, calibrationKnots) * 100)
        : Math.round(rawProbability);
    }
    return {
      ...scenario,
      ballsSimulated: balls,
      runsNeededAfter: needAfter,
      wicketsRemainingAfter: wicketsAfter,
      battingWinProbability: probability,
      probabilityChange: probability - current.battingWinProbability,
    };
  });
}
