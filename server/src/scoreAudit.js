import { computeInningsScorecard } from './cricket.js';
import { independentlyScoreDeliveries } from './independentScorer.js';

const TOTAL_FIELDS = ['runs', 'wickets', 'legalBalls', 'dotBalls', 'fours', 'sixes'];

function compareValue(checks, field, expected, actual) {
  checks.push({
    field,
    expected,
    actual,
    passed: Object.is(expected, actual),
  });
}

export function buildMatchScoreAudit(match, deliveries) {
  const innings = [1, 2].map((inningsNumber) => {
    const balls = deliveries
      .filter((delivery) => Number(delivery.innings) === inningsNumber)
      .sort((a, b) => Number(a.seq) - Number(b.seq));
    const independent = independentlyScoreDeliveries(balls);
    const canonical = computeInningsScorecard(balls, match.maxOvers);
    const checks = [];

    for (const field of TOTAL_FIELDS) {
      compareValue(checks, field, independent[field], canonical[field]);
    }
    for (const field of ['total', 'wides', 'noballs', 'byes', 'legbyes']) {
      compareValue(checks, `extras.${field}`, independent.extras[field], canonical.extras[field]);
    }
    compareValue(
      checks,
      'bowlerRuns',
      independent.bowlerRuns,
      canonical.bowling.reduce((sum, bowler) => sum + bowler.runs, 0),
    );
    compareValue(
      checks,
      'bowlerWickets',
      independent.bowlerWickets,
      canonical.bowling.reduce((sum, bowler) => sum + bowler.wickets, 0),
    );

    return {
      innings: inningsNumber,
      deliveryCount: balls.length,
      independent,
      canonical: {
        runs: canonical.runs,
        wickets: canonical.wickets,
        legalBalls: canonical.legalBalls,
        dotBalls: canonical.dotBalls,
        fours: canonical.fours,
        sixes: canonical.sixes,
        extras: canonical.extras,
        bowlerRuns: canonical.bowling.reduce((sum, bowler) => sum + bowler.runs, 0),
        bowlerWickets: canonical.bowling.reduce((sum, bowler) => sum + bowler.wickets, 0),
      },
      checks,
      passed: checks.every((check) => check.passed),
    };
  });

  const checks = innings.flatMap((item) => item.checks.map((check) => ({
    innings: item.innings,
    ...check,
  })));
  const failedChecks = checks.filter((check) => !check.passed);

  return {
    matchId: match.id,
    cycle: match.cycle,
    generatedAt: new Date().toISOString(),
    deliveryCount: deliveries.length,
    status: failedChecks.length === 0 ? 'consistent' : 'discrepancy',
    passedChecks: checks.length - failedChecks.length,
    totalChecks: checks.length,
    failedChecks,
    innings,
    disclaimer: 'This compares two in-repository score calculations over stored deliveries. It does not certify source-data accuracy or every cricket-law edge case.',
  };
}
