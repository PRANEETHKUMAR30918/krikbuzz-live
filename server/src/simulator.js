// Realistic cricket ball simulator driving the always-live `demo` match
// (and supporting admin-triggered deliveries on any match).

import { computeMatchState, formatOvers } from './cricket.js';
import { generateRuleCommentary } from './ai.js';
import { settleOverPredictions } from './predictions.js';

const WICKET_TYPES = ['caught', 'bowled', 'lbw', 'stumped', 'run out', 'hit wicket'];

function weightedPick(entries) {
  const total = entries.reduce((sum, [, w]) => sum + w, 0);
  let r = Math.random() * total;
  for (const [val, w] of entries) {
    r -= w;
    if (r <= 0) return val;
  }
  return entries[0][0];
}

export function getLineupState(battingTeam, bowlingTeam, activeScorecard, inningsBalls) {
  const batters = battingTeam.players;
  const bowlers = bowlingTeam.players;

  // Bowlers rotate from last 5 specialist bowlers in lineup
  const bowlingUnit = bowlers.slice(6);
  const currentOverIndex = Math.floor(activeScorecard.legalBalls / 6);
  const bowler = bowlingUnit[currentOverIndex % bowlingUnit.length];

  if (inningsBalls.length === 0) {
    return {
      striker: batters[0],
      nonStriker: batters[1],
      bowler,
    };
  }

  // Reconstruct striker/non-striker cleanly from last ball in innings
  const last = inningsBalls[inningsBalls.length - 1];
  const dismissedSet = new Set(
    inningsBalls
      .filter((b) => b.isWicket)
      .map((b) => b.dismissedBatter || b.batter)
  );

  let striker = last.batter;
  let nonStriker = last.nonStriker;

  // Replace dismissed batter with next batter from lineup
  const nextBatter = batters.find(
    (name) => !dismissedSet.has(name) && name !== striker && name !== nonStriker
  );
  if (last.isWicket && nextBatter) {
    const outName = last.dismissedBatter || last.batter;
    if (outName === striker) striker = nextBatter;
    else if (outName === nonStriker) nonStriker = nextBatter;
  }

  // Odd runs rotate strike (for non-wide: batter runs; for wide/bye/legbye: running)
  const oddRunSwap =
    last.extraType === 'wide'
      ? (last.extras - 1) % 2 === 1
      : last.extraType === 'bye' || last.extraType === 'legbye'
        ? last.extras % 2 === 1
        : last.batterRuns % 2 === 1;

  if (oddRunSwap) {
    [striker, nonStriker] = [nonStriker, striker];
  }

  // End-of-over swap (when previous ball completed the over)
  const justCompletedOver = last.isLegal && activeScorecard.legalBalls > 0 && activeScorecard.legalBalls % 6 === 0;
  if (justCompletedOver) {
    [striker, nonStriker] = [nonStriker, striker];
  }

  return { striker, nonStriker, bowler };
}

function rollDelivery(overrides = {}) {
  if (overrides && (overrides.runs !== undefined || overrides.isWicket || overrides.extraType)) {
    const extraType = overrides.extraType || null;
    const isWicket = Boolean(overrides.isWicket);
    if (extraType === 'wide') {
      const extraRuns = Number(overrides.runs ?? 1);
      return {
        isLegal: false,
        extraType: 'wide',
        batterRuns: 0,
        extras: Math.max(1, extraRuns),
        totalRuns: Math.max(1, extraRuns),
        isWicket,
        wicketType: isWicket ? overrides.wicketType || 'run out' : null,
      };
    }
    if (extraType === 'noball') {
      const batRuns = Number(overrides.runs ?? 0);
      return {
        isLegal: false,
        extraType: 'noball',
        batterRuns: batRuns,
        extras: 1,
        totalRuns: batRuns + 1,
        isWicket,
        wicketType: isWicket ? overrides.wicketType || 'run out' : null,
      };
    }
    if (extraType === 'bye' || extraType === 'legbye') {
      const byeRuns = Number(overrides.runs ?? 1);
      return {
        isLegal: true,
        extraType,
        batterRuns: 0,
        extras: Math.max(1, byeRuns),
        totalRuns: Math.max(1, byeRuns),
        isWicket,
        wicketType: isWicket ? overrides.wicketType || 'run out' : null,
      };
    }
    const batRuns = isWicket ? 0 : Math.max(0, Number(overrides.runs ?? 0));
    return {
      isLegal: true,
      extraType: null,
      batterRuns: batRuns,
      extras: 0,
      totalRuns: batRuns,
      isWicket,
      wicketType: isWicket ? overrides.wicketType || 'caught' : null,
    };
  }

  const outcome = weightedPick([
    ['0', 22],
    ['1', 30],
    ['2', 12],
    ['3', 2],
    ['4', 14],
    ['6', 8],
    ['W', 5],
    ['wide', 4],
    ['noball', 1],
    ['legbye', 2],
  ]);

  switch (outcome) {
    case '0':
    case '1':
    case '2':
    case '3':
    case '4':
    case '6': {
      const r = Number(outcome);
      return {
        isLegal: true,
        extraType: null,
        batterRuns: r,
        extras: 0,
        totalRuns: r,
        isWicket: false,
        wicketType: null,
      };
    }
    case 'W': {
      const wt = WICKET_TYPES[Math.floor(Math.random() * WICKET_TYPES.length)];
      return {
        isLegal: true,
        extraType: null,
        batterRuns: 0,
        extras: 0,
        totalRuns: 0,
        isWicket: true,
        wicketType: wt,
      };
    }
    case 'wide': {
      const total = Math.random() < 0.15 ? 2 : 1;
      return {
        isLegal: false,
        extraType: 'wide',
        batterRuns: 0,
        extras: total,
        totalRuns: total,
        isWicket: false,
        wicketType: null,
      };
    }
    case 'noball': {
      const batRuns = weightedPick([
        [0, 40],
        [1, 30],
        [4, 20],
        [6, 10],
      ]);
      return {
        isLegal: false,
        extraType: 'noball',
        batterRuns: batRuns,
        extras: 1,
        totalRuns: batRuns + 1,
        isWicket: false,
        wicketType: null,
      };
    }
    case 'legbye': {
      const r = Math.random() < 0.25 ? 2 : 1;
      return {
        isLegal: true,
        extraType: 'legbye',
        batterRuns: 0,
        extras: r,
        totalRuns: r,
        isWicket: false,
        wicketType: null,
      };
    }
    default:
      return {
        isLegal: true,
        extraType: null,
        batterRuns: 1,
        extras: 0,
        totalRuns: 1,
        isWicket: false,
        wicketType: null,
      };
  }
}

export function createSimulator({ db, wsHub, aiService, config, pushService, pubsub }) {
  let demoTimer = null;
  let ticking = false;
  const leaseOwner = `${pubsub?.instanceId || 'local'}:${process.pid}`;

  async function bowlOneBall(matchId, overrides = {}, { autoLoopDemo = false } = {}) {
    let match = db.getMatch(matchId);
    if (!match) {
      throw new Error(`Match not found: ${matchId}`);
    }

    let cycleBalls = db.getCycleBalls(matchId, match.cycle);
    let state = computeMatchState(match, cycleBalls);

    // If match cycle is complete, loop to next cycle (keeping seq strictly increasing!)
    if (state.innings2.isComplete) {
      if (!autoLoopDemo) {
        throw new Error('MATCH_CYCLE_COMPLETE');
      }
      if (autoLoopDemo) {
        match = db.startNewMatchCycle(matchId);
        cycleBalls = [];
        state = computeMatchState(match, cycleBalls);
        await wsHub.broadcast({
          type: 'cycle_reset',
          matchId,
          cycle: match.cycle,
          match: { ...match, ...state },
        });
      } else {
        match = db.startNewMatchCycle(matchId);
        cycleBalls = [];
        state = computeMatchState(match, cycleBalls);
      }
    }

    const activeInnings = state.innings;
    const inningsBalls = cycleBalls.filter((b) => b.innings === activeInnings);
    const activeScorecard = activeInnings === 2 ? state.innings2 : state.innings1;
    const lineup = getLineupState(
      state.battingTeam,
      state.bowlingTeam,
      activeScorecard,
      inningsBalls
    );
    const striker = overrides.batter || lineup.striker;
    const nonStriker = overrides.nonStriker || lineup.nonStriker;
    const bowler = overrides.bowler || lineup.bowler;

    const delivery = rollDelivery(overrides);
    const overNumber = Math.floor(activeScorecard.legalBalls / 6) + 1;
    const legalInThisOver = activeScorecard.legalBalls % 6;
    const ballInOver = delivery.isLegal ? legalInThisOver + 1 : legalInThisOver;

    // Preview scorecard for crisp instant rule-based commentary
    const previewScore = {
      runs: activeScorecard.runs + delivery.totalRuns,
      wickets: activeScorecard.wickets + (delivery.isWicket ? 1 : 0),
      legalBalls: activeScorecard.legalBalls + (delivery.isLegal ? 1 : 0),
    };
    const previewBall = {
      over: overNumber,
      ballInOver: Math.max(1, ballInOver),
      batter: striker,
      bowler,
      ...delivery,
      dismissedBatter: delivery.isWicket ? (overrides.dismissedBatter || striker) : null,
    };

    const instantCommentary = generateRuleCommentary(previewBall, previewScore);

    // Persist ball atomically with strictly increasing seq
    const savedBall = db.insertBall({
      matchId,
      cycle: match.cycle,
      innings: activeInnings,
      over: overNumber,
      ballInOver: Math.max(1, ballInOver),
      isLegal: delivery.isLegal,
      extraType: delivery.extraType,
      batterRuns: delivery.batterRuns,
      extras: delivery.extras,
      totalRuns: delivery.totalRuns,
      isWicket: delivery.isWicket,
      wicketType: delivery.wicketType,
      dismissedBatter: delivery.isWicket ? (overrides.dismissedBatter || striker) : null,
      shotAngle: overrides.shotAngle ?? null,
      shotDistance: overrides.shotDistance ?? null,
      pitchX: overrides.pitchX ?? null,
      pitchY: overrides.pitchY ?? null,
      batter: striker,
      nonStriker,
      bowler,
      commentary: instantCommentary,
      aiGenerated: false,
    });

    // Recompute authoritative match state from persisted balls
    const updatedMatch = db.getMatch(matchId);
    const updatedCycleBalls = db.getCycleBalls(matchId, updatedMatch.cycle);
    const updatedState = computeMatchState(updatedMatch, updatedCycleBalls);
    const updatedInningsSc =
      activeInnings === 2 ? updatedState.innings2 : updatedState.innings1;

    // Broadcast ball IMMEDIATELY (never blocked on LLM latency — M3 & M6a!)
    const ballEvent = {
      type: 'ball',
      ...savedBall,
      scorecard: {
        innings: activeInnings,
        runs: updatedInningsSc.runs,
        wickets: updatedInningsSc.wickets,
        overs: updatedInningsSc.overs,
        runRate: updatedInningsSc.runRate,
        target: updatedState.target,
        battingTeam: updatedState.battingTeam.shortName,
        bowlingTeam: updatedState.bowlingTeam.shortName,
        resultText: updatedState.resultText,
        currentBatters: updatedInningsSc.currentBatters,
        currentBowler: updatedInningsSc.currentBowler,
        recentBalls: updatedInningsSc.recentBalls,
      },
      matchState: updatedState,
      replay: false,
    };
    await wsHub.broadcast(ballEvent);
    if (savedBall.isWicket && pushService?.enabled) {
      void pushService.notifyWicket({
        matchId,
        matchTitle: updatedMatch.title,
        ball: savedBall,
      }).catch((error) => {
        console.warn('[Web Push] Wicket notification delivery failed:', error.message);
      });
    }

    // Check if an over completed (or innings ended) -> settle predictions (M4)!
    const overRecord = updatedInningsSc.oversSummary.find((o) => o.over === overNumber);
    const overJustFinished =
      overRecord && (overRecord.completed || updatedInningsSc.isComplete);
    if (overJustFinished) {
      db.saveMatchSnapshot({
        matchId,
        cycle: updatedMatch.cycle,
        seq: savedBall.seq,
        innings: activeInnings,
        state: updatedState,
      });
      const settled = settleOverPredictions({
        db,
        matchId,
        cycle: updatedMatch.cycle,
        innings: activeInnings,
        over: overNumber,
        actualRuns: overRecord.runs,
      });
      if (settled.length > 0) {
        await wsHub.broadcast({
          type: 'leaderboard',
          matchId,
          leaderboard: db.getLeaderboard(matchId),
          settled,
        });
      }
    }

    // Check if an innings just finished -> generate AI innings summary with 3 highlights (G2)!
    if (updatedInningsSc.isComplete && !activeScorecard.isComplete) {
      const teamName =
        activeInnings === 1 ? updatedMatch.teamA.name : updatedMatch.teamB.name;
      // Fire asynchronously so ball broadcast isn't delayed
      (async () => {
        try {
          const sumData = await aiService.generateInningsSummary(
            teamName,
            updatedInningsSc,
            updatedMatch.maxOvers
          );
          const savedSummary = db.saveInningsSummary({
            matchId,
            cycle: updatedMatch.cycle,
            innings: activeInnings,
            teamName,
            scoreLine: sumData.scoreLine,
            summary: sumData.summary,
            highlights: sumData.highlights,
          });
          await wsHub.broadcast({
            type: 'innings_summary',
            matchId,
            inningsSummary: savedSummary,
          });
        } catch (err) {
          console.error('[Innings Summary Error]', err.message);
        }
      })();
    }

    // Non-blocking remote LLM commentary upgrade (M6a)
    if (aiService.hasRemoteLLM) {
      (async () => {
        try {
          const { commentary, aiGenerated } = await aiService.generateCommentary(
            savedBall,
            updatedInningsSc
          );
          if (aiGenerated && commentary) {
            db.updateBallCommentary(savedBall.id, commentary, true);
            await wsHub.broadcast({
              type: 'commentary_update',
              matchId,
              ballId: savedBall.id,
              seq: savedBall.seq,
              commentary,
              aiGenerated: true,
            });
          }
        } catch {
          // Safe ignore — instant rule commentary already live
        }
      })();
    }

    return {
      ball: savedBall,
      match: { ...updatedMatch, ...updatedState },
      overs: formatOvers(updatedInningsSc.legalBalls),
    };
  }

  async function tickDemo() {
    if (ticking) return;
    ticking = true;
    try {
      const demo = db.getMatch('demo');
      if (!demo || demo.status !== 'live') return;

      const cycleBalls = db.getCycleBalls('demo', demo.cycle);
      const state = computeMatchState(demo, cycleBalls);

      // bowlOneBall starts the next cycle immediately when the previous chase is
      // complete. Do not add a multi-tick cooldown here: the challenge requires
      // the always-live demo to keep producing a delivery at the configured cadence.
      await bowlOneBall('demo', {}, { autoLoopDemo: true });
    } catch (err) {
      console.error('[Simulator Error]', err.message);
    } finally {
      ticking = false;
    }
  }

  async function tickDemoWithLease(ttlMs) {
    try {
      if (pubsub?.acquireLease) {
        const acquired = await pubsub.acquireLease('demo-simulator', leaseOwner, ttlMs);
        if (!acquired) return;
      }
      await tickDemo();
    } catch (err) {
      console.error('[Simulator Lease Error]', err.message);
    }
  }

  function startDemoLoop() {
    if (!config.simulatorEnabled || demoTimer) return;
    const intervalMs = Math.max(500, config.simulatorIntervalMs);
    const leaseTtlMs = Math.max(10000, intervalMs * 4);
    // Redis elects one simulator leader; the lease expires automatically after a crash.
    void tickDemoWithLease(leaseTtlMs);
    demoTimer = setInterval(() => {
      void tickDemoWithLease(leaseTtlMs);
    }, intervalMs);
    demoTimer.unref?.();
    console.log(`[Simulator] Demo simulator election enabled (interval=${intervalMs}ms, lease=${leaseTtlMs}ms)`);
  }

  function stopDemoLoop() {
    if (demoTimer) {
      clearInterval(demoTimer);
      demoTimer = null;
    }
    if (pubsub?.releaseLease) {
      void pubsub.releaseLease('demo-simulator', leaseOwner).catch((err) => {
        console.error('[Simulator Lease Release Error]', err.message);
      });
    }
  }

  return {
    bowlOneBall,
    startDemoLoop,
    stopDemoLoop,
    isRunning: () => Boolean(demoTimer),
  };
}
