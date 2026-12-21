// Predictions engine: validation, locking rules, scoring (10 exact / 3 adjacent / 0 miss)

export const VALID_BUCKETS = ['0-5', '6-10', '11+'];

const BUCKET_INDEX = {
  '0-5': 0,
  '6-10': 1,
  '11+': 2,
};

export function isValidBucket(bucket) {
  return VALID_BUCKETS.includes(bucket);
}

export function bucketForRuns(runs) {
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
}

export function scorePrediction(predictedBucket, actualRuns) {
  const actualBucket = bucketForRuns(actualRuns);
  if (predictedBucket === actualBucket) {
    return { points: 10, actualBucket, outcome: 'exact' };
  }
  const diff = Math.abs(BUCKET_INDEX[predictedBucket] - BUCKET_INDEX[actualBucket]);
  if (diff === 1) {
    return { points: 3, actualBucket, outcome: 'adjacent' };
  }
  return { points: 0, actualBucket, outcome: 'miss' };
}

/**
 * Checks whether predicting (innings, over) is locked.
 * A fan must predict BEFORE the over starts. Once even 1 ball of that over
 * has been bowled, or the match has moved past that over/innings, it is locked.
 */
export function isOverLocked({ innings, over, cycleBalls, matchState, maxOvers }) {
  if (over < 1 || over > maxOvers) {
    return { locked: true, reason: `Over must be between 1 and ${maxOvers}` };
  }
  if (innings !== 1 && innings !== 2) {
    return { locked: true, reason: 'Innings must be 1 or 2' };
  }

  // If the target innings is already complete
  if (innings === 1 && matchState.innings1.isComplete) {
    return { locked: true, reason: 'Innings 1 is already complete' };
  }
  if (innings === 2 && matchState.innings2.isComplete) {
    return { locked: true, reason: 'Match is already complete' };
  }

  // If any ball has been bowled in that exact (innings, over)
  const started = cycleBalls.some((b) => b.innings === innings && b.over === over);
  if (started) {
    return {
      locked: true,
      reason: `Over ${over} (innings ${innings}) has already started and is locked`,
    };
  }

  // If any ball has been bowled in a later over of the same innings
  const pastOver = cycleBalls.some((b) => b.innings === innings && b.over > over);
  if (pastOver) {
    return {
      locked: true,
      reason: `Over ${over} (innings ${innings}) has already passed and is locked`,
    };
  }

  return { locked: false, reason: null };
}

/**
 * Returns the next unlocked over fans should predict right now.
 */
export function getNextPredictableOver(matchState, maxOvers) {
  if (matchState.innings === 1 && !matchState.innings1.isComplete) {
    const nextOver = Math.floor(matchState.innings1.legalBalls / 6) + 1;
    const currentOverStarted = matchState.innings1.legalBalls % 6 > 0 ||
      matchState.innings1.oversSummary.some((o) => o.over === nextOver && o.balls.length > 0);
    const candidate = currentOverStarted ? nextOver + 1 : nextOver;
    if (candidate <= maxOvers) {
      return { innings: 1, over: candidate };
    }
    return { innings: 2, over: 1 };
  }

  if (!matchState.innings2.isComplete) {
    const nextOver = Math.floor(matchState.innings2.legalBalls / 6) + 1;
    const currentOverStarted = matchState.innings2.legalBalls % 6 > 0 ||
      matchState.innings2.oversSummary.some((o) => o.over === nextOver && o.balls.length > 0);
    const candidate = currentOverStarted ? nextOver + 1 : nextOver;
    if (candidate <= maxOvers) {
      return { innings: 2, over: candidate };
    }
  }

  return null;
}

/**
 * Scores all unscored predictions for a completed over in the current cycle.
 */
export function settleOverPredictions({ db, matchId, cycle, innings, over, actualRuns }) {
  const pending = db.getUnscoredPredictionsForOver(matchId, cycle, innings, over);
  if (pending.length === 0) return [];

  const settled = [];
  for (const pred of pending) {
    const { points, actualBucket } = scorePrediction(pred.bucket, actualRuns);
    db.scorePredictionRow(pred.id, points, actualRuns, actualBucket);
    settled.push({
      id: pred.id,
      userId: pred.user_id,
      innings,
      over,
      bucket: pred.bucket,
      actualRuns,
      actualBucket,
      points,
    });
  }
  return settled;
}
