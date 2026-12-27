import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import WebSocket from 'ws';
import { startServer } from '../src/index.js';
import { createWsHub } from '../src/wsHub.js';
import { createPubSub } from '../src/pubsub.js';
import { signToken } from '../src/auth.js';

let ctx;

async function req(path, { method = 'GET', body, token } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${ctx.baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data, headers: res.headers };
}

function connectWs(query = '') {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`${ctx.wsUrl}${query}`);
    const messages = [];
    ws.on('message', (raw) => {
      try {
        messages.push({ msg: JSON.parse(raw.toString()), at: Date.now() });
      } catch {
        // ignore
      }
    });
    ws.on('open', () => resolve({ ws, messages }));
    ws.on('error', reject);
  });
}

function rejectWs(query = '') {
  return new Promise((resolve, reject) => {
    const url = new URL(ctx.wsUrl);
    url.searchParams.set('matchId', 'demo');
    for (const [key, value] of new URLSearchParams(query.replace(/^&/, ''))) {
      url.searchParams.append(key, value);
    }
    const ws = new WebSocket(url.toString());
    const timeout = setTimeout(() => {
      ws.terminate();
      reject(new Error('WebSocket upgrade was not rejected'));
    }, 1500);
    ws.on('unexpected-response', (_request, response) => {
      clearTimeout(timeout);
      response.resume();
      resolve(response.statusCode);
    });
    ws.on('open', () => {
      clearTimeout(timeout);
      ws.close();
      reject(new Error('WebSocket upgrade unexpectedly succeeded'));
    });
    ws.on('error', (error) => {
      clearTimeout(timeout);
      reject(error);
    });
  });
}

test.before(async () => {
  ctx = await startServer({
    port: 0,
    dbPath: ':memory:',
    simulatorEnabled: false,
    redisUrl: '',
    geminiApiKey: '',
    groqApiKey: '',
    openrouterApiKey: '',
    openaiApiKey: '',
  });
});

test.after(async () => {
  await ctx.close();
});

test('contract: GET /api/health returns { status: "ok" }', async () => {
  const { status, data } = await req('/api/health');
  assert.equal(status, 200);
  assert.deepEqual(data, { status: 'ok' });
});

test('tournaments: public discovery and admin-only tournament and fixture management', async () => {
  const publicList = await req('/api/tournaments');
  assert.equal(publicList.status, 200);
  assert.deepEqual(publicList.data.tournaments, []);

  const fan = await req('/api/auth/signup', {
    method: 'POST',
    body: { email: 'tournament-fan@test.com', password: 'password123', name: 'Tournament Fan' },
  });
  const fanCreate = await req('/api/tournaments', {
    method: 'POST',
    token: fan.data.token,
    body: { name: 'Test Premier League', format: 'T20' },
  });
  assert.equal(fanCreate.status, 403);

  const admin = await req('/api/auth/login', {
    method: 'POST',
    body: { email: ctx.config.adminEmail, password: ctx.config.adminPassword },
  });
  assert.equal(admin.status, 200);
  const invalidTournament = await req('/api/tournaments', {
    method: 'POST',
    token: admin.data.token,
    body: { name: 'X', format: 'T20' },
  });
  assert.equal(invalidTournament.status, 400);

  const created = await req('/api/tournaments', {
    method: 'POST',
    token: admin.data.token,
    body: { name: 'Test Premier League', format: 'T20', season: '2027', organizer: 'Krikbuzz' },
  });
  assert.equal(created.status, 201);
  const tournamentId = created.data.tournament.id;
  assert.equal(created.data.tournament.status, 'upcoming');

  const invalidFixture = await req(`/api/tournaments/${tournamentId}/fixtures`, {
    method: 'POST',
    token: admin.data.token,
    body: { teamA: { name: 'India', shortName: 'IND' }, teamB: { name: 'India', shortName: 'IND' } },
  });
  assert.equal(invalidFixture.status, 400);

  const fixture = await req(`/api/tournaments/${tournamentId}/fixtures`, {
    method: 'POST',
    token: admin.data.token,
    body: {
      teamA: { name: 'India', shortName: 'IND' },
      teamB: { name: 'Australia', shortName: 'AUS' },
      venue: 'Example Ground',
      scheduledAt: '2027-01-15T10:00:00.000Z',
    },
  });
  assert.equal(fixture.status, 201);
  assert.equal(fixture.data.fixture.status, 'scheduled');

  const fanLinkDenied = await req(`/api/fixtures/${fixture.data.fixture.id}/match`, {
    method: 'PATCH',
    token: fan.data.token,
    body: { matchId: 'demo' },
  });
  assert.equal(fanLinkDenied.status, 403);

  const availableMatches = await req('/api/matches');
  const fixtureCodes = ['AUS', 'IND'];
  const matchingMatch = availableMatches.data.matches.find((item) =>
    [item.teamA.shortName, item.teamB.shortName].sort().join('|') === fixtureCodes.join('|')
  );
  assert.ok(matchingMatch, 'a matching India vs Australia match should be available');

  const mismatchedMatch = availableMatches.data.matches.find((item) =>
    [item.teamA.shortName, item.teamB.shortName].sort().join('|') !== fixtureCodes.join('|')
  );
  if (mismatchedMatch) {
    const mismatch = await req(`/api/fixtures/${fixture.data.fixture.id}/match`, {
      method: 'PATCH',
      token: admin.data.token,
      body: { matchId: mismatchedMatch.id },
    });
    assert.equal(mismatch.status, 409);
  }

  const linked = await req(`/api/fixtures/${fixture.data.fixture.id}/match`, {
    method: 'PATCH',
    token: admin.data.token,
    body: { matchId: matchingMatch.id },
  });
  assert.equal(linked.status, 200);
  assert.equal(linked.data.fixture.matchId, matchingMatch.id);

  const duplicateFixture = await req(`/api/tournaments/${tournamentId}/fixtures`, {
    method: 'POST',
    token: admin.data.token,
    body: {
      teamA: { name: 'India', shortName: 'IND' },
      teamB: { name: 'Australia', shortName: 'AUS' },
      venue: 'Second Ground',
    },
  });
  assert.equal(duplicateFixture.status, 201);
  const duplicateLink = await req(`/api/fixtures/${duplicateFixture.data.fixture.id}/match`, {
    method: 'PATCH',
    token: admin.data.token,
    body: { matchId: matchingMatch.id },
  });
  assert.equal(duplicateLink.status, 409);
  assert.match(duplicateLink.data.error, /already linked to another fixture/);

  const fixtures = await req(`/api/tournaments/${tournamentId}/fixtures`);
  assert.equal(fixtures.status, 200);
  assert.equal(fixtures.data.fixtures.length, 2);
  assert.equal(fixtures.data.fixtures[0].teamB.shortName, 'AUS');
  assert.equal(fixtures.data.fixtures[0].matchId, matchingMatch.id);

  const initialStandings = await req(`/api/tournaments/${tournamentId}/standings`);
  assert.equal(initialStandings.status, 200);
  assert.equal(initialStandings.data.standings.length, 2);
  assert.ok(initialStandings.data.standings.every((row) => row.matchesPlayed === 0 && row.points === 0 && row.netRunRate === 0));
  assert.equal(initialStandings.data.pointsSystem.win, 2);
  assert.match(initialStandings.data.note, /all-out innings count as the full scheduled overs quota/);

  const updatedFixture = await req(`/api/fixtures/${fixture.data.fixture.id}/status`, {
    method: 'PATCH',
    token: admin.data.token,
    body: { status: 'live' },
  });
  assert.equal(updatedFixture.status, 200);
  assert.equal(updatedFixture.data.fixture.status, 'live');

  const abandonedFixture = await req(`/api/fixtures/${fixture.data.fixture.id}/status`, {
    method: 'PATCH',
    token: admin.data.token,
    body: { status: 'abandoned' },
  });
  assert.equal(abandonedFixture.status, 200);
  const abandonedStandings = await req(`/api/tournaments/${tournamentId}/standings`);
  assert.equal(abandonedStandings.status, 200);
  assert.ok(abandonedStandings.data.standings.every((row) =>
    row.matchesPlayed === 1 && row.noResults === 1 && row.points === 1
  ), 'an abandoned fixture counts as played and awards one point to each team');

  const updatedTournament = await req(`/api/tournaments/${tournamentId}/status`, {
    method: 'PATCH',
    token: admin.data.token,
    body: { status: 'ongoing' },
  });
  assert.equal(updatedTournament.status, 200);
  assert.equal(updatedTournament.data.tournament.status, 'ongoing');
});

test('security: operations telemetry is admin-only and reports realtime counters', async () => {
  const denied = await req('/api/admin/operations');
  assert.equal(denied.status, 401);

  const fanSignup = await req('/api/auth/signup', {
    method: 'POST',
    body: { email: 'ops-fan@test.com', password: 'password123', name: 'Ops Fan' },
  });
  assert.equal(fanSignup.status, 201);
  const fanDenied = await req('/api/admin/operations', { token: fanSignup.data.token });
  assert.equal(fanDenied.status, 403);

  const adminLogin = await req('/api/auth/login', {
    method: 'POST',
    body: { email: ctx.config.adminEmail, password: ctx.config.adminPassword },
  });
  assert.equal(adminLogin.status, 200);
  const result = await req('/api/admin/operations', { token: adminLogin.data.token });
  assert.equal(result.status, 200);
  assert.equal(result.data.pubsub.mode, 'memory');
  assert.equal(typeof result.data.realtime.connectedClients, 'number');
  assert.equal(typeof result.data.realtime.ballBroadcasts, 'number');
  assert.equal(typeof result.data.runtime.memory.rssBytes, 'number');
  assert.equal(typeof result.data.ai.provider, 'string');
  assert.equal(typeof result.data.ai.remoteEnabled, 'boolean');
  assert.equal(typeof result.data.ai.metrics.remoteRequests, 'number');
  assert.equal(typeof result.data.ai.metrics.commentaryFallbacks, 'number');
  assert.equal(typeof result.data.ai.metrics.askRefusals, 'number');
  assert.equal(result.data.push.enabled, false);
  assert.equal(typeof result.data.push.metrics.attempts, 'number');
  assert.equal(typeof result.data.push.metrics.delivered, 'number');
  assert.equal(result.data.scaling.multiInstanceReady, false);
});

test('security: Web Push subscription routes require authentication and safe configuration', async () => {
  const publicKey = await req('/api/push/public-key');
  assert.equal(publicKey.status, 200);
  assert.equal(publicKey.data.enabled, false);
  assert.equal(publicKey.data.publicKey, null);

  const unauthenticated = await req('/api/push/subscribe', {
    method: 'POST',
    body: { matchId: 'demo', subscription: {} },
  });
  assert.equal(unauthenticated.status, 401);

  const fan = await req('/api/auth/signup', {
    method: 'POST',
    body: { email: 'push-fan@test.com', password: 'password123', name: 'Push Fan' },
  });
  const notConfigured = await req('/api/push/subscribe', {
    method: 'POST',
    token: fan.data.token,
    body: { matchId: 'demo', subscription: {} },
  });
  assert.equal(notConfigured.status, 503);
});

test('analytics: API returns full active-cycle aggregates from persisted deliveries', async () => {
  const result = await req('/api/matches/demo/analytics');
  assert.equal(result.status, 200);
  assert.equal(result.data.matchId, 'demo');
  assert.equal(result.data.analytics.source, 'stored-ball-by-ball');
  assert.equal(typeof result.data.analytics.deliveryCount, 'number');
  assert.ok(Array.isArray(result.data.analytics.overs));
  assert.ok(Array.isArray(result.data.analytics.worm));
  assert.ok(Array.isArray(result.data.analytics.partnerships));
  assert.equal(typeof result.data.analytics.scoringDistribution.dot, 'number');
  assert.equal(typeof result.data.analytics.boundaries.fours, 'number');

  const missing = await req('/api/matches/not-a-match/analytics');
  assert.equal(missing.status, 404);
});

test('security: match integrity report is admin-only and validates sequence continuity', async () => {
  const fan = await req('/api/auth/signup', {
    method: 'POST',
    body: { email: 'integrity-fan@test.com', password: 'password123', name: 'Integrity Fan' },
  });
  const fanDenied = await req('/api/admin/matches/demo/integrity', { token: fan.data.token });
  assert.equal(fanDenied.status, 403);
  const fanAuditDenied = await req('/api/admin/matches/demo/score-audit', { token: fan.data.token });
  assert.equal(fanAuditDenied.status, 403);

  const admin = await req('/api/auth/login', {
    method: 'POST',
    body: { email: ctx.config.adminEmail, password: ctx.config.adminPassword },
  });
  const result = await req('/api/admin/matches/demo/integrity', { token: admin.data.token });
  assert.equal(result.status, 200);
  assert.equal(result.data.matchId, 'demo');
  assert.equal(result.data.sequenceContiguous, true);
  assert.equal(result.data.database, 'ok');
  assert.equal(result.data.healthy, true);

  const audit = await req('/api/admin/matches/demo/score-audit', { token: admin.data.token });
  assert.equal(audit.status, 200);
  assert.equal(audit.data.status, 'consistent');
  assert.equal(audit.data.deliveryCount, 0);
  assert.equal(audit.data.totalChecks, 26);
});

test('fan poll: authenticated fan can vote once and live totals are returned', async () => {
  const signup = await req('/api/auth/signup', {
    method: 'POST',
    body: { email: 'poll-fan@test.com', password: 'password123', name: 'Poll Fan' },
  });
  assert.equal(signup.status, 201);

  const before = await req('/api/matches/demo/poll', { token: signup.data.token });
  assert.equal(before.status, 200);
  assert.equal(before.data.poll.question, 'Who will win this match?');
  assert.equal(before.data.poll.totalVotes, 0);
  assert.equal(before.data.poll.myVote, null);

  const vote = await req('/api/matches/demo/poll/vote', {
    method: 'POST',
    token: signup.data.token,
    body: { optionIndex: 0 },
  });
  assert.equal(vote.status, 201);
  assert.equal(vote.data.poll.totalVotes, 1);
  assert.equal(vote.data.poll.myVote, 0);

  const duplicate = await req('/api/matches/demo/poll/vote', {
    method: 'POST',
    token: signup.data.token,
    body: { optionIndex: 1 },
  });
  assert.equal(duplicate.status, 409);

  const invalid = await req('/api/matches/demo/poll/vote', {
    method: 'POST',
    token: (await req('/api/auth/signup', {
      method: 'POST',
      body: { email: 'poll-other@test.com', password: 'password123', name: 'Other Fan' },
    })).data.token,
    body: { optionIndex: 8 },
  });
  assert.equal(invalid.status, 400);
});

test('fan challenges: admin settlement scores predictions and publishes a leaderboard', async () => {
  const fan = await req('/api/auth/signup', {
    method: 'POST',
    body: { email: 'settlement-fan@test.com', password: 'password123', name: 'Settlement Fan' },
  });
  assert.equal(fan.status, 201);

  const poll = (await req('/api/matches/demo/poll')).data.poll;
  assert.ok(poll);
  const vote = await req('/api/matches/demo/poll/vote', {
    method: 'POST', token: fan.data.token, body: { optionIndex: 0 },
  });
  assert.equal(vote.status, 201);

  const denied = await req(`/api/admin/polls/${poll.id}/settle`, {
    method: 'POST', token: fan.data.token, body: { correctOptionIndex: 0 },
  });
  assert.equal(denied.status, 403);

  const admin = await req('/api/auth/login', {
    method: 'POST',
    body: { email: ctx.config.adminEmail, password: ctx.config.adminPassword },
  });
  const invalid = await req(`/api/admin/polls/${poll.id}/settle`, {
    method: 'POST', token: admin.data.token, body: { correctOptionIndex: 99 },
  });
  assert.equal(invalid.status, 400);

  const settled = await req(`/api/admin/polls/${poll.id}/settle`, {
    method: 'POST', token: admin.data.token, body: { correctOptionIndex: 0 },
  });
  assert.equal(settled.status, 200);
  assert.equal(settled.data.poll.status, 'closed');
  assert.equal(settled.data.poll.correctOptionIndex, 0);
  const champion = settled.data.leaderboard.find((entry) => entry.userId === fan.data.user.id);
  assert.ok(champion);
  assert.equal(champion.name, 'Settlement Fan');
  assert.equal(champion.points, 10);
  assert.equal(champion.accuracy, 100);

  const publicBoard = await req('/api/matches/demo/poll-leaderboard');
  assert.equal(publicBoard.status, 200);
  assert.ok(publicBoard.data.leaderboard.some((entry) => entry.userId === fan.data.user.id));

  const duplicate = await req(`/api/admin/polls/${poll.id}/settle`, {
    method: 'POST', token: admin.data.token, body: { correctOptionIndex: 1 },
  });
  assert.equal(duplicate.status, 409);
});

test('fan poll: new match cycle receives a fresh poll', () => {
  const before = ctx.db.getActivePoll('rcb-mi');
  assert.equal(before.cycle, 1);
  const nextMatch = ctx.db.startNewMatchCycle('rcb-mi');
  const after = ctx.db.getActivePoll('rcb-mi');
  assert.equal(nextMatch.cycle, 2);
  assert.equal(after.cycle, 2);
  assert.equal(after.totalVotes, 0);
  assert.notEqual(after.id, before.id);
});

test('match snapshots: over-boundary checkpoints persist and are readable', async () => {
  const match = ctx.db.getMatch('rcb-mi');
  const state = {
    innings: 1,
    target: null,
    resultText: null,
    battingTeam: match.teamA,
    bowlingTeam: match.teamB,
    innings1: { runs: 42, wickets: 1, overs: '5.0' },
    innings2: { runs: 0, wickets: 0, overs: '0.0' },
  };
  ctx.db.saveMatchSnapshot({
    matchId: 'rcb-mi',
    cycle: match.cycle,
    seq: 1,
    innings: 1,
    state,
  });
  const result = await req('/api/matches/rcb-mi/snapshots');
  assert.equal(result.status, 200);
  assert.equal(result.data.snapshots.length, 1);
  assert.equal(result.data.snapshots[0].snapshot.innings1.runs, 42);
});

test('contract: auth rejects oversized or malformed signup and login input', async () => {
  const cases = [
    { email: 'not-an-email', password: 'password123', name: 'Valid Name' },
    { email: 'a'.repeat(250) + '@test.com', password: 'password123', name: 'Valid Name' },
    { email: 'valid@test.com', password: 'x'.repeat(129), name: 'Valid Name' },
    { email: 'valid@test.com', password: 'password123', name: 'x' },
    { email: 'valid@test.com', password: 'password123', name: 'n'.repeat(61) },
  ];

  for (const body of cases) {
    const result = await req('/api/auth/signup', { method: 'POST', body });
    assert.equal(result.status, 400);
  }

  const malformedLogin = await req('/api/auth/login', {
    method: 'POST',
    body: { email: 'valid@test.com', password: 'x'.repeat(129) },
  });
  assert.equal(malformedLogin.status, 400);
});

test('contract: auth signup/login, demo fan access, role enforcement (fan cannot escalate or simulate)', async () => {
  const demoLogin = await req('/api/auth/demo-login', { method: 'POST' });
  assert.equal(demoLogin.status, 200);
  assert.equal(demoLogin.data.user.role, 'fan');
  assert.ok(demoLogin.data.token);

  // Attempt to pass role: "admin" during public signup — must STILL be "fan"
  const signup = await req('/api/auth/signup', {
    method: 'POST',
    body: {
      email: 'alice@test.com',
      password: 'password123',
      name: 'Alice',
      role: 'admin',
    },
  });
  assert.equal(signup.status, 201);
  assert.ok(signup.data.token);
  assert.equal(signup.data.user.role, 'fan');
  const fanToken = signup.data.token;

  // Duplicate email rejected
  const dup = await req('/api/auth/signup', {
    method: 'POST',
    body: { email: 'alice@test.com', password: 'password123', name: 'Alice' },
  });
  assert.equal(dup.status, 409);

  // Login succeeds
  const login = await req('/api/auth/login', {
    method: 'POST',
    body: { email: 'alice@test.com', password: 'password123' },
  });
  assert.equal(login.status, 200);
  assert.ok(login.data.token);

  // Unauthenticated simulate -> 401
  const noAuth = await req('/api/matches/demo/simulate', { method: 'POST' });
  assert.equal(noAuth.status, 401);

  // Fan simulate -> 403
  const fanSim = await req('/api/matches/demo/simulate', {
    method: 'POST',
    token: fanToken,
  });
  assert.equal(fanSim.status, 403);

  // Admin login + simulate -> 201
  const adminLogin = await req('/api/auth/login', {
    method: 'POST',
    body: { email: ctx.config.adminEmail, password: ctx.config.adminPassword },
  });
  assert.equal(adminLogin.status, 200);
  assert.equal(adminLogin.data.user.role, 'admin');

  const adminToken = adminLogin.data.token;
  const sim = await req('/api/matches/demo/simulate', {
    method: 'POST',
    token: adminToken,
    body: { runs: 4 },
  });
  assert.equal(sim.status, 201);
  assert.equal(sim.data.ball.seq, 1);
  assert.equal(sim.data.ball.totalRuns, 4);

  // Manual scorer can choose active batting/bowling players on another match.
  const manual = await req('/api/matches/rcb-mi/simulate', {
    method: 'POST',
    token: adminToken,
    body: {
      runs: 2,
      batter: 'Virat Kohli',
      nonStriker: 'Phil Salt',
      bowler: 'Jasprit Bumrah',
    },
  });
  assert.equal(manual.status, 201);
  assert.equal(manual.data.ball.batter, 'Virat Kohli');
  assert.equal(manual.data.ball.nonStriker, 'Phil Salt');
  assert.equal(manual.data.ball.bowler, 'Jasprit Bumrah');
  assert.equal(manual.data.ball.totalRuns, 2);

  const noBall = await req('/api/matches/rcb-mi/simulate', {
    method: 'POST',
    token: adminToken,
    body: {
      runs: 0,
      extraType: 'noball',
      batter: 'Virat Kohli',
      nonStriker: 'Phil Salt',
      bowler: 'Jasprit Bumrah',
    },
  });
  assert.equal(noBall.status, 201);
  assert.equal(noBall.data.ball.batterRuns, 0);
  assert.equal(noBall.data.ball.extras, 1);
  assert.equal(noBall.data.ball.totalRuns, 1);
  assert.equal(noBall.data.ball.isLegal, false);

  const runOut = await req('/api/matches/rcb-mi/simulate', {
    method: 'POST',
    token: adminToken,
    body: {
      runs: 2,
      extraType: 'noball',
      isWicket: true,
      wicketType: 'run out',
      dismissedBatter: 'Phil Salt',
      batter: 'Virat Kohli',
      nonStriker: 'Phil Salt',
      bowler: 'Jasprit Bumrah',
    },
  });
  assert.equal(runOut.status, 201);
  assert.equal(runOut.data.ball.isWicket, true);
  assert.equal(runOut.data.ball.dismissedBatter, 'Phil Salt');
  assert.equal(runOut.data.ball.extraType, 'noball');
  assert.equal(runOut.data.ball.isLegal, false);
  assert.equal(runOut.data.ball.batterRuns, 2);
  assert.equal(runOut.data.ball.totalRuns, 3);

  const illegalExtraDismissal = await req('/api/matches/rcb-mi/simulate', {
    method: 'POST',
    token: adminToken,
    body: {
      runs: 1, extraType: 'noball', isWicket: true, wicketType: 'caught',
      batter: 'Virat Kohli', nonStriker: 'Faf du Plessis', bowler: 'Jasprit Bumrah',
    },
  });
  assert.equal(illegalExtraDismissal.status, 400);

  const dismissedPlayer = await req('/api/matches/rcb-mi/simulate', {
    method: 'POST',
    token: adminToken,
    body: { runs: 1, batter: 'Phil Salt' },
  });
  assert.equal(dismissedPlayer.status, 400);

  const invalidPlayer = await req('/api/matches/rcb-mi/simulate', {
    method: 'POST',
    token: adminToken,
    body: { runs: 1, batter: 'Not In The XI' },
  });
  assert.equal(invalidPlayer.status, 400);

  const invalidRuns = await req('/api/matches/rcb-mi/simulate', {
    method: 'POST',
    token: adminToken,
    body: { runs: 7 },
  });
  assert.equal(invalidRuns.status, 400);

  const wideStumping = await req('/api/matches/rcb-mi/simulate', {
    method: 'POST',
    token: adminToken,
    body: {
      runs: 1, extraType: 'wide', isWicket: true, wicketType: 'stumped',
      dismissedBatter: 'Virat Kohli', batter: 'Virat Kohli',
      nonStriker: 'Rajat Patidar', bowler: 'Jasprit Bumrah',
    },
  });
  assert.equal(wideStumping.status, 201);
  assert.equal(wideStumping.data.ball.isWicket, true);
  assert.equal(wideStumping.data.ball.wicketType, 'stumped');
  assert.equal(wideStumping.data.ball.extraType, 'wide');
  assert.equal(wideStumping.data.ball.isLegal, false);
  assert.equal(wideStumping.data.ball.totalRuns, 1);

  const wideHitWicket = await req('/api/matches/rcb-mi/simulate', {
    method: 'POST', token: adminToken,
    body: { runs: 1, extraType: 'wide', isWicket: true, wicketType: 'hit wicket',
      batter: 'Rajat Patidar', nonStriker: 'Liam Livingstone', bowler: 'Jasprit Bumrah' },
  });
  assert.equal(wideHitWicket.status, 201, JSON.stringify(wideHitWicket.data));
  assert.equal(wideHitWicket.data.ball.wicketType, 'hit wicket');
  assert.equal(wideHitWicket.data.ball.isLegal, false);

  const illegalNoBallHitWicket = await req('/api/matches/rcb-mi/simulate', {
    method: 'POST', token: adminToken,
    body: { runs: 0, extraType: 'noball', isWicket: true, wicketType: 'hit wicket',
      batter: 'Rajat Patidar', nonStriker: 'Liam Livingstone', bowler: 'Jasprit Bumrah' },
  });
  assert.equal(illegalNoBallHitWicket.status, 400);

  const illegalNoBallStumping = await req('/api/matches/rcb-mi/simulate', {
    method: 'POST', token: adminToken,
    body: { runs: 0, extraType: 'noball', isWicket: true, wicketType: 'stumped',
      batter: 'Virat Kohli', nonStriker: 'Faf du Plessis', bowler: 'Jasprit Bumrah' },
  });
  assert.equal(illegalNoBallStumping.status, 400);

  const quotaCycle = await req('/api/matches/rcb-mi/simulate', {
    method: 'POST',
    token: adminToken,
    body: { action: 'new_cycle' },
  });
  assert.equal(quotaCycle.status, 200);

  for (let legalBall = 0; legalBall < 6; legalBall += 1) {
    const scored = await req('/api/matches/rcb-mi/simulate', {
      method: 'POST',
      token: adminToken,
      body: {
        runs: 0,
        bowler: 'Jasprit Bumrah',
      },
    });
    assert.equal(scored.status, 201, `legal delivery ${legalBall + 1} should be accepted: ${JSON.stringify(scored.data)}`);
  }

  const overQuota = await req('/api/matches/rcb-mi/simulate', {
    method: 'POST',
    token: adminToken,
    body: {
      runs: 0,
      bowler: 'Jasprit Bumrah',
    },
  });
  assert.equal(overQuota.status, 409);
  assert.match(overQuota.data.error, /maximum legal-ball quota/);
});


test('contract: predictions locking, no double prediction, scoring & leaderboard', async () => {
  const adminLogin = await req('/api/auth/login', {
    method: 'POST',
    body: { email: ctx.config.adminEmail, password: ctx.config.adminPassword },
  });
  const adminToken = adminLogin.data.token;

  const fanLogin = await req('/api/auth/login', {
    method: 'POST',
    body: { email: 'alice@test.com', password: 'password123' },
  });
  const fanToken = fanLogin.data.token;

  // Over 1 already has 1 ball -> MUST be locked (409)
  const locked = await req('/api/matches/demo/predictions', {
    method: 'POST',
    token: fanToken,
    body: { innings: 1, over: 1, bucket: '6-10' },
  });
  assert.equal(locked.status, 409);

  // Over 2 has not started -> allowed! Pick 6-10
  const pick = await req('/api/matches/demo/predictions', {
    method: 'POST',
    token: fanToken,
    body: { innings: 1, over: 2, bucket: '6-10' },
  });
  assert.equal(pick.status, 201);

  // Duplicate prediction for same over -> 409
  const doublePick = await req('/api/matches/demo/predictions', {
    method: 'POST',
    token: fanToken,
    body: { innings: 1, over: 2, bucket: '11+' },
  });
  assert.equal(doublePick.status, 409);

  // Finish over 1 (5 more legal balls)
  for (let i = 0; i < 5; i++) {
    await req('/api/matches/demo/simulate', {
      method: 'POST',
      token: adminToken,
      body: { runs: 1 },
    });
  }

  // Bowl over 2 with 6 singles + 1 two = 8 runs (exact match for 6-10 -> 10 pts!)
  const over2Runs = [1, 1, 1, 1, 2, 2]; // sum = 8
  for (const r of over2Runs) {
    await req('/api/matches/demo/simulate', {
      method: 'POST',
      token: adminToken,
      body: { runs: r },
    });
  }

  const lb = await req('/api/matches/demo/leaderboard');
  assert.equal(lb.status, 200);
  const alice = lb.data.leaderboard.find((r) => r.name === 'Alice');
  assert.ok(alice);
  assert.equal(alice.points, 10);
  assert.equal(alice.exactHits, 1);
});

test('contract: fan chat rate limit (5 / 10s) and community moderation (422)', async () => {
  const bob = await req('/api/auth/signup', {
    method: 'POST',
    body: { email: 'bob@test.com', password: 'password123', name: 'Bob' },
  });
  const token = bob.data.token;

  // Reject non-string payloads instead of coercing objects/arrays into chat text.
  for (const text of [{ message: 'hello' }, ['hello'], 42]) {
    const invalid = await req('/api/matches/demo/chat', {
      method: 'POST',
      token,
      body: { text },
    });
    assert.equal(invalid.status, 400);
  }

  // Abusive message -> HTTP 422
  const blocked = await req('/api/matches/demo/chat', {
    method: 'POST',
    token,
    body: { text: 'you are an idiot and stfu' },
  });
  assert.equal(blocked.status, 422);
  assert.equal(blocked.data.flagged, true);

  // The abusive attempt is charged against the quota before moderation.
  // Four clean messages therefore complete the five-attempt window.
  for (let i = 1; i <= 4; i++) {
    const ok = await req('/api/matches/demo/chat', {
      method: 'POST',
      token,
      body: { text: `Go India cheer #${i}` },
    });
    assert.equal(ok.status, 201);
  }

  // 6th total attempt (5 clean + 1 blocked abuse) within 10s -> HTTP 429
  const limited = await req('/api/matches/demo/chat', {
    method: 'POST',
    token,
    body: { text: 'One too many messages!' },
  });
  assert.equal(limited.status, 429);
});

test('contract: GET /api/matches/:id/balls?since=<seq> and Ask the Match grounding', async () => {
  const list = await req('/api/matches');
  assert.equal(list.status, 200);
  assert.ok(list.data.matches.some((m) => m.id === 'demo'));

  // Ask Match accepts text only; objects, arrays, and numbers must not be coerced.
  for (const question of [{ text: 'Who scored?' }, ['Who scored?'], 42]) {
    const invalid = await req('/api/matches/demo/ask', {
      method: 'POST',
      body: { question },
    });
    assert.equal(invalid.status, 400);
  }

  for (const cursor of ['abc', '-1', '1.5', '9007199254740992', '']) {
    const invalid = await req(`/api/matches/demo/balls?since=${encodeURIComponent(cursor)}`);
    assert.equal(invalid.status, 400, `since=${cursor} should be rejected`);
  }
  const duplicateCursor = await req('/api/matches/demo/balls?since=1&since=2');
  assert.equal(duplicateCursor.status, 400);

  for (const limit of ['0', '-1', '1.5', '5001', '9007199254740992', 'abc']) {
    const invalid = await req(`/api/matches/demo/balls?limit=${encodeURIComponent(limit)}`);
    assert.equal(invalid.status, 400, `limit=${limit} should be rejected`);
  }
  const duplicateLimit = await req('/api/matches/demo/balls?limit=2&limit=3');
  assert.equal(duplicateLimit.status, 400);

  const firstPage = await req('/api/matches/demo/balls?since=0&limit=3');
  assert.equal(firstPage.status, 200);
  assert.equal(firstPage.data.balls.length, 3);
  assert.equal(firstPage.data.hasMore, true);
  assert.equal(firstPage.data.nextCursor, firstPage.data.balls[2].seq);
  const secondPage = await req(`/api/matches/demo/balls?since=${firstPage.data.nextCursor}&limit=3`);
  assert.equal(secondPage.status, 200);
  assert.ok(secondPage.data.balls.every((ball) => ball.seq > firstPage.data.nextCursor));
  assert.equal(new Set([...firstPage.data.balls, ...secondPage.data.balls].map((ball) => ball.seq)).size, 6);

  for (const recent of ['0', '501', 'abc', '1.5']) {
    const invalid = await req(`/api/matches/demo/bootstrap?recent=${encodeURIComponent(recent)}`);
    assert.equal(invalid.status, 400);
  }
  const recentBootstrap = await req('/api/matches/demo/bootstrap?recent=3');
  assert.equal(recentBootstrap.status, 200);
  assert.equal(recentBootstrap.data.balls.length, 3);
  assert.equal(recentBootstrap.data.hasOlderBalls, true);
  assert.ok(recentBootstrap.data.balls[0].seq > recentBootstrap.data.balls[1].seq);
  const oldestRecentSeq = recentBootstrap.data.balls[2].seq;
  const olderPage = await req(`/api/matches/demo/balls?before=${oldestRecentSeq}&limit=3`);
  assert.equal(olderPage.status, 200);
  assert.equal(olderPage.data.direction, 'older');
  assert.ok(olderPage.data.balls.every((ball) => ball.seq < oldestRecentSeq));
  assert.ok(olderPage.data.balls[0].seq > olderPage.data.balls[1].seq);
  const missingOlderLimit = await req(`/api/matches/demo/balls?before=${oldestRecentSeq}`);
  assert.equal(missingOlderLimit.status, 400);
  const mixedCursors = await req(`/api/matches/demo/balls?since=0&before=${oldestRecentSeq}&limit=3`);
  assert.equal(mixedCursors.status, 400);

  const ballsAfter5 = await req('/api/matches/demo/balls?since=5');
  assert.equal(ballsAfter5.status, 200);
  assert.ok(ballsAfter5.data.balls.length > 0);
  assert.ok(ballsAfter5.data.balls.every((b) => b.seq > 5));

  // Verify strictly increasing seq
  for (let i = 1; i < ballsAfter5.data.balls.length; i++) {
    assert.ok(ballsAfter5.data.balls[i].seq > ballsAfter5.data.balls[i - 1].seq);
  }

  // Ask grounded stat
  const askTop = await req('/api/matches/demo/ask', {
    method: 'POST',
    body: { question: 'Who is the top scorer?' },
  });
  assert.equal(askTop.status, 200);
  assert.ok(typeof askTop.data.answer === 'string' && askTop.data.answer.length > 5);
  assert.equal(askTop.data.refused, false);

  // Ask unanswerable question -> must refuse cleanly
  const askBad = await req('/api/matches/demo/ask', {
    method: 'POST',
    body: { question: 'What is the ball speed and weather forecast?' },
  });
  assert.equal(askBad.status, 200);
  assert.equal(askBad.data.refused, true);
});

test('realtime: 50 concurrent WebSocket clients receive every ball within 1s + reconnect replay', async () => {
  const adminLogin = await req('/api/auth/login', {
    method: 'POST',
    body: { email: ctx.config.adminEmail, password: ctx.config.adminPassword },
  });
  const adminToken = adminLogin.data.token;

  // Connect 50 clients simultaneously
  const clients = await Promise.all(
    Array.from({ length: 50 }, () => connectWs('?matchId=demo'))
  );

  // Wait briefly for all snapshots
  await new Promise((r) => setTimeout(r, 80));

  const startTs = Date.now();
  const simRes = await req('/api/matches/demo/simulate', {
    method: 'POST',
    token: adminToken,
    body: { runs: 6 },
  });
  assert.equal(simRes.status, 201);
  const targetSeq = simRes.data.ball.seq;

  // Wait up to 1000ms for ALL 50 clients to receive targetSeq
  await new Promise((resolve) => {
    const check = setInterval(() => {
      const receivedAll = clients.every((c) =>
        c.messages.some((m) => m.msg.type === 'ball' && m.msg.seq === targetSeq)
      );
      if (receivedAll || Date.now() - startTs > 1000) {
        clearInterval(check);
        resolve();
      }
    }, 10);
  });

  let maxLatencyMs = 0;
  const latencySamples = [];
  for (const c of clients) {
    const ballFrame = c.messages.find(
      (m) => m.msg.type === 'ball' && m.msg.seq === targetSeq
    );
    assert.ok(ballFrame, 'Client missed live ball broadcast');
    const latency = ballFrame.at - startTs;
    latencySamples.push(latency);
    if (latency > maxLatencyMs) maxLatencyMs = latency;
    assert.equal(c.messages.filter((m) => m.msg.type === 'ball' && m.msg.seq === targetSeq).length, 1, 'Client must not receive a duplicate live delivery');
    assert.ok(latency < 1000, `Latency ${latency}ms exceeded 1000ms`);
  }

  // Test reconnect replay: disconnect before 3 balls are bowled, reconnect with since=<targetSeq>
  for (const c of clients) c.ws.close();

  const missedSeqs = [];
  for (let i = 0; i < 3; i++) {
    const r = await req('/api/matches/demo/simulate', {
      method: 'POST',
      token: adminToken,
      body: { runs: 2 },
    });
    missedSeqs.push(r.data.ball.seq);
  }

  const reconnected = await connectWs(`?matchId=demo&since=${targetSeq}`);
  await new Promise((r) => setTimeout(r, 150));

  const replayedBalls = reconnected.messages
    .filter((m) => m.msg.type === 'ball')
    .map((m) => m.msg.seq);

  assert.deepEqual(replayedBalls, missedSeqs, 'Reconnected client must receive exact missed balls in order');
  reconnected.ws.close();

  latencySamples.sort((a, b) => a - b);
  const p50 = latencySamples[Math.floor((latencySamples.length - 1) * 0.50)];
  const p95 = latencySamples[Math.floor((latencySamples.length - 1) * 0.95)];
  console.log(`   [Perf] 50-client WS fan-out latency: p50=${p50}ms p95=${p95}ms max=${maxLatencyMs}ms`);
});


test('contract: simulator rejects invalid delivery batch sizes', async () => {
  const adminLogin = await req('/api/auth/login', {
    method: 'POST',
    body: { email: ctx.config.adminEmail, password: ctx.config.adminPassword },
  });
  const token = adminLogin.data.token;

  for (const count of ['not-a-number', 0, -1, 13, 1.5]) {
    const result = await req('/api/matches/demo/simulate', {
      method: 'POST',
      token,
      body: { count },
    });
    assert.equal(result.status, 400, `count=${count} should be rejected`);
  }

  for (const body of [
    { count: 2, isWicket: true, wicketType: 'bowled' },
    { count: 2, batter: 'Virat Kohli' },
    { count: 2, nonStriker: 'Phil Salt' },
  ]) {
    const result = await req('/api/matches/demo/simulate', { method: 'POST', token, body });
    assert.equal(result.status, 400, 'ambiguous multi-delivery manual scoring must be rejected');
  }

  for (const action of ['stop', 'BALL', null, ['pause']]) {
    const result = await req('/api/matches/demo/simulate', {
      method: 'POST',
      token,
      body: { action },
    });
    assert.equal(result.status, 400, `action=${JSON.stringify(action)} should be rejected`);
  }
});


test('contract: WebSocket rejects malformed, duplicate, and future replay cursors', async () => {
  const invalidQueries = [
    '&since=',
    '&since=abc',
    '&since=-1',
    '&since=1.5',
    '&since=1e2',
    '&since=9007199254740992',
    '&since=1&since=2',
    '&since=999999999999',
  ];

  for (const query of invalidQueries) {
    assert.equal(await rejectWs(query), 400, `query ${query} should be rejected`);
  }

  const valid = await connectWs('?matchId=demo&since=0');
  assert.ok(valid.ws.readyState === WebSocket.OPEN);
  valid.ws.close();
});



test('bootstrap returns complete active-cycle history and replays deliveries after its cursor', async () => {
  // More than the former 5,000-row initial-history limit.
  for (let i = 0; i < 5005; i++) {
    ctx.db.insertBall({
      matchId: 'demo',
      innings: 1,
      over: 1,
      ballInOver: (i % 6) + 1,
      isLegal: true,
      batterRuns: 0,
      extras: 0,
      totalRuns: 0,
      isWicket: false,
      batter: 'History Batter',
      nonStriker: 'History Partner',
      bowler: 'History Bowler',
      commentary: 'History regression fixture',
    });
  }

  const completeHistory = await req('/api/matches/demo/balls?since=0');
  assert.equal(completeHistory.status, 200);
  assert.ok(completeHistory.data.balls.length > 5000);
  assert.ok(completeHistory.data.balls.every((ball) => ball.seq > 0));

  const bootstrap = await req('/api/matches/demo/bootstrap');
  assert.equal(bootstrap.status, 200);
  assert.ok(bootstrap.data.balls.length > 5000);
  assert.ok(bootstrap.data.balls.every((ball) => ball.cycle === bootstrap.data.cycle));
  assert.equal(bootstrap.data.lastSeq, bootstrap.data.match.lastSeq);

  // A ball committed after bootstrap but before the first WS connection must replay.
  const adminLogin = await req('/api/auth/login', {
    method: 'POST',
    body: { email: ctx.config.adminEmail, password: ctx.config.adminPassword },
  });
  const simulated = await req('/api/matches/demo/simulate', {
    method: 'POST',
    token: adminLogin.data.token,
    body: { runs: 3 },
  });
  assert.equal(simulated.status, 201);

  const socket = await connectWs(`?matchId=demo&since=${bootstrap.data.lastSeq}`);
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.ok(
    socket.messages.some((frame) =>
      frame.msg.type === 'ball' && frame.msg.seq === simulated.data.ball.seq
    ),
    'the initial WebSocket connection must replay a ball committed after bootstrap'
  );
  socket.ws.close();
});


test('contract: two WebSocket hubs fan out events through the shared pub/sub adapter', async () => {
  const secondServer = http.createServer();
  const secondHub = createWsHub({
    server: secondServer,
    db: ctx.db,
    pubsub: ctx.pubsub,
  });

  await secondHub.ready;
  await new Promise((resolve) => secondServer.listen(0, '127.0.0.1', resolve));
  const address = secondServer.address();
  const socket = new WebSocket(`ws://127.0.0.1:${address.port}/ws?matchId=demo`);
  const received = [];
  socket.on('message', (raw) => {
    try {
      received.push(JSON.parse(raw.toString()));
    } catch {
      // Ignore malformed test frames.
    }
  });

  try {
    await new Promise((resolve, reject) => {
      socket.once('open', resolve);
      socket.once('error', reject);
    });
    await ctx.wsHub.broadcast({
      type: 'cross_instance_probe',
      matchId: 'demo',
      probeId: 'g1-two-hub-fanout',
    });

    const deadline = Date.now() + 1500;
    while (
      !received.some((event) => event.type === 'cross_instance_probe') &&
      Date.now() < deadline
    ) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }

    assert.ok(
      received.some((event) =>
        event.type === 'cross_instance_probe' &&
        event.probeId === 'g1-two-hub-fanout'
      ),
      'an event published by one hub must reach sockets connected to the other hub'
    );
  } finally {
    socket.close();
    await secondHub.close();
    await new Promise((resolve) => secondServer.close(resolve));
  }
});


test('contract: two WebSocket instances fan out through independent Redis pub/sub clients', {
  skip: !process.env.REDIS_URL,
}, async () => {
  const pubsubA = await createPubSub({ redisUrl: process.env.REDIS_URL, nodeEnv: 'test' });
  const pubsubB = await createPubSub({ redisUrl: process.env.REDIS_URL, nodeEnv: 'test' });
  const serverA = http.createServer();
  const serverB = http.createServer();
  const hubA = createWsHub({ server: serverA, db: ctx.db, pubsub: pubsubA });
  const hubB = createWsHub({ server: serverB, db: ctx.db, pubsub: pubsubB });

  try {
    await Promise.all([hubA.ready, hubB.ready]);
    await Promise.all([
      new Promise((resolve) => serverA.listen(0, '127.0.0.1', resolve)),
      new Promise((resolve) => serverB.listen(0, '127.0.0.1', resolve)),
    ]);

    const addressB = serverB.address();
    const socket = new WebSocket(`ws://127.0.0.1:${addressB.port}/ws?matchId=demo`);
    const received = [];
    socket.on('message', (raw) => {
      try {
        received.push(JSON.parse(raw.toString()));
      } catch {
        // Ignore malformed test frames.
      }
    });
    await new Promise((resolve, reject) => {
      socket.once('open', resolve);
      socket.once('error', reject);
    });

    await hubA.broadcast({
      type: 'redis_cross_instance_probe',
      matchId: 'demo',
      probeId: 'g1-redis-two-instance',
    });

    const deadline = Date.now() + 2000;
    while (
      !received.some((event) => event.type === 'redis_cross_instance_probe') &&
      Date.now() < deadline
    ) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }

    assert.ok(
      received.some((event) =>
        event.type === 'redis_cross_instance_probe' &&
        event.probeId === 'g1-redis-two-instance'
      ),
      'an event published by instance A must reach WebSocket clients on instance B'
    );
    socket.close();
  } finally {
    await Promise.all([hubA.close(), hubB.close()]);
    await Promise.all([pubsubA.close(), pubsubB.close()]);
    await Promise.all([
      new Promise((resolve) => serverA.close(resolve)),
      new Promise((resolve) => serverB.close(resolve)),
    ]);
  }
});

test('contract: completed innings persist a summary with exactly three highlights', async () => {
  const summaryCtx = await startServer({
    port: 0,
    dbPath: ':memory:',
    demoOvers: 1,
    simulatorEnabled: false,
    redisUrl: '',
    geminiApiKey: '',
    groqApiKey: '',
    openrouterApiKey: '',
    openaiApiKey: '',
  });

  try {
    const loginResponse = await fetch(`${summaryCtx.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: summaryCtx.config.adminEmail,
        password: summaryCtx.config.adminPassword,
      }),
    });
    const login = await loginResponse.json();
    assert.equal(loginResponse.status, 200);

    for (let i = 0; i < 6; i++) {
      const response = await fetch(`${summaryCtx.baseUrl}/api/matches/demo/simulate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${login.token}`,
        },
        body: JSON.stringify({ runs: i % 2 === 0 ? 1 : 2 }),
      });
      assert.equal(response.status, 201);
    }

    let summary = null;
    for (let attempt = 0; attempt < 50 && !summary; attempt++) {
      const response = await fetch(`${summaryCtx.baseUrl}/api/matches/demo`);
      const payload = await response.json();
      summary = payload.match?.inningsSummaries?.find(
        (item) => item.cycle === 1 && item.innings === 1
      );
      if (!summary) await new Promise((resolve) => setTimeout(resolve, 20));
    }

    assert.ok(summary, 'an innings summary should be persisted after the innings ends');
    assert.equal(summary.highlights.length, 3);
    assert.ok(summary.highlights.every((highlight) =>
      typeof highlight === 'string' && highlight.trim().length > 0
    ));
    assert.ok(summary.summary.length > 0);
  } finally {
    await summaryCtx.close();
  }
});

test('contract: authentication endpoints enforce an IP-based retry window', async () => {
  let limited = null;
  for (let attempt = 0; attempt < ctx.config.authRateLimitMax + 3; attempt++) {
    const result = await req('/api/auth/login', {
      method: 'POST',
      body: { email: 'missing-account@example.com', password: 'wrong-password' },
    });
    if (result.status === 429) {
      limited = result;
      break;
    }
    assert.equal(result.status, 401);
  }

  assert.ok(limited, 'repeated login attempts should eventually be rate limited');
  assert.ok(Number(limited.headers.get('retry-after')) > 0);
  assert.ok(limited.data.retryAfterSec > 0);
});


test('delivery correction: admin-only, latest-ball guard, immutable audit, and recalculated score', async () => {
  // Mint test tokens directly so this test does not consume the shared auth rate limit.
  const fanUser = ctx.db.getUserByEmail('alice@test.com');
  const adminUser = ctx.db.getUserByEmail(ctx.config.adminEmail);
  assert.ok(fanUser);
  assert.ok(adminUser);
  const fanToken = signToken(fanUser, ctx.config);
  const token = signToken(adminUser, ctx.config);

  const denied = await req('/api/admin/matches/rcb-mi/corrections', { token: fanToken });
  assert.equal(denied.status, 403);

  const first = await req('/api/matches/rcb-mi/simulate', {
    method: 'POST', token, body: { runs: 1 },
  });
  assert.equal(first.status, 201);
  const second = await req('/api/matches/rcb-mi/simulate', {
    method: 'POST', token, body: { runs: 2 },
  });
  assert.equal(second.status, 201);

  const staleCorrection = await req(
    `/api/admin/matches/rcb-mi/deliveries/${first.data.ball.id}/correct`,
    { method: 'POST', token, body: { runs: 4, isWicket: false, reason: 'Fix earlier entry' } },
  );
  assert.equal(staleCorrection.status, 409);

  const invalidReason = await req(
    `/api/admin/matches/rcb-mi/deliveries/${second.data.ball.id}/correct`,
    { method: 'POST', token, body: { runs: 4, isWicket: false, reason: 'no' } },
  );
  assert.equal(invalidReason.status, 400);

  const corrected = await req(
    `/api/admin/matches/rcb-mi/deliveries/${second.data.ball.id}/correct`,
    { method: 'POST', token, body: { runs: 2, extraType: 'noball', isWicket: true, wicketType: 'run out', reason: 'Correct scorer entry' } },
  );
  assert.equal(corrected.status, 200);
  assert.equal(corrected.data.ball.totalRuns, 3);
  assert.equal(corrected.data.correction.before.totalRuns, 2);
  assert.equal(corrected.data.correction.after.totalRuns, 3);
  assert.equal(corrected.data.ball.isWicket, true);
  assert.equal(corrected.data.ball.extraType, 'noball');
  assert.equal(corrected.data.ball.batterRuns, 2);
  assert.equal(corrected.data.audit, 'immutable');

  const history = await req('/api/admin/matches/rcb-mi/corrections', { token });
  assert.equal(history.status, 200);
  assert.ok(history.data.corrections.some((item) => item.id === corrected.data.correction.id));

  const analyticsDenied = await req('/api/admin/matches/rcb-mi/correction-analytics', { token: fanToken });
  assert.equal(analyticsDenied.status, 403);
  const analytics = await req('/api/admin/matches/rcb-mi/correction-analytics', { token });
  assert.equal(analytics.status, 200);
  assert.equal(analytics.data.totalCorrections, 1);
  assert.equal(analytics.data.correctedDeliveries, 1);
  const activeMatch = ctx.db.getMatch('rcb-mi');
  const activeDeliveryCount = ctx.db.getCycleBalls('rcb-mi', activeMatch.cycle).length;
  assert.equal(analytics.data.deliveryCount, activeDeliveryCount);
  assert.equal(analytics.data.correctionsPer100Deliveries, Number((100 / activeDeliveryCount).toFixed(2)));
  assert.equal(analytics.data.categories.scoring, 1);

  const reportResponse = await fetch(`${ctx.baseUrl}/api/matches/rcb-mi/report.csv`);
  assert.equal(reportResponse.status, 200);
  assert.ok(reportResponse.headers.get('content-type').includes('text/csv'));
  assert.match(reportResponse.headers.get('content-disposition'), /attachment/);
  const csv = await reportResponse.text();
  assert.match(csv, new RegExp(`"${second.data.ball.seq}"`));
  assert.match(csv, /"4"/);
  const scoreAudit = await req('/api/admin/matches/rcb-mi/score-audit', { token });
  assert.equal(scoreAudit.status, 200);
  assert.equal(scoreAudit.data.status, 'consistent');
});

 
test('manual scorer enforces the per-bowler legal-ball quota across repeated deliveries', async () => {
  const adminUser = ctx.db.getUserByEmail(ctx.config.adminEmail);
  const token = signToken(adminUser, ctx.config);
  ctx.db.startNewMatchCycle('rcb-mi');

  try {
    for (let ball = 0; ball < 5; ball++) {
      const result = await req('/api/matches/rcb-mi/simulate', {
        method: 'POST',
        token,
        body: { runs: 1, bowler: 'Jasprit Bumrah' },
      });
      assert.equal(result.status, 201, JSON.stringify(result.data));
    }

    const oversizedBatch = await req('/api/matches/rcb-mi/simulate', {
      method: 'POST',
      token,
      body: { count: 2, runs: 1, bowler: 'Jasprit Bumrah' },
    });
    assert.equal(oversizedBatch.status, 409);
    assert.match(oversizedBatch.data.error, /only 1 legal delivery slots remain/);

    const sixthDelivery = await req('/api/matches/rcb-mi/simulate', {
      method: 'POST',
      token,
      body: { runs: 1, bowler: 'Jasprit Bumrah' },
    });
    assert.equal(sixthDelivery.status, 201);

    const overQuota = await req('/api/matches/rcb-mi/simulate', {
      method: 'POST',
      token,
      body: { runs: 1, bowler: 'Jasprit Bumrah' },
    });
    assert.equal(overQuota.status, 409);
    assert.match(overQuota.data.error, /maximum legal-ball quota/);
  } finally {
    ctx.db.startNewMatchCycle('rcb-mi');
  }
});
