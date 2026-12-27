/**
 * Build evaluator-facing match analytics from the authoritative delivery stream.
 * No chart value is estimated: all aggregates are derived from stored deliveries.
 */
export function buildMatchAnalytics(balls = []) {
  const ordered = [...balls].sort((a, b) => Number(a.seq) - Number(b.seq));
  const overs = new Map();
  const worm = [];
  const partnerships = [];
  const scoringDistribution = { dot: 0, one: 0, two: 0, three: 0, four: 0, fivePlus: 0 };
  const boundaries = { fours: 0, sixes: 0, wickets: 0, extras: 0 };
  const inningsTotals = new Map();
  let stand = null;

  for (const ball of ordered) {
    const innings = Number(ball.innings);
    const over = Number(ball.over);
    const overKey = `${innings}-${over}`;
    if (!overs.has(overKey)) {
      overs.set(overKey, { key: overKey, innings, over, runs: 0, wickets: 0, legalBalls: 0, extras: 0 });
    }
    const overRow = overs.get(overKey);
    const totalRuns = Number(ball.totalRuns ?? ball.runs ?? 0);
    const batterRuns = Number(ball.batterRuns ?? 0);
    overRow.runs += totalRuns;
    if (ball.isLegal) overRow.legalBalls += 1;
    if (ball.isWicket) overRow.wickets += 1;
    if (ball.extras || ball.extraType) overRow.extras += Number(ball.extras || 0);

    const total = inningsTotals.get(innings) || { runs: 0, legalBalls: 0 };
    total.runs += totalRuns;
    if (ball.isLegal) total.legalBalls += 1;
    inningsTotals.set(innings, total);
    worm.push({
      seq: Number(ball.seq),
      innings,
      over,
      ballInOver: Number(ball.ballInOver),
      score: total.runs,
      runRate: total.legalBalls ? Number((total.runs / (total.legalBalls / 6)).toFixed(2)) : 0,
    });

    if (totalRuns === 0) scoringDistribution.dot += 1;
    else if (totalRuns === 1) scoringDistribution.one += 1;
    else if (totalRuns === 2) scoringDistribution.two += 1;
    else if (totalRuns === 3) scoringDistribution.three += 1;
    else if (totalRuns === 4) scoringDistribution.four += 1;
    else scoringDistribution.fivePlus += 1;

    if (batterRuns === 4) boundaries.fours += 1;
    if (batterRuns === 6) boundaries.sixes += 1;
    if (ball.isWicket) boundaries.wickets += 1;
    if (ball.extras || ball.extraType) boundaries.extras += Number(ball.extras || 0);

    if (!stand || stand.innings !== innings) {
      if (stand && stand.balls > 0) partnerships.push({ ...stand, batterNames: [...stand.batterNames] });
      stand = { key: `stand-${innings}-${ball.seq}`, innings, batterNames: new Set(), runs: 0, balls: 0, wickets: 0, startSeq: Number(ball.seq), endSeq: Number(ball.seq) };
    }
    [ball.batter, ball.nonStriker].filter(Boolean).forEach((name) => stand.batterNames.add(name));
    stand.runs += totalRuns;
    if (ball.isLegal) stand.balls += 1;
    stand.endSeq = Number(ball.seq);
    if (ball.isWicket) {
      stand.wickets += 1;
      partnerships.push({ ...stand, batterNames: [...stand.batterNames] });
      stand = null;
    }
  }
  if (stand && stand.balls > 0) partnerships.push({ ...stand, batterNames: [...stand.batterNames] });

  const overRows = [...overs.values()].sort((a, b) => a.innings - b.innings || a.over - b.over);
  const runRateByOver = [];
  const perInnings = new Map();
  for (const row of overRows) {
    const total = perInnings.get(row.innings) || { runs: 0, legalBalls: 0 };
    total.runs += row.runs;
    total.legalBalls += row.legalBalls;
    perInnings.set(row.innings, total);
    runRateByOver.push({
      innings: row.innings,
      over: row.over,
      runs: total.runs,
      legalBalls: total.legalBalls,
      runRate: total.legalBalls ? Number((total.runs / (total.legalBalls / 6)).toFixed(2)) : 0,
    });
  }

  // Per-player aggregates are derived only from recorded deliveries in this cycle.
  const batters = new Map();
  const bowlers = new Map();
  const bowlingOvers = new Map();
  for (const ball of ordered) {
    const batterName = String(ball.batter || '').trim();
    const bowlerName = String(ball.bowler || '').trim();
    const batterRuns = Number(ball.batterRuns || 0);
    const totalRuns = Number(ball.totalRuns ?? ball.runs ?? 0);
    const extras = Number(ball.extras || 0);
    const extraType = String(ball.extraType || '').toLowerCase();
    if (batterName) {
      const row = batters.get(batterName) || { name: batterName, runs: 0, ballsFaced: 0, fours: 0, sixes: 0, dismissals: 0 };
      row.runs += batterRuns;
      if (extraType !== 'wide') row.ballsFaced += 1;
      if (batterRuns === 4) row.fours += 1;
      if (batterRuns === 6) row.sixes += 1;
      if (ball.isWicket && String(ball.dismissedBatter || '') === batterName) row.dismissals += 1;
      batters.set(batterName, row);
    }
    if (bowlerName) {
      const row = bowlers.get(bowlerName) || { name: bowlerName, runsConceded: 0, legalBalls: 0, wickets: 0, dotBalls: 0, boundaries: 0 };
      const isBye = extraType === 'bye' || extraType === 'legbye' || extraType === 'leg-bye';
      row.runsConceded += isBye ? Math.max(0, totalRuns - extras) : totalRuns;
      if (ball.isLegal) row.legalBalls += 1;
      if (ball.isWicket && !['run out', 'run-out', 'retired hurt', 'obstructing the field'].includes(String(ball.wicketType || '').toLowerCase())) row.wickets += 1;
      if (totalRuns === 0) row.dotBalls += 1;
      if (batterRuns === 4 || batterRuns === 6) row.boundaries += 1;
      bowlers.set(bowlerName, row);
      const overKey = `${bowlerName}|${ball.innings}|${ball.over}`;
      if (!bowlingOvers.has(overKey)) bowlingOvers.set(overKey, { bowler: bowlerName, innings: Number(ball.innings), over: Number(ball.over), runs: 0, legalBalls: 0, wickets: 0 });
      const overRow = bowlingOvers.get(overKey);
      overRow.runs += isBye ? Math.max(0, totalRuns - extras) : totalRuns;
      if (ball.isLegal) overRow.legalBalls += 1;
      if (ball.isWicket && !['run out', 'run-out', 'retired hurt', 'obstructing the field'].includes(String(ball.wicketType || '').toLowerCase())) overRow.wickets += 1;
    }
  }
  const playerProfiles = [...batters.values()].map((row) => ({
    ...row,
    strikeRate: row.ballsFaced ? Number((row.runs * 100 / row.ballsFaced).toFixed(2)) : 0,
  })).sort((a, b) => b.runs - a.runs || a.name.localeCompare(b.name));
  const bowlingAnalysis = [...bowlers.values()].map((row) => ({
    ...row,
    economy: row.legalBalls ? Number((row.runsConceded * 6 / row.legalBalls).toFixed(2)) : 0,
    dotBallPercentage: ordered.filter((ball) => ball.bowler === row.name).length
      ? Number((row.dotBalls * 100 / ordered.filter((ball) => ball.bowler === row.name).length).toFixed(1)) : 0,
  })).sort((a, b) => b.wickets - a.wickets || a.economy - b.economy);
  const bowlingByOver = [...bowlingOvers.values()].map((row) => ({
    ...row,
    economy: row.legalBalls ? Number((row.runs * 6 / row.legalBalls).toFixed(2)) : 0,
  })).sort((a, b) => a.innings - b.innings || a.over - b.over || a.bowler.localeCompare(b.bowler));

  // The current delivery schema has no shot/landing coordinates. Never draw
  // a fabricated wagon wheel or pitch map from runs alone.
  const wagonWheel = { available: false, reason: 'Shot coordinates are not captured by the scorer yet.' };

  return {
    playerProfiles,
    bowlingAnalysis,
    bowlingByOver,
    wagonWheel,
    overs: overRows,
    worm,
    partnerships,
    scoringDistribution,
    boundaries,
    runRateByOver,
    deliveryCount: ordered.length,
    source: 'stored-ball-by-ball',
  };
}

/**
 * Limited-overs net run rate. An all-out innings is charged the full
 * scheduled quota, while a successful chase uses the balls actually faced.
 */
export function calculateNetRunRate({
  runsScored = 0,
  ballsFaced = 0,
  runsConceded = 0,
  ballsBowled = 0,
} = {}) {
  const values = [runsScored, ballsFaced, runsConceded, ballsBowled].map(Number);
  if (values.some((value) => !Number.isFinite(value) || value < 0)) {
    throw new RangeError('Net run rate inputs must be finite, non-negative numbers');
  }
  if (values[1] === 0 || values[3] === 0) return 0;
  const rateFor = values[0] / (values[1] / 6);
  const rateAgainst = values[2] / (values[3] / 6);
  return Number((rateFor - rateAgainst).toFixed(3));
}
