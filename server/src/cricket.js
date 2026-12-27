// Pure cricket scorecard & match facts engine.
// Every metric is computed strictly from persisted ball records.

export function formatOvers(legalBalls) {
  const completed = Math.floor(legalBalls / 6);
  const rem = legalBalls % 6;
  return `${completed}.${rem}`;
}

export function maxBowlerLegalBalls(maxOvers) {
  const overs = Number(maxOvers);
  if (!Number.isFinite(overs) || overs <= 0) {
    throw new RangeError('maxOvers must be a positive finite number');
  }
  return Math.ceil(overs / 5) * 6;
}

export function calcRunRate(runs, legalBalls) {
  if (legalBalls <= 0) return 0;
  return Number(((runs * 6) / legalBalls).toFixed(2));
}

export function calcStrikeRate(runs, balls) {
  if (balls <= 0) return 0;
  return Number(((runs * 100) / balls).toFixed(2));
}

export function getBucketForRuns(runs) {
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
}

export function getInningsBalls(balls, innings, cycle = null) {
  return balls.filter((b) => {
    if (cycle !== null && b.cycle !== cycle) return false;
    return b.innings === innings;
  });
}

export function computeInningsScorecard(balls, maxOvers = 5, target = null) {
  const sorted = [...balls].sort((a, b) => a.seq - b.seq);

  let totalRuns = 0;
  let wickets = 0;
  let legalBalls = 0;
  let dotBalls = 0;
  let fours = 0;
  let sixes = 0;

  const extras = {
    total: 0,
    wides: 0,
    noballs: 0,
    byes: 0,
    legbyes: 0,
  };

  const batterMap = new Map();
  const bowlerMap = new Map();
  const oversMap = new Map();
  const fallOfWickets = [];

  const getOrCreateBatter = (name) => {
    if (!batterMap.has(name)) {
      batterMap.set(name, {
        name,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        strikeRate: 0,
        out: false,
        dismissal: 'not out',
      });
    }
    return batterMap.get(name);
  };

  const getOrCreateBowler = (name) => {
    if (!bowlerMap.has(name)) {
      bowlerMap.set(name, {
        name,
        legalBalls: 0,
        overs: '0.0',
        runs: 0,
        wickets: 0,
        economy: 0,
        wides: 0,
        noballs: 0,
        dots: 0,
      });
    }
    return bowlerMap.get(name);
  };

  const getOrCreateOver = (overNum) => {
    if (!oversMap.has(overNum)) {
      oversMap.set(overNum, {
        over: overNum,
        runs: 0,
        wickets: 0,
        legalBalls: 0,
        extras: 0,
        balls: [],
        bowler: '',
        completed: false,
        bucket: null,
      });
    }
    return oversMap.get(overNum);
  };

  let lastStriker = null;
  let lastNonStriker = null;
  let lastBowler = null;
  let partnershipRuns = 0;
  let partnershipBalls = 0;

  for (const ball of sorted) {
    const ballTotal = Number(ball.totalRuns ?? ball.runs ?? 0);
    const batterRuns = Number(ball.batterRuns ?? 0);
    const extraRuns = Number(ball.extras ?? Math.max(0, ballTotal - batterRuns));
    const isLegal = Boolean(ball.isLegal);
    const isWicket = Boolean(ball.isWicket);
    const extraType = ball.extraType || null;

    totalRuns += ballTotal;
    partnershipRuns += ballTotal;
    if (isLegal) {
      legalBalls += 1;
      partnershipBalls += 1;
    }

    if (ballTotal === 0 && isLegal) {
      dotBalls += 1;
    }

    if (extraType === 'wide') {
      extras.wides += extraRuns;
      extras.total += extraRuns;
    } else if (extraType === 'noball') {
      extras.noballs += extraRuns;
      extras.total += extraRuns;
    } else if (extraType === 'bye') {
      extras.byes += extraRuns;
      extras.total += extraRuns;
    } else if (extraType === 'legbye') {
      extras.legbyes += extraRuns;
      extras.total += extraRuns;
    } else if (extraRuns > 0) {
      extras.total += extraRuns;
    }

    // Batter stats
    if (ball.batter) {
      const bat = getOrCreateBatter(ball.batter);
      bat.runs += batterRuns;
      if (extraType !== 'wide') {
        bat.balls += 1;
      }
      if (batterRuns === 4 && !extraType) {
        bat.fours += 1;
        fours += 1;
      } else if (batterRuns === 4 && extraType === 'noball') {
        bat.fours += 1;
        fours += 1;
      }
      if (batterRuns === 6 && (!extraType || extraType === 'noball')) {
        bat.sixes += 1;
        sixes += 1;
      }
      bat.strikeRate = calcStrikeRate(bat.runs, bat.balls);
    }
    if (ball.nonStriker) {
      getOrCreateBatter(ball.nonStriker);
    }

    // Bowler stats (byes/legbyes are not charged to the bowler)
    if (ball.bowler) {
      const bowl = getOrCreateBowler(ball.bowler);
      const bowlerRuns =
        extraType === 'bye' || extraType === 'legbye' ? 0 : ballTotal;
      bowl.runs += bowlerRuns;
      if (isLegal) {
        bowl.legalBalls += 1;
      }
      if (extraType === 'wide') bowl.wides += extraRuns;
      if (extraType === 'noball') bowl.noballs += 1;
      if (isLegal && bowlerRuns === 0) bowl.dots += 1;
      if (isWicket && ball.wicketType !== 'run out') {
        bowl.wickets += 1;
      }
      bowl.overs = formatOvers(bowl.legalBalls);
      bowl.economy = calcRunRate(bowl.runs, bowl.legalBalls);
    }

    // Over stats
    const ov = getOrCreateOver(ball.over);
    ov.runs += ballTotal;
    ov.extras += extraRuns;
    ov.bowler = ball.bowler || ov.bowler;
    if (isLegal) ov.legalBalls += 1;
    if (isWicket) ov.wickets += 1;
    ov.balls.push(formatBallBadge(ball));
    if (ov.legalBalls >= 6) {
      ov.completed = true;
      ov.bucket = getBucketForRuns(ov.runs);
    }

    // Wicket handling
    if (isWicket) {
      wickets += 1;
      const outName = ball.dismissedBatter || ball.batter;
      const dismissedBat = getOrCreateBatter(outName);
      dismissedBat.out = true;
      dismissedBat.dismissal = formatDismissal(ball);

      fallOfWickets.push({
        wicketNumber: wickets,
        batter: outName,
        score: `${totalRuns}/${wickets}`,
        runs: totalRuns,
        over: formatOvers(legalBalls),
        dismissal: dismissedBat.dismissal,
      });

      partnershipRuns = 0;
      partnershipBalls = 0;
    }

    lastStriker = ball.batter || lastStriker;
    lastNonStriker = ball.nonStriker || lastNonStriker;
    lastBowler = ball.bowler || lastBowler;
  }

  const maxLegalBalls = maxOvers * 6;
  const overs = formatOvers(legalBalls);
  const runRate = calcRunRate(totalRuns, legalBalls);

  const ballsRemaining = Math.max(0, maxLegalBalls - legalBalls);
  const runsNeeded = target !== null ? Math.max(0, target - totalRuns) : null;
  const requiredRunRate =
    target !== null && ballsRemaining > 0 && runsNeeded > 0
      ? Number(((runsNeeded * 6) / ballsRemaining).toFixed(2))
      : target !== null && runsNeeded === 0
        ? 0
        : null;

  const isAllOut = wickets >= 10;
  const isOversComplete = legalBalls >= maxLegalBalls;
  const isTargetChased = target !== null && totalRuns >= target;
  const isComplete = isAllOut || isOversComplete || isTargetChased;

  const oversList = Array.from(oversMap.values()).sort((a, b) => a.over - b.over);
  if (isComplete && oversList.length > 0) {
    const lastOv = oversList[oversList.length - 1];
    if (!lastOv.completed) {
      lastOv.completed = true;
      lastOv.bucket = getBucketForRuns(lastOv.runs);
    }
  }

  const batting = Array.from(batterMap.values());
  const bowling = Array.from(bowlerMap.values());

  const notOutBatters = batting.filter((b) => !b.out);
  const currentBatters = [];
  if (lastStriker && batterMap.has(lastStriker) && !batterMap.get(lastStriker).out) {
    currentBatters.push({ ...batterMap.get(lastStriker), onStrike: true });
  }
  if (
    lastNonStriker &&
    lastNonStriker !== lastStriker &&
    batterMap.has(lastNonStriker) &&
    !batterMap.get(lastNonStriker).out
  ) {
    currentBatters.push({ ...batterMap.get(lastNonStriker), onStrike: false });
  }
  for (const nb of notOutBatters) {
    if (currentBatters.length >= 2) break;
    if (!currentBatters.some((c) => c.name === nb.name)) {
      currentBatters.push({ ...nb, onStrike: currentBatters.length === 0 });
    }
  }

  const currentBowler =
    lastBowler && bowlerMap.has(lastBowler) ? bowlerMap.get(lastBowler) : null;

  const currentOverNumber =
    legalBalls >= maxLegalBalls
      ? maxOvers
      : Math.floor(legalBalls / 6) + 1;

  const recentBalls = sorted.slice(-12).map((b) => ({
    seq: b.seq,
    label: formatBallBadge(b),
    over: b.over,
    ballInOver: b.ballInOver,
    totalRuns: b.totalRuns,
    isWicket: Boolean(b.isWicket),
    isLegal: Boolean(b.isLegal),
    extraType: b.extraType || null,
  }));

  return {
    runs: totalRuns,
    wickets,
    legalBalls,
    overs,
    maxOvers,
    runRate,
    target,
    runsNeeded,
    ballsRemaining,
    requiredRunRate,
    dotBalls,
    fours,
    sixes,
    extras,
    batting,
    bowling,
    oversSummary: oversList,
    fallOfWickets,
    partnership: { runs: partnershipRuns, balls: partnershipBalls },
    currentBatters,
    currentBowler,
    currentOver: currentOverNumber,
    recentBalls,
    isComplete,
    isAllOut,
    isOversComplete,
    isTargetChased,
  };
}

export function formatDismissal(ball) {
  const type = ball.wicketType || 'out';
  const bowler = ball.bowler || 'bowler';
  if (type === 'bowled') return `b ${bowler}`;
  if (type === 'lbw') return `lbw b ${bowler}`;
  if (type === 'caught') return `c (fielder not recorded) b ${bowler}`;
  if (type === 'stumped') return `st (keeper not recorded) b ${bowler}`;
  if (type === 'hit wicket') return `hit wicket b ${bowler}`;
  if (type === 'run out') return 'run out';
  return `${type} b ${bowler}`;
}

export function formatBallBadge(ball) {
  const wicketSuffix = ball.isWicket ? '+W' : '';
  if (ball.extraType === 'wide') {
    const label = ball.totalRuns > 1 ? `${ball.totalRuns}Wd` : 'Wd';
    return `${label}${wicketSuffix}`;
  }
  if (ball.extraType === 'noball') {
    const label = ball.batterRuns > 0 ? `${ball.batterRuns}Nb` : 'Nb';
    return `${label}${wicketSuffix}`;
  }
  if (ball.extraType === 'bye') return `${ball.totalRuns}B${wicketSuffix}`;
  if (ball.extraType === 'legbye') return `${ball.totalRuns}Lb${wicketSuffix}`;
  if (ball.isWicket) return 'W';
  return String(ball.totalRuns ?? ball.runs ?? 0);
}

export function computeMatchState(match, cycleBalls) {
  const inn1Balls = cycleBalls.filter((b) => b.innings === 1);
  const inn2Balls = cycleBalls.filter((b) => b.innings === 2);

  const inn1 = computeInningsScorecard(inn1Balls, match.maxOvers, null);
  const target = inn1.isComplete || inn2Balls.length > 0 ? inn1.runs + 1 : null;
  const inn2 = computeInningsScorecard(inn2Balls, match.maxOvers, target);

  // Once innings 1 is complete, innings 2 is the active innings even
  // while the match is paused between innings and before its first delivery.
  const activeInnings = inn2Balls.length > 0 || inn1.isComplete ? 2 : 1;

  const activeScorecard = activeInnings === 2 ? inn2 : inn1;
  const battingTeam = activeInnings === 1 ? match.teamA : match.teamB;
  const bowlingTeam = activeInnings === 1 ? match.teamB : match.teamA;

  let resultText = null;
  if (inn2.isComplete) {
    if (inn2.runs >= target) {
      const wicketsLeft = 10 - inn2.wickets;
      resultText = `${match.teamB.shortName} won by ${wicketsLeft} wicket${wicketsLeft === 1 ? '' : 's'}`;
    } else if (inn2.runs === inn1.runs) {
      resultText = 'Match tied!';
    } else {
      const margin = inn1.runs - inn2.runs;
      resultText = `${match.teamA.shortName} won by ${margin} run${margin === 1 ? '' : 's'}`;
    }
  }

  return {
    innings: activeInnings,
    battingTeam,
    bowlingTeam,
    target,
    resultText,
    scorecard: activeScorecard,
    innings1: inn1,
    innings2: inn2,
    totalBallsInCycle: cycleBalls.length,
  };
}

export function buildMatchFacts(match, state, allCycleBalls) {
  const allBatters = [];
  const allBowlers = [];

  for (const [innNum, sc, battingTeam, bowlingTeam] of [
    [1, state.innings1, match.teamA, match.teamB],
    [2, state.innings2, match.teamB, match.teamA],
  ]) {
    for (const b of sc.batting) {
      allBatters.push({ ...b, innings: innNum, team: battingTeam.shortName });
    }
    for (const bw of sc.bowling) {
      allBowlers.push({ ...bw, innings: innNum, team: bowlingTeam.shortName });
    }
  }

  const topScorer = [...allBatters].sort(
    (a, b) => b.runs - a.runs || a.balls - b.balls
  )[0] || null;

  const topWicketTaker = [...allBowlers].sort(
    (a, b) => b.wickets - a.wickets || a.runs - b.runs
  )[0] || null;

  const lastBall = allCycleBalls.length > 0 ? allCycleBalls[allCycleBalls.length - 1] : null;
  const lastWicket =
    [...allCycleBalls].reverse().find((b) => Boolean(b.isWicket)) || null;

  return {
    matchId: match.id,
    title: match.title,
    venue: match.venue,
    format: match.format,
    maxOvers: match.maxOvers,
    status: match.status,
    cycle: match.cycle,
    teamA: match.teamA,
    teamB: match.teamB,
    activeInnings: state.innings,
    battingTeam: state.battingTeam.name,
    bowlingTeam: state.bowlingTeam.name,
    target: state.target,
    resultText: state.resultText,
    innings1: {
      team: match.teamA.name,
      shortName: match.teamA.shortName,
      runs: state.innings1.runs,
      wickets: state.innings1.wickets,
      overs: state.innings1.overs,
      runRate: state.innings1.runRate,
      fours: state.innings1.fours,
      sixes: state.innings1.sixes,
      dotBalls: state.innings1.dotBalls,
      extras: state.innings1.extras,
      batting: state.innings1.batting,
      bowling: state.innings1.bowling,
      oversSummary: state.innings1.oversSummary,
      fallOfWickets: state.innings1.fallOfWickets,
      isComplete: state.innings1.isComplete,
    },
    innings2: {
      team: match.teamB.name,
      shortName: match.teamB.shortName,
      runs: state.innings2.runs,
      wickets: state.innings2.wickets,
      overs: state.innings2.overs,
      runRate: state.innings2.runRate,
      runsNeeded: state.innings2.runsNeeded,
      ballsRemaining: state.innings2.ballsRemaining,
      requiredRunRate: state.innings2.requiredRunRate,
      fours: state.innings2.fours,
      sixes: state.innings2.sixes,
      dotBalls: state.innings2.dotBalls,
      extras: state.innings2.extras,
      batting: state.innings2.batting,
      bowling: state.innings2.bowling,
      oversSummary: state.innings2.oversSummary,
      fallOfWickets: state.innings2.fallOfWickets,
      isComplete: state.innings2.isComplete,
    },
    topScorer,
    topWicketTaker,
    totalFours: state.innings1.fours + state.innings2.fours,
    totalSixes: state.innings1.sixes + state.innings2.sixes,
    totalExtras: state.innings1.extras.total + state.innings2.extras.total,
    totalDotBalls: state.innings1.dotBalls + state.innings2.dotBalls,
    lastBall: lastBall
      ? {
          seq: lastBall.seq,
          innings: lastBall.innings,
          over: lastBall.over,
          ballInOver: lastBall.ballInOver,
          batter: lastBall.batter,
          bowler: lastBall.bowler,
          totalRuns: lastBall.totalRuns,
          isWicket: Boolean(lastBall.isWicket),
          wicketType: lastBall.wicketType,
          extraType: lastBall.extraType,
          commentary: lastBall.commentary,
        }
      : null,
    lastWicket: lastWicket
      ? {
          innings: lastWicket.innings,
          over: lastWicket.over,
          ballInOver: lastWicket.ballInOver,
          dismissedBatter: lastWicket.dismissedBatter || lastWicket.batter,
          bowler: lastWicket.bowler,
          wicketType: lastWicket.wicketType,
          dismissal: formatDismissal(lastWicket),
        }
      : null,
    totalBallsRecorded: allCycleBalls.length,
  };
}
