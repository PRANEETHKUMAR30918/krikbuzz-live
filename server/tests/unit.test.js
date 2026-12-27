import test from 'node:test';
import { getLineupState, createSimulator } from '../src/simulator.js';
import jwt from 'jsonwebtoken';
import assert from 'node:assert/strict';
import {
  formatOvers,
  maxBowlerLegalBalls,
  calcRunRate,
  computeInningsScorecard,
  computeMatchState,
  formatDismissal,
  formatBallBadge,
  buildMatchFacts,
} from '../src/cricket.js';
import {
  bucketForRuns,
  scorePrediction,
  isOverLocked,
} from '../src/predictions.js';
import { ruleBasedModerate, moderateMessage } from '../src/moderation.js';
import { loadConfig } from '../src/config.js';
import { signToken, createAuthMiddleware } from '../src/auth.js';
import { createPubSub } from '../src/pubsub.js';
import {
  generateRuleCommentary,
  answerQuestionGrounded,
  verifyNumericGrounding,
  validateCommentaryCandidate,
  createAIService,
} from '../src/ai.js';

test('production deployment guards require Redis when requested', () => {
  assert.throws(
    () => loadConfig({ redisRequired: true, redisUrl: '' }),
    /REDIS_REQUIRED=true requires REDIS_URL/
  );
  assert.doesNotThrow(() => loadConfig({ redisRequired: true, redisUrl: 'redis://localhost:6379' }));
});

test('persistent database guard requires DB_PATH inside the mounted data directory', () => {
  assert.throws(
    () => loadConfig({ requirePersistentDb: true, persistentDataDir: '/var/data', dbPath: '/app/data/krikbuzz.db' }),
    /DB_PATH must be located inside PERSISTENT_DATA_DIR/
  );
  assert.doesNotThrow(() => loadConfig({
    requirePersistentDb: true,
    persistentDataDir: '/var/data',
    dbPath: '/var/data/krikbuzz.db',
  }));
  assert.throws(
    () => loadConfig({ requirePersistentDb: true, persistentDataDir: '', dbPath: '/var/data/krikbuzz.db' }),
    /PERSISTENT_DATA_DIR is required/
  );
});

test('runtime refuses DATABASE_URL until the PostgreSQL repository is implemented', () => {
  const previous = process.env.DATABASE_URL;
  process.env.DATABASE_URL = 'postgresql://localhost/krikbuzz';
  try {
    assert.throws(
      () => loadConfig(),
      /DATABASE_URL is not supported by the application runtime yet/
    );
  } finally {
    if (previous === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previous;
  }
});

test('bowler quota is one fifth of innings overs, rounded up', () => {
  assert.equal(maxBowlerLegalBalls(5), 6);
  assert.equal(maxBowlerLegalBalls(6), 12);
  assert.equal(maxBowlerLegalBalls(20), 24);
  assert.equal(maxBowlerLegalBalls(50), 60);
  assert.throws(() => maxBowlerLegalBalls(0), RangeError);
});

test('ball badges retain extras and runs when a wicket falls on an extra delivery', () => {
  assert.equal(formatBallBadge({ isWicket: true, extraType: 'noball', batterRuns: 2, totalRuns: 3 }), '2Nb+W');
  assert.equal(formatBallBadge({ isWicket: true, extraType: 'wide', totalRuns: 2 }), '2Wd+W');
  assert.equal(formatBallBadge({ isWicket: true, extraType: 'bye', totalRuns: 1 }), '1B+W');
  assert.equal(formatBallBadge({ isWicket: true, extraType: null, totalRuns: 0 }), 'W');
});

test('manual simulator refuses to silently reset a completed match cycle', async () => {
  const match = {
    id: 'finished', cycle: 1, maxOvers: 1, status: 'completed',
    teamA: { name: 'A', shortName: 'A', players: ['A1', 'A2'] },
    teamB: { name: 'B', shortName: 'B', players: ['B1', 'B2'] },
  };
  const balls = [];
  for (const innings of [1, 2]) {
    for (let i = 0; i < 10; i++) {
      balls.push({
        id: `i${innings}-${i}`, seq: balls.length + 1, innings,
        over: 1, ballInOver: i + 1, isLegal: true, extraType: null,
        batterRuns: 0, extras: 0, totalRuns: 0, isWicket: true,
        wicketType: 'bowled', dismissedBatter: `${innings}-out-${i}`,
        batter: `${innings}-out-${i}`, nonStriker: `${innings}-ns`, bowler: 'Bowler',
      });
    }
  }
  const db = {
    getMatch: () => match,
    getCycleBalls: () => balls,
    startNewMatchCycle: () => { throw new Error('must not start a cycle implicitly'); },
  };
  const simulator = createSimulator({
    db, wsHub: { broadcast: async () => {} }, aiService: {},
    config: {}, pushService: {}, pubsub: {},
  });
  await assert.rejects(
    simulator.bowlOneBall('finished'),
    (error) => error.message === 'MATCH_CYCLE_COMPLETE'
  );
});

test('strike rotation accounts for completed runs, wides and over changes', () => {
  const battingTeam = { players: ['A', 'B', 'C', 'D'] };
  const bowlingTeam = { players: ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8', 'P9', 'P10', 'P11'] };
  const lineup = (ball, legalBalls) => getLineupState(
    battingTeam,
    bowlingTeam,
    { legalBalls },
    [{ seq: 1, batter: 'A', nonStriker: 'B', bowler: 'P7', ...ball }]
  );

  assert.deepEqual(
    (({ striker, nonStriker }) => [striker, nonStriker])(lineup({ isLegal: true, batterRuns: 1 }, 1)),
    ['B', 'A'],
    'one completed run rotates strike'
  );
  assert.deepEqual(
    (({ striker, nonStriker }) => [striker, nonStriker])(lineup({ isLegal: false, extraType: 'wide', extras: 1 }, 0)),
    ['A', 'B'],
    'the mandatory wide penalty does not rotate strike'
  );
  assert.deepEqual(
    (({ striker, nonStriker }) => [striker, nonStriker])(lineup({ isLegal: false, extraType: 'wide', extras: 2 }, 0)),
    ['B', 'A'],
    'one completed run on a wide rotates strike'
  );
  assert.deepEqual(
    (({ striker, nonStriker }) => [striker, nonStriker])(lineup({ isLegal: true, extraType: 'bye', extras: 1 }, 1)),
    ['B', 'A'],
    'one bye rotates strike'
  );
  assert.deepEqual(
    (({ striker, nonStriker }) => [striker, nonStriker])(lineup({ isLegal: true, batterRuns: 1 }, 6)),
    ['A', 'B'],
    'odd run plus end-of-over change swaps strike twice'
  );
});

test('dismissal labels do not invent an unrecorded catcher or wicketkeeper', () => {
  assert.equal(
    formatDismissal({ wicketType: 'caught', bowler: 'Bowler A' }),
    'c (fielder not recorded) b Bowler A'
  );
  assert.equal(
    formatDismissal({ wicketType: 'stumped', bowler: 'Bowler A' }),
    'st (keeper not recorded) b Bowler A'
  );
  assert.equal(
    formatDismissal({ wicketType: 'hit wicket', bowler: 'Bowler A' }),
    'hit wicket b Bowler A'
  );
  assert.equal(
    formatDismissal({ wicketType: 'run out', bowler: 'Bowler A' }),
    'run out'
  );
});

test('formatOvers counts legal balls only', () => {
  assert.equal(formatOvers(0), '0.0');
  assert.equal(formatOvers(1), '0.1');
  assert.equal(formatOvers(5), '0.5');
  assert.equal(formatOvers(6), '1.0');
  assert.equal(formatOvers(10), '1.4');
  assert.equal(formatOvers(30), '5.0');
});

test('calcRunRate computes exact cricket run rate', () => {
  assert.equal(calcRunRate(0, 0), 0);
  assert.equal(calcRunRate(12, 6), 12);
  assert.equal(calcRunRate(9, 6), 9);
  assert.equal(calcRunRate(10, 4), 15);
});


test('paused match at the innings break correctly reports innings 2 as active', () => {
  const match = {
    id: 'innings-break',
    title: 'IND vs AUS',
    venue: 'Wankhede Stadium',
    format: 'T1',
    maxOvers: 1,
    status: 'paused',
    cycle: 1,
    teamA: { name: 'India', shortName: 'IND' },
    teamB: { name: 'Australia', shortName: 'AUS' },
  };
  const balls = Array.from({ length: 6 }, (_, index) => ({
    seq: index + 1,
    innings: 1,
    over: 1,
    ballInOver: index + 1,
    isLegal: true,
    extraType: null,
    batterRuns: 0,
    extras: 0,
    totalRuns: 0,
    isWicket: false,
    batter: 'Rohit Sharma',
    nonStriker: 'Virat Kohli',
    bowler: 'Mitchell Starc',
  }));

  const state = computeMatchState(match, balls);
  assert.equal(state.innings1.isComplete, true);
  assert.equal(state.innings, 2);
  assert.equal(state.battingTeam.shortName, 'AUS');
  assert.equal(state.bowlingTeam.shortName, 'IND');
});

test('buildMatchFacts assigns bowling figures to the opposing team', () => {
  const match = {
    id: 'team-attribution',
    title: 'IND vs AUS',
    venue: 'Wankhede Stadium',
    format: 'T5',
    maxOvers: 5,
    status: 'live',
    cycle: 1,
    teamA: { name: 'India', shortName: 'IND' },
    teamB: { name: 'Australia', shortName: 'AUS' },
  };
  const balls = [
    {
      seq: 1, innings: 1, over: 1, ballInOver: 1, isLegal: true,
      extraType: null, batterRuns: 0, extras: 0, totalRuns: 0,
      isWicket: false, batter: 'Rohit Sharma', nonStriker: 'Virat Kohli',
      bowler: 'Mitchell Starc',
    },
    {
      seq: 2, innings: 2, over: 1, ballInOver: 1, isLegal: true,
      extraType: null, batterRuns: 0, extras: 0, totalRuns: 0,
      isWicket: true, wicketType: 'bowled', dismissedBatter: 'Travis Head',
      batter: 'Travis Head', nonStriker: 'Steve Smith', bowler: 'Axar Patel',
    },
  ];
  const state = computeMatchState(match, balls);
  const facts = buildMatchFacts(match, state, balls);

  assert.equal(facts.topWicketTaker.name, 'Axar Patel');
  assert.equal(facts.topWicketTaker.team, 'IND');
  const answer = answerQuestionGrounded('Who is the leading wicket-taker?', facts);
  assert.match(answer.answer, /Axar Patel \(IND\)/);
});

test('computeInningsScorecard handles wides, noballs, byes, wickets properly', () => {
  const balls = [
    { seq: 1, innings: 1, over: 1, ballInOver: 1, isLegal: true, extraType: null, batterRuns: 4, extras: 0, totalRuns: 4, isWicket: false, batter: 'Rohit Sharma', nonStriker: 'Virat Kohli', bowler: 'Mitchell Starc' },
    { seq: 2, innings: 1, over: 1, ballInOver: 1, isLegal: false, extraType: 'wide', batterRuns: 0, extras: 1, totalRuns: 1, isWicket: false, batter: 'Rohit Sharma', nonStriker: 'Virat Kohli', bowler: 'Mitchell Starc' },
    { seq: 3, innings: 1, over: 1, ballInOver: 2, isLegal: true, extraType: 'legbye', batterRuns: 0, extras: 2, totalRuns: 2, isWicket: false, batter: 'Rohit Sharma', nonStriker: 'Virat Kohli', bowler: 'Mitchell Starc' },
    { seq: 4, innings: 1, over: 1, ballInOver: 3, isLegal: true, extraType: null, batterRuns: 0, extras: 0, totalRuns: 0, isWicket: true, wicketType: 'bowled', dismissedBatter: 'Rohit Sharma', batter: 'Rohit Sharma', nonStriker: 'Virat Kohli', bowler: 'Mitchell Starc' },
  ];

  const sc = computeInningsScorecard(balls, 5, null);
  assert.equal(sc.runs, 7);
  assert.equal(sc.wickets, 1);
  assert.equal(sc.legalBalls, 3); // wide excluded!
  assert.equal(sc.overs, '0.3');
  assert.equal(sc.runRate, 14);
  assert.equal(sc.extras.wides, 1);
  assert.equal(sc.extras.legbyes, 2);
  assert.equal(sc.extras.total, 3);
  assert.equal(sc.fours, 1);
  // Leg byes are NOT charged to bowler
  assert.equal(sc.bowling[0].runs, 5);
  assert.equal(sc.bowling[0].wickets, 1);
  // Wide is NOT counted as ball faced by batter
  assert.equal(sc.batting[0].balls, 3);
  assert.equal(sc.batting[0].out, true);
});

test('wide stumpings count as bowler wickets while run-outs do not', () => {
  const scorecard = computeInningsScorecard([
    {
      seq: 1, innings: 1, over: 1, ballInOver: 1, isLegal: false,
      extraType: 'wide', batterRuns: 0, extras: 2, totalRuns: 2,
      isWicket: true, wicketType: 'stumped', dismissedBatter: 'Batter A',
      batter: 'Batter A', nonStriker: 'Batter B', bowler: 'Bowler A',
    },
    {
      seq: 2, innings: 1, over: 1, ballInOver: 1, isLegal: false,
      extraType: 'noball', batterRuns: 0, extras: 1, totalRuns: 1,
      isWicket: true, wicketType: 'run out', dismissedBatter: 'Batter B',
      batter: 'Batter A', nonStriker: 'Batter B', bowler: 'Bowler A',
    },
  ], 5, null);

  assert.equal(scorecard.wickets, 2);
  assert.equal(scorecard.extras.wides, 2);
  assert.equal(scorecard.extras.noballs, 1);
  assert.equal(scorecard.bowling[0].wides, 2);
  assert.equal(scorecard.bowling[0].noballs, 1);
  assert.equal(scorecard.bowling[0].wickets, 1);
  assert.equal(scorecard.bowling[0].runs, 3);
  assert.equal(scorecard.batting.find((b) => b.name === 'Batter A').runs, 0);
});

test('bowling figures count all wide runs, not merely wide deliveries', () => {
  const scorecard = computeInningsScorecard([
    {
      seq: 1, innings: 1, over: 1, ballInOver: 1, isLegal: false,
      extraType: 'wide', batterRuns: 0, extras: 3, totalRuns: 3,
      isWicket: false, batter: 'Batter A', nonStriker: 'Batter B', bowler: 'Bowler A',
    },
  ], 5, null);

  assert.equal(scorecard.runs, 3);
  assert.equal(scorecard.extras.wides, 3);
  assert.equal(scorecard.bowling[0].wides, 3);
  assert.equal(scorecard.bowling[0].runs, 3);
  assert.equal(scorecard.bowling[0].legalBalls, 0);
});

test('predictions bucket & scoring rules (10 exact / 3 adjacent / 0 miss)', () => {
  assert.equal(bucketForRuns(0), '0-5');
  assert.equal(bucketForRuns(5), '0-5');
  assert.equal(bucketForRuns(6), '6-10');
  assert.equal(bucketForRuns(10), '6-10');
  assert.equal(bucketForRuns(11), '11+');
  assert.equal(bucketForRuns(24), '11+');

  assert.equal(scorePrediction('0-5', 4).points, 10);
  assert.equal(scorePrediction('0-5', 8).points, 3);
  assert.equal(scorePrediction('0-5', 14).points, 0);

  assert.equal(scorePrediction('6-10', 7).points, 10);
  assert.equal(scorePrediction('6-10', 3).points, 3);
  assert.equal(scorePrediction('6-10', 12).points, 3);

  assert.equal(scorePrediction('11+', 15).points, 10);
  assert.equal(scorePrediction('11+', 9).points, 3);
  assert.equal(scorePrediction('11+', 2).points, 0);
});

test('isOverLocked locks started overs and keeps future overs open', () => {
  const state = {
    innings1: { isComplete: false },
    innings2: { isComplete: false },
  };
  const cycleBalls = [{ innings: 1, over: 1, seq: 1 }];
  assert.equal(isOverLocked({ innings: 1, over: 1, cycleBalls, matchState: state, maxOvers: 5 }).locked, true);
  assert.equal(isOverLocked({ innings: 1, over: 2, cycleBalls, matchState: state, maxOvers: 5 }).locked, false);
});



test('fan chat falls back to deterministic moderation when a configured provider is unavailable or invalid', async () => {
  const unavailable = await moderateMessage('Great shot by the batter!', {
    hasRemoteLLM: true,
    provider: 'test-provider',
    async checkModeration() { throw new Error('provider timeout'); },
  });
  assert.equal(unavailable.allowed, true);
  assert.equal(unavailable.provider, 'rules-fallback');
  assert.equal(unavailable.moderationFallback, true);

  const invalid = await moderateMessage('Great shot by the batter!', {
    hasRemoteLLM: true,
    provider: 'test-provider',
    async checkModeration() { return { allowed: 'yes' }; },
  });
  assert.equal(invalid.allowed, true);
  assert.equal(invalid.provider, 'rules-fallback');
  assert.equal(invalid.moderationFallback, true);

  const abusive = await moderateMessage('you are an idiot', {
    hasRemoteLLM: true,
    provider: 'test-provider',
    async checkModeration() { throw new Error('provider timeout'); },
  });
  assert.equal(abusive.allowed, false);
  assert.equal(abusive.category, 'abuse');
});
test('moderation blocks abuse & obfuscated profanity while allowing friendly banter', () => {
  assert.equal(ruleBasedModerate('What a six by Kohli!!').allowed, true);
  assert.equal(ruleBasedModerate('IND needs to bowl tighter lines here').allowed, true);
  assert.equal(ruleBasedModerate('you are an idiot').allowed, false);
  assert.equal(ruleBasedModerate('f*ck this bowler').allowed, false);
  assert.equal(ruleBasedModerate('kys loser').allowed, false);
});


test('remote AI cannot override deterministic wicket-taker facts', async () => {
  const originalFetch = globalThis.fetch;
  let remoteCalls = 0;
  globalThis.fetch = async () => {
    remoteCalls += 1;
    return new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: 'Axar Patel (AUS) is the leading wicket-taker with 1 wicket for 6 runs.' }] } }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };

  try {
    const service = createAIService({
      aiProvider: 'gemini',
      geminiApiKey: 'test-key',
      geminiModel: 'test-model',
      llmTimeoutMs: 1000,
    });
    const facts = {
      title: 'India vs Australia · Live T5',
      activeInnings: 2,
      totalBallsRecorded: 30,
      topWicketTaker: { name: 'Mitchell Starc', team: 'AUS', wickets: 0, runs: 6, overs: '1.0', economy: 6 },
      innings1: {
        shortName: 'IND', batting: [], bowling: [],
      },
      innings2: {
        shortName: 'AUS', batting: [], bowling: [],
      },
    };

    const answer = await service.askMatch('Who is the leading wicket-taker?', facts);
    assert.match(answer.answer, /No bowler has taken a wicket yet/);
    assert.doesNotMatch(answer.answer, /Axar Patel/);
    assert.equal(answer.provider, 'grounded-local');
    assert.equal(remoteCalls, 0);

    const refused = await service.askMatch('What is the weather forecast?', facts);
    assert.equal(refused.refused, true);
    assert.equal(remoteCalls, 0, 'refused questions must never be sent to the LLM');

    const commentary = await service.generateCommentary(
      { over: 1, ballInOver: 1, batter: 'Test Batter', bowler: 'Test Bowler', batterRuns: 0, extras: 0, totalRuns: 0, extraType: null, isWicket: false },
      { runs: 0, wickets: 0, legalBalls: 1 }
    );
    assert.equal(commentary.aiGenerated, false, 'unsupported model numbers must fall back to grounded commentary');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('AI commentary candidate numeric claims are limited to the current ball data', () => {
  const ball = {
    over: 3, ballInOver: 2, batter: 'Batter One', bowler: 'Bowler One',
    batterRuns: 4, extras: 0, totalRuns: 4, isWicket: false,
  };
  const scorecard = {
    runs: 87, wickets: 2, legalBalls: 14,
    batting: [{ name: 'Batter One' }], bowling: [{ name: 'Bowler One' }],
  };
  assert.equal(validateCommentaryCandidate('Batter One scores four off Bowler One.', ball, scorecard).valid, true);
  assert.equal(validateCommentaryCandidate('Batter One finds the boundary off Bowler One.', ball, scorecard).valid, true);
  assert.equal(validateCommentaryCandidate('Batter One nudges a single off Bowler One.', ball, scorecard).valid, false);
  assert.equal(validateCommentaryCandidate('Batter One collects two runs off Bowler One.', ball, scorecard).valid, false);
  assert.equal(validateCommentaryCandidate('The score moves to 87 for 2.', ball, scorecard).valid, false);
});

test('AI commentary and Q&A stay strictly grounded and refuse out-of-scope questions', () => {
  const comm = generateRuleCommentary(
    { over: 1, ballInOver: 2, batter: 'Virat Kohli', bowler: 'Pat Cummins', batterRuns: 6, extras: 0, totalRuns: 6, extraType: null, isWicket: false },
    { runs: 10, wickets: 0 }
  );
  assert.match(comm, /SIX/);
  assert.match(comm, /Virat Kohli/);
  assert.match(comm, /10\/0/);

  const facts = {
    title: 'IND vs AUS',
    activeInnings: 1,
    totalBallsRecorded: 6,
    target: null,
    resultText: null,
    topScorer: { name: 'Rohit Sharma', team: 'IND', runs: 14, balls: 6, fours: 2, sixes: 1, strikeRate: 233.33, out: false, dismissal: 'not out' },
    topWicketTaker: { name: 'Mitchell Starc', team: 'AUS', wickets: 1, runs: 14, overs: '1.0', economy: 14 },
    totalFours: 2,
    totalSixes: 1,
    totalExtras: 0,
    totalDotBalls: 1,
    innings1: {
      shortName: 'IND', team: 'India', runs: 14, wickets: 0, overs: '1.0', runRate: 14,
      fours: 2, sixes: 1, dotBalls: 1,
      extras: { total: 0, wides: 0, noballs: 0, byes: 0, legbyes: 0 },
      batting: [
        { name: 'Rohit Sharma', runs: 8, balls: 4, fours: 1, sixes: 0, strikeRate: 200, out: false, dismissal: 'not out' },
        { name: 'Yashasvi Jaiswal', runs: 6, balls: 2, fours: 1, sixes: 0, strikeRate: 300, out: false, dismissal: 'not out' },
      ],
      bowling: [{ name: 'Pat Cummins', wickets: 0, runs: 7, overs: '1.0', economy: 7, dots: 1 }],
      oversSummary: [], fallOfWickets: [],
    },
    innings2: { shortName: 'AUS', team: 'Australia', runs: 0, wickets: 0, overs: '0.0', runRate: 0, fours: 0, sixes: 0, dotBalls: 0, extras: { total: 0, wides: 0, noballs: 0, byes: 0, legbyes: 0 }, batting: [], bowling: [], oversSummary: [], fallOfWickets: [] },
    lastBall: { seq: 6, bowler: 'Pat Cummins', commentary: '1.0 DOT ball. Rohit Sharma defends.' },
  };

  const playerContext = answerQuestionGrounded('Who are the current batters and who is bowling?', facts);
  assert.match(playerContext.answer, /Rohit Sharma: 8 \(4\)/);
  assert.match(playerContext.answer, /Yashasvi Jaiswal: 6 \(2\)/);
  assert.match(playerContext.answer, /Pat Cummins/);
  assert.equal(playerContext.refused, false);

  const bowlerContext = answerQuestionGrounded('Pat Cummins bowling figures', facts);
  assert.match(bowlerContext.answer, /Pat Cummins bowling \(AUS\)/);
  assert.equal(bowlerContext.refused, false);

  const latestDelivery = answerQuestionGrounded('What happened on the most recent delivery?', facts);
  assert.match(latestDelivery.answer, /DOT ball/);
  assert.equal(latestDelivery.refused, false);

  const ans = answerQuestionGrounded('Who is the top scorer?', facts);
  assert.match(ans.answer, /Rohit Sharma/);
  assert.match(ans.answer, /14/);
  assert.equal(ans.refused, false);

  const weatherRefusal = answerQuestionGrounded('What is the weather forecast at Wankhede?', facts);
  assert.equal(weatherRefusal.refused, true);

  const speedRefusal = answerQuestionGrounded('What was the ball speed of the last delivery in kmph?', facts);
  assert.equal(speedRefusal.refused, true);

  // Numeric hallucination guardrail
  assert.equal(verifyNumericGrounding('Rohit scored 14 runs off 6 balls.', facts).grounded, true);
  assert.equal(verifyNumericGrounding('Rohit scored 89 runs at 152 kmph.', facts).grounded, false);
});


test('production configuration validates effective values, not only process environment', () => {
  const safeProduction = {
    nodeEnv: 'production',
    jwtSecret: 'production-secret-that-is-long-and-unique-123456',
    adminEmail: 'admin@example.com',
    adminPassword: 'unique-admin-password-123',
    fanEmail: 'fan@example.com',
    fanPassword: 'unique-fan-password-456',
    corsOrigin: 'https://app.example.com',
    geminiApiKey: 'production-test-provider-key',
  };

  assert.doesNotThrow(() => loadConfig(safeProduction));
  assert.throws(
    () => loadConfig({ ...safeProduction, jwtSecret: 'short' }),
    /Unsafe production configuration/
  );
  assert.throws(
    () => loadConfig({ ...safeProduction, corsOrigin: '*' }),
    /Unsafe production configuration/
  );
  assert.throws(
    () => loadConfig({ ...safeProduction, adminPassword: safeProduction.fanPassword }),
    /Unsafe production configuration/
  );
  assert.throws(
    () => loadConfig({ ...safeProduction, adminEmail: 'not-an-email' }),
    /Unsafe production configuration/
  );
  // Production must be configured with Gemini; local fallback remains a
  // runtime resilience path, not a substitute for missing production setup.
  assert.throws(
    () => loadConfig({ ...safeProduction, geminiApiKey: '', aiProvider: 'grounded-local' }),
    /GEMINI_API_KEY/
  );
});

test('configuration selects Gemini and never silently switches to another provider', () => {
  assert.equal(loadConfig({ geminiApiKey: 'test-key' }).aiProvider, 'gemini');
  assert.equal(loadConfig({ geminiApiKey: '', groqApiKey: 'test-key' }).aiProvider, 'grounded-local');
  assert.equal(loadConfig({ geminiApiKey: '', openrouterApiKey: 'test-key' }).aiProvider, 'grounded-local');
});


test('JWT authentication accepts HS256 tokens and rejects unsigned tokens', () => {
  const config = {
    jwtSecret: 'unit-test-secret-that-is-long-enough-for-hmac',
    jwtExpiresIn: '1h',
  };
  const userRow = {
    id: 'user-1',
    email: 'fan@example.com',
    name: 'Test Fan',
    role: 'fan',
    created_at: '2026-01-01T00:00:00.000Z',
  };
  const db = {
    getUserById: (id) => id === userRow.id ? userRow : null,
  };
  const { requireAuth } = createAuthMiddleware({ db, config });
  const validToken = signToken({
    id: userRow.id,
    email: userRow.email,
    name: userRow.name,
    role: userRow.role,
  }, config);

  assert.equal(jwt.decode(validToken, { complete: true }).header.alg, 'HS256');

  function invoke(token) {
    let statusCode = null;
    let nextCalled = false;
    const req = { headers: { authorization: `Bearer ${token}` } };
    const res = {
      status(code) { statusCode = code; return this; },
      json() { return this; },
    };
    requireAuth(req, res, () => { nextCalled = true; });
    return { statusCode, nextCalled };
  }

  assert.deepEqual(invoke(validToken), { statusCode: null, nextCalled: true });
  const unsignedToken = jwt.sign({ sub: userRow.id }, null, { algorithm: 'none' });
  assert.deepEqual(invoke(unsignedToken), { statusCode: 401, nextCalled: false });
});


test('in-memory pub/sub leases serialize a single local simulator owner and release safely', async () => {
  const adapter = await createPubSub({ nodeEnv: 'test', redisUrl: '' });
  try {
    assert.equal(await adapter.acquireLease('test-simulator', 'owner-a', 10000), true);
    assert.equal(await adapter.acquireLease('test-simulator', 'owner-b', 10000), false);
    assert.equal(await adapter.releaseLease('test-simulator', 'owner-b'), false);
    assert.equal(await adapter.acquireLease('test-simulator', 'owner-a', 10000), true);
    assert.equal(await adapter.releaseLease('test-simulator', 'owner-a'), true);
    assert.equal(await adapter.acquireLease('test-simulator', 'owner-b', 10000), true);
  } finally {
    await adapter.close();
  }
});

test('in-memory rate limits isolate authentication and chat namespaces', async () => {
  const adapter = await createPubSub({ nodeEnv: 'test', redisUrl: '' });
  try {
    for (let i = 0; i < 2; i++) {
      assert.equal((await adapter.checkRateLimit('same-ip', { max: 2, windowMs: 10000, namespace: 'auth' })).allowed, true);
    }
    assert.equal((await adapter.checkRateLimit('same-ip', { max: 2, windowMs: 10000, namespace: 'auth' })).allowed, false);
    assert.equal((await adapter.checkRateLimit('same-ip', { max: 2, windowMs: 10000, namespace: 'chat' })).allowed, true);
  } finally {
    await adapter.close();
  }
});

test('production Redis configuration fails closed instead of silently using memory pub/sub', async () => {
  await assert.rejects(
    createPubSub({ nodeEnv: 'production', redisUrl: 'not-a-valid-redis-url' }),
    /Redis was configured but could not be reached in production/
  );
});


test('Redis chat rate limits are atomic and shared across independent app instances', {
  skip: !process.env.REDIS_URL,
}, async () => {
  const a = await createPubSub({ redisUrl: process.env.REDIS_URL, nodeEnv: 'test' });
  const b = await createPubSub({ redisUrl: process.env.REDIS_URL, nodeEnv: 'test' });
  const key = `unit-test:${Date.now()}:${Math.random()}`;
  try {
    for (let i = 0; i < 5; i++) {
      const result = await a.checkRateLimit(key, { max: 5, windowMs: 10000 });
      assert.equal(result.allowed, true);
    }
    const blocked = await b.checkRateLimit(key, { max: 5, windowMs: 10000 });
    assert.equal(blocked.allowed, false);
    assert.ok(blocked.retryAfterSec > 0);
  } finally {
    await Promise.all([a.close(), b.close()]);
  }
});


test('demo simulator interval is bounded to the challenge three-second maximum', () => {
  assert.equal(loadConfig({ simulatorIntervalMs: 2000 }).simulatorIntervalMs, 2000);
  assert.equal(loadConfig({ simulatorIntervalMs: 3000 }).simulatorIntervalMs, 3000);
  assert.throws(
    () => loadConfig({ simulatorIntervalMs: 3001 }),
    /SIMULATOR_INTERVAL_MS must be an integer between 500 and 3000/
  );
  assert.throws(
    () => loadConfig({ simulatorIntervalMs: 499 }),
    /SIMULATOR_INTERVAL_MS must be an integer between 500 and 3000/
  );
});
