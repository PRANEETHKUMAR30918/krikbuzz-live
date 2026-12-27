import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cors from 'cors';
import {
  hashPassword,
  verifyPassword,
  sanitizeUser,
  signToken,
  createAuthMiddleware,
} from './auth.js';
import { computeMatchState, buildMatchFacts, maxBowlerLegalBalls } from './cricket.js';
import {
  isValidBucket,
  isOverLocked,
  getNextPredictableOver,
} from './predictions.js';
import { moderateMessage } from './moderation.js';
import { calculateChaseProbability, buildWhatIfScenarios } from './intelligence.js';
import { buildMatchAnalytics, calculateNetRunRate } from './analytics.js';
import { validatePushSubscription } from './webPush.js';
import { buildMatchReportCsv } from './reporting.js';
import { buildMatchScoreAudit } from './scoreAudit.js';

export function createApp({ db, config, aiService, wsHub, simulator, pubsub, pushService, cricketLiveService = null, winProbabilityCalibration = null }) {
  const app = express();
  // Render terminates TLS at its edge proxy; use the forwarded client IP for auth throttling.
  app.set('trust proxy', 1);
  const { optionalAuth, requireAuth, requireRole } = createAuthMiddleware({
    db,
    config,
  });

  // Redis implements this atomically across application instances; the in-memory
  // adapter remains suitable for the documented single-instance development mode.
  const chatLimiter = {
    check: (key) => pubsub.checkRateLimit(key, {
      max: config.chatRateLimitMax,
      windowMs: config.chatRateLimitWindowMs,
    }),
    stop: () => {},
  };
  // Redis-backed in production so authentication limits apply across app instances.
  const authLimiter = {
    check: (key) => pubsub.checkRateLimit(key, {
      max: config.authRateLimitMax,
      windowMs: config.authRateLimitWindowMs,
      namespace: 'auth',
    }),
    stop: () => {},
  };

  async function enforceAuthRateLimit(req, res) {
    const key = req.ip || req.socket.remoteAddress || 'unknown';
    const rate = await authLimiter.check(key);
    if (rate.allowed) return null;
    res.set('Retry-After', String(rate.retryAfterSec));
    return res.status(429).json({
      error: 'Too many authentication attempts. Please try again later.',
      retryAfterSec: rate.retryAfterSec,
    });
  }

  const allowedOrigins =
    config.corsOrigin === '*'
      ? true
      : config.corsOrigin.split(',').map((s) => s.trim());

  app.use(cors({ origin: allowedOrigins }));
  app.use(express.json({ limit: '1mb' }));

  // Helper to hydrate match object with live computed scorecard
  function hydrateMatch(match) {
    const cycleBalls = db.getCycleBalls(match.id, match.cycle);
    const state = computeMatchState(match, cycleBalls);
    const nextPredictableOver = getNextPredictableOver(state, match.maxOvers);
    return {
      ...match,
      ...state,
      nextPredictableOver,
      inningsSummaries: db.getInningsSummaries(match.id, match.cycle),
      lastBall:
        cycleBalls.length > 0 ? cycleBalls[cycleBalls.length - 1] : null,
    };
  }

  // -------------------------------------------------------
  // Health Check
  // -------------------------------------------------------
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  // Reports provider configuration only; it never exposes API credentials.
  app.get('/api/ai/status', (_req, res) => {
    return res.json({
      provider: aiService.provider,
      model: aiService.model || null,
      remoteConfigured: Boolean(aiService.hasRemoteLLM),
      verification: 'configuration-only; successful provider calls are tracked separately',
    });
  });

  // Provider scores remain separate from the demo ledger: this source does not
  // guarantee a complete, ordered ball-by-ball delivery stream.
  app.get('/api/cricket/live', async (_req, res) => {
    if (!cricketLiveService) return res.status(503).json({ error: 'External cricket scores are not configured', matches: [] });
    try {
      return res.json(await cricketLiveService.getLiveScores());
    } catch {
      return res.status(502).json({ provider: 'SportScore', error: 'External live scores are temporarily unavailable', matches: [], stale: false });
    }
  });

  app.get('/api/push/public-key', (_req, res) => {
    return res.json({ enabled: Boolean(pushService?.enabled), publicKey: pushService?.publicKey || null });
  });

  app.post('/api/push/subscribe', requireAuth, (req, res) => {
    if (!pushService?.enabled) return res.status(503).json({ error: 'Web Push is not configured on this deployment' });
    const { matchId, subscription } = req.body || {};
    if (typeof matchId !== 'string' || !matchId.trim() || !validatePushSubscription(subscription)) {
      return res.status(400).json({ error: 'A valid matchId and browser push subscription are required' });
    }
    if (!db.getMatch(matchId)) return res.status(404).json({ error: 'Match not found' });
    db.savePushSubscription({
      userId: req.user.id,
      matchId,
      endpoint: subscription.endpoint,
      p256dh: subscription.keys.p256dh,
      auth: subscription.keys.auth,
    });
    return res.status(201).json({ subscribed: true, matchId });
  });

  app.delete('/api/push/subscribe', requireAuth, (req, res) => {
    const endpoint = req.body?.endpoint;
    if (typeof endpoint !== 'string' || endpoint.length > 2048) {
      return res.status(400).json({ error: 'A valid subscription endpoint is required' });
    }
    db.deletePushSubscription(endpoint, req.user.id);
    return res.json({ subscribed: false });
  });

  app.get('/api/admin/matches/:id/integrity', requireAuth, requireRole('admin'), (req, res) => {
    const report = db.getBallSequenceIntegrity(req.params.id);
    if (!report) return res.status(404).json({ error: 'Match not found' });
    return res.json(report);
  });

  // Compare stored deliveries against the independent scorer and canonical scorecard.
  app.get('/api/admin/matches/:id/score-audit', requireAuth, requireRole('admin'), (req, res) => {
    const match = db.getMatch(req.params.id);
    if (!match) return res.status(404).json({ error: 'Match not found' });
    const deliveries = db.getCycleBalls(match.id, match.cycle);
    return res.json(buildMatchScoreAudit(match, deliveries));
  });

  // Admin-only operational telemetry. Never expose connection topology or
  // process details through the public health endpoint.
  app.get('/api/admin/operations', requireAuth, requireRole('admin'), (_req, res) => {
    const memory = process.memoryUsage();
    return res.json({
      generatedAt: new Date().toISOString(),
      runtime: {
        node: process.version,
        uptimeSeconds: Math.floor(process.uptime()),
        memory: {
          rssBytes: memory.rss,
          heapUsedBytes: memory.heapUsed,
          heapTotalBytes: memory.heapTotal,
          externalBytes: memory.external,
        },
      },
      realtime: wsHub.getMetrics(),
      pubsub: { mode: pubsub.mode },
      push: { enabled: Boolean(pushService?.enabled), metrics: pushService?.getMetrics?.() || null },
      externalCricket: cricketLiveService?.getStatus?.() || { enabled: false, provider: 'SportScore' },
      ai: {
        provider: aiService.provider,
        model: aiService.model || null,
        remoteEnabled: Boolean(aiService.hasRemoteLLM),
        metrics: typeof aiService.getMetrics === 'function' ? aiService.getMetrics() : null,
        answerPolicy: 'LLM may normalize wording; match answers are computed from stored facts',
        commentaryPolicy: 'delivery claims are validated before replacing deterministic fallback',
      },
      scaling: {
        multiInstanceReady: false,
        persistence: 'sqlite',
        reason: 'PostgreSQL shared persistence and distributed simulator leadership are not configured',
      },
      simulator: {
        enabled: config.simulatorEnabled,
      },
    });
  });

  // -------------------------------------------------------
  // Auth (M1)
  // -------------------------------------------------------
  app.post('/api/auth/signup', async (req, res) => {
    const { email, password, name } = req.body || {};

    if (
      typeof email !== 'string' ||
      email.trim().length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
    ) {
      return res.status(400).json({ error: 'A valid email (up to 254 characters) is required' });
    }
    if (typeof password !== 'string' || password.length < 6 || password.length > 128) {
      return res.status(400).json({ error: 'Password must be between 6 and 128 characters' });
    }
    if (
      typeof name !== 'string' ||
      name.trim().length < 2 ||
      name.trim().length > 60
    ) {
      return res.status(400).json({ error: 'Name must be between 2 and 60 characters' });
    }

    const rateLimitResponse = await enforceAuthRateLimit(req, res);
    if (rateLimitResponse) return rateLimitResponse;

    const normalizedEmail = email.trim().toLowerCase();
    const existing = db.getUserByEmail(normalizedEmail);
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists' });
    }

    // Security: public signup ALWAYS creates role='fan' (never trust client-supplied role)
    const userRow = db.createUser({
      email: normalizedEmail,
      passwordHash: hashPassword(password),
      name: name.trim(),
      role: 'fan',
    });
    const user = sanitizeUser(userRow);
    const token = signToken(user, config);

    return res.status(201).json({ token, user });
  });

  app.post('/api/auth/login', async (req, res) => {
    const { email, password } = req.body || {};
    if (
      typeof email !== 'string' ||
      !email.trim() ||
      typeof password !== 'string' ||
      !password ||
      password.length > 128
    ) {
      return res.status(400).json({ error: 'Valid email and password are required' });
    }

    const rateLimitResponse = await enforceAuthRateLimit(req, res);
    if (rateLimitResponse) return rateLimitResponse;

    const userRow = db.getUserByEmail(email.trim().toLowerCase());
    if (!userRow || !verifyPassword(String(password), userRow.password_hash)) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const user = sanitizeUser(userRow);
    const token = signToken(user, config);
    return res.json({ token, user });
  });

  app.post('/api/auth/demo-login', async (req, res) => {
    if (!config.demoLoginEnabled) {
      return res.status(404).json({ error: 'Demo fan login is disabled' });
    }
    const rateLimitResponse = await enforceAuthRateLimit(req, res);
    if (rateLimitResponse) return rateLimitResponse;

    const demoFan = db.getUserByEmail(config.fanEmail);
    if (!demoFan || demoFan.role !== 'fan') {
      return res.status(503).json({ error: 'Demo fan account is not available' });
    }
    const user = sanitizeUser(demoFan);
    const token = signToken(user, config);
    return res.json({ token, user });
  });

  app.get('/api/auth/me', requireAuth, (req, res) => {
    return res.json({ user: req.user });
  });

  // -------------------------------------------------------
  // Tournaments and fixtures
  // -------------------------------------------------------
  app.get('/api/tournaments', (_req, res) => {
    return res.json({ tournaments: db.listTournaments() });
  });

  app.post('/api/tournaments', requireAuth, requireRole('admin'), (req, res) => {
    const body = req.body || {};
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const format = typeof body.format === 'string' ? body.format.trim().toUpperCase() : '';
    const season = typeof body.season === 'string' ? body.season.trim() : '';
    const organizer = typeof body.organizer === 'string' ? body.organizer.trim() : '';
    if (name.length < 3 || name.length > 100) {
      return res.status(400).json({ error: 'Tournament name must be between 3 and 100 characters' });
    }
    if (!['T5', 'T10', 'T20', 'ODI', 'TEST', 'CUSTOM'].includes(format)) {
      return res.status(400).json({ error: 'format must be T5, T10, T20, ODI, TEST, or CUSTOM' });
    }
    if (season.length > 40 || organizer.length > 100) {
      return res.status(400).json({ error: 'Season or organizer is too long' });
    }
    const tournament = db.createTournament({ name, format, season, organizer });
    return res.status(201).json({ tournament });
  });

  app.patch('/api/tournaments/:id/status', requireAuth, requireRole('admin'), (req, res) => {
    const status = req.body?.status;
    if (!['upcoming', 'ongoing', 'completed'].includes(status)) {
      return res.status(400).json({ error: 'status must be upcoming, ongoing, or completed' });
    }
    if (!db.getTournament(req.params.id)) return res.status(404).json({ error: 'Tournament not found' });
    return res.json({ tournament: db.updateTournamentStatus(req.params.id, status) });
  });

  app.get('/api/tournaments/:id/fixtures', (req, res) => {
    if (!db.getTournament(req.params.id)) return res.status(404).json({ error: 'Tournament not found' });
    return res.json({ fixtures: db.listFixtures(req.params.id) });
  });

  app.get('/api/tournaments/:id/standings', (req, res) => {
    const tournament = db.getTournament(req.params.id);
    if (!tournament) return res.status(404).json({ error: 'Tournament not found' });

    const table = new Map();
    const ensureTeam = (team) => {
      const key = team.shortName || team.name;
      if (!table.has(key)) {
        table.set(key, {
          team: key,
          name: team.name,
          matchesPlayed: 0,
          wins: 0,
          losses: 0,
          ties: 0,
          noResults: 0,
          points: 0,
          runsScored: 0,
          ballsFaced: 0,
          runsConceded: 0,
          ballsBowled: 0,
        });
      }
      return table.get(key);
    };

    for (const fixture of db.listFixtures(tournament.id)) {
      const teamA = ensureTeam(fixture.teamA);
      const teamB = ensureTeam(fixture.teamB);
      if (fixture.status === 'abandoned') {
        // An abandoned scheduled fixture is still a match played for table purposes.
        teamA.matchesPlayed += 1;
        teamB.matchesPlayed += 1;
        teamA.noResults += 1;
        teamB.noResults += 1;
        teamA.points += 1;
        teamB.points += 1;
        continue;
      }
      if (fixture.status !== 'completed' || !fixture.matchId) continue;
      const storedMatch = db.getMatch(fixture.matchId);
      if (!storedMatch || storedMatch.status !== 'completed') continue;
      const match = hydrateMatch(storedMatch);
      if (!match.innings1 || !match.innings2) continue;

      const quotaBalls = Number(match.maxOvers || storedMatch.maxOvers || 0) * 6;
      const inningsBalls = (innings) => innings.isAllOut
        ? quotaBalls
        : Number(innings.legalBalls || 0);
      const firstRuns = Number(match.innings1.runs || 0);
      const secondRuns = Number(match.innings2.runs || 0);
      const firstBalls = inningsBalls(match.innings1);
      const secondBalls = inningsBalls(match.innings2);

      teamA.matchesPlayed += 1;
      teamB.matchesPlayed += 1;
      teamA.runsScored += firstRuns;
      teamA.ballsFaced += firstBalls;
      teamA.runsConceded += secondRuns;
      teamA.ballsBowled += secondBalls;
      teamB.runsScored += secondRuns;
      teamB.ballsFaced += secondBalls;
      teamB.runsConceded += firstRuns;
      teamB.ballsBowled += firstBalls;

      if (firstRuns === secondRuns) {
        teamA.ties += 1;
        teamB.ties += 1;
        teamA.points += 1;
        teamB.points += 1;
      } else if (firstRuns > secondRuns) {
        teamA.wins += 1;
        teamB.losses += 1;
        teamA.points += 2;
      } else {
        teamB.wins += 1;
        teamA.losses += 1;
        teamB.points += 2;
      }
    }

    const standings = [...table.values()].map((team) => ({
      ...team,
      netRunRate: calculateNetRunRate({
        runsScored: team.runsScored,
        ballsFaced: team.ballsFaced,
        runsConceded: team.runsConceded,
        ballsBowled: team.ballsBowled,
      }),
    })).sort((a, b) =>
      b.points - a.points || b.wins - a.wins || b.netRunRate - a.netRunRate || a.name.localeCompare(b.name)
    );
    return res.json({
      tournamentId: tournament.id,
      pointsSystem: { win: 2, tie: 1, noResult: 1, loss: 0 },
      standings,
      note: 'Net run rate uses completed linked match deliveries; all-out innings count as the full scheduled overs quota.',
    });
  });

  app.post('/api/tournaments/:id/fixtures', requireAuth, requireRole('admin'), (req, res) => {
    const tournament = db.getTournament(req.params.id);
    if (!tournament) return res.status(404).json({ error: 'Tournament not found' });
    const body = req.body || {};
    const normalizeTeam = (team) => {
      if (!team || typeof team !== 'object' || Array.isArray(team)) return null;
      const name = typeof team.name === 'string' ? team.name.trim() : '';
      const shortName = typeof team.shortName === 'string' ? team.shortName.trim().toUpperCase() : '';
      if (name.length < 2 || name.length > 80 || shortName.length < 2 || shortName.length > 8) return null;
      const players = Array.isArray(team.players)
        ? team.players.filter((player) => typeof player === 'string').map((player) => player.trim()).filter(Boolean).slice(0, 25)
        : [];
      return { name, shortName, players };
    };
    const teamA = normalizeTeam(body.teamA);
    const teamB = normalizeTeam(body.teamB);
    const venue = typeof body.venue === 'string' ? body.venue.trim() : '';
    const scheduledAt = body.scheduledAt === undefined || body.scheduledAt === null || body.scheduledAt === ''
      ? null
      : body.scheduledAt;
    if (!teamA || !teamB) return res.status(400).json({ error: 'teamA and teamB need valid name and shortName values' });
    if (teamA.shortName === teamB.shortName) return res.status(400).json({ error: 'A team cannot play itself' });
    if (venue.length > 160) return res.status(400).json({ error: 'Venue must be 160 characters or fewer' });
    if (scheduledAt !== null && (typeof scheduledAt !== 'string' || !Number.isFinite(Date.parse(scheduledAt)))) {
      return res.status(400).json({ error: 'scheduledAt must be a valid ISO date/time string' });
    }
    const fixture = db.createFixture({ tournamentId: tournament.id, teamA, teamB, venue, scheduledAt });
    return res.status(201).json({ fixture });
  });

  app.patch('/api/fixtures/:id/status', requireAuth, requireRole('admin'), (req, res) => {
    const status = req.body?.status;
    if (!['scheduled', 'live', 'completed', 'abandoned'].includes(status)) {
      return res.status(400).json({ error: 'status must be scheduled, live, completed, or abandoned' });
    }
    const fixture = db.updateFixtureStatus(req.params.id, status);
    if (!fixture) return res.status(404).json({ error: 'Fixture not found' });
    return res.json({ fixture });
  });

  app.patch('/api/fixtures/:id/match', requireAuth, requireRole('admin'), (req, res) => {
    const fixture = db.getFixture(req.params.id);
    if (!fixture) return res.status(404).json({ error: 'Fixture not found' });

    const matchId = req.body?.matchId;
    if (matchId === null || matchId === '') {
      return res.json({ fixture: db.linkFixtureMatch(req.params.id, null) });
    }
    if (typeof matchId !== 'string' || matchId.trim().length < 1 || matchId.length > 100) {
      return res.status(400).json({ error: 'matchId must be a valid match identifier or null' });
    }

    const match = db.getMatch(matchId.trim());
    if (!match) return res.status(404).json({ error: 'Match not found' });
    const fixtureTeams = [fixture.teamA.shortName, fixture.teamB.shortName].sort();
    const matchTeams = [match.teamA.shortName, match.teamB.shortName].sort();
    if (fixtureTeams[0] !== matchTeams[0] || fixtureTeams[1] !== matchTeams[1]) {
      return res.status(409).json({ error: 'The selected match teams do not match this fixture' });
    }
    const existingLink = db.getFixtureByMatchId(match.id);
    if (existingLink && existingLink.id !== fixture.id) {
      return res.status(409).json({ error: 'This match centre is already linked to another fixture' });
    }

    return res.json({ fixture: db.linkFixtureMatch(req.params.id, match.id) });
  });

  // -------------------------------------------------------
  // Matches & Balls (M2)
  // -------------------------------------------------------
  app.get('/api/matches', (_req, res) => {
    const matches = db.listMatches().map(hydrateMatch);
    return res.json({ matches });
  });

  app.get('/api/matches/:id', (req, res) => {
    const match = db.getMatch(req.params.id);
    if (!match) return res.status(404).json({ error: 'Match not found' });
    return res.json({ match: hydrateMatch(match) });
  });

  // Bootstrap returns the active-cycle feed and its replay cursor together.
  // The client reconnects from this cursor to receive deliveries committed
  // after the bootstrap response without missing the initial-load window.
  app.get('/api/matches/:id/bootstrap', (req, res) => {
    const match = db.getMatch(req.params.id);
    if (!match) return res.status(404).json({ error: 'Match not found' });

    if (req.query.recent !== undefined) {
      const recent = typeof req.query.recent === 'string' && /^(0|[1-9]\d*)$/.test(req.query.recent)
        ? Number(req.query.recent) : NaN;
      if (!Number.isSafeInteger(recent) || recent < 1 || recent > 500) {
        return res.status(400).json({ error: 'recent must be an integer between 1 and 500' });
      }
      const page = db.getRecentCycleBalls(match.id, match.cycle, recent + 1);
      const hasOlderBalls = page.length > recent;
      return res.json({
        match: hydrateMatch(match),
        cycle: match.cycle,
        lastSeq: match.lastSeq,
        balls: hasOlderBalls ? page.slice(0, recent) : page,
        hasOlderBalls,
      });
    }

    const balls = db.getCycleBalls(match.id, match.cycle);
    return res.json({
      match: hydrateMatch(match),
      cycle: match.cycle,
      lastSeq: match.lastSeq,
      balls,
    });
  });

  app.get('/api/matches/:id/balls', (req, res) => {
    const match = db.getMatch(req.params.id);
    if (!match) return res.status(404).json({ error: 'Match not found' });

    const parseNonNegativeCursor = (raw, name) => {
      if (raw === undefined) return name === 'since' ? 0 : null;
      if (
        typeof raw !== 'string' ||
        !/^(0|[1-9]\d*)$/.test(raw) ||
        !Number.isSafeInteger(Number(raw))
      ) return NaN;
      return Number(raw);
    };
    const since = parseNonNegativeCursor(req.query.since, 'since');
    if (!Number.isSafeInteger(since) || since < 0) {
      return res.status(400).json({ error: 'since must be a non-negative safe integer sequence number' });
    }

    const before = parseNonNegativeCursor(req.query.before, 'before');
    if (req.query.before !== undefined && (!Number.isSafeInteger(before) || before < 1)) {
      return res.status(400).json({ error: 'before must be a positive safe integer sequence number' });
    }
    if (req.query.before !== undefined && (req.query.since !== undefined || req.query.limit === undefined)) {
      return res.status(400).json({ error: 'before pagination requires limit and cannot be combined with since' });
    }

    // Supplying limit opts into bounded cursor pagination. Omitting it keeps
    // the backwards-compatible complete-history response for existing clients.
    if (req.query.limit !== undefined) {
      const limit = parseNonNegativeCursor(req.query.limit, 'limit');
      if (!Number.isSafeInteger(limit) || limit < 1 || limit > 5000) {
        return res.status(400).json({ error: 'limit must be an integer between 1 and 5000' });
      }
      if (req.query.before !== undefined) {
        const page = db.getBallsBefore(match.id, match.cycle, before, limit + 1);
        const hasMore = page.length > limit;
        const balls = hasMore ? page.slice(0, limit) : page;
        const nextCursor = hasMore && balls.length ? balls[balls.length - 1].seq : null;
        return res.json({ balls, nextCursor, hasMore, direction: 'older' });
      }
      const page = db.getBallsSince(match.id, since, limit + 1);
      const hasMore = page.length > limit;
      const balls = hasMore ? page.slice(0, limit) : page;
      const nextCursor = hasMore && balls.length ? balls[balls.length - 1].seq : null;
      return res.json({ balls, nextCursor, hasMore });
    }

    // Complete history remains available to legacy clients; fetch in bounded
    // database batches to avoid truncating long-running match histories.
    const pageSize = 5000;
    const balls = [];
    let cursor = since;
    while (true) {
      const page = db.getBallsSince(match.id, cursor, pageSize);
      if (page.length === 0) break;
      balls.push(...page);
      cursor = page[page.length - 1].seq;
      if (page.length < pageSize) break;
    }
    return res.json({ balls });
  });

  app.get('/api/matches/:id/snapshots', (req, res) => {
    const match = db.getMatch(req.params.id);
    if (!match) return res.status(404).json({ error: 'Match not found' });
    return res.json({
      matchId: match.id,
      cycle: match.cycle,
      snapshots: db.getMatchSnapshots(match.id, match.cycle),
    });
  });

  app.get('/api/matches/:id/moments', (req, res) => {
    const match = db.getMatch(req.params.id);
    if (!match) return res.status(404).json({ error: 'Match not found' });
    const cycleBalls = db.getCycleBalls(match.id, match.cycle);
    const moments = cycleBalls
      .filter((ball) => ball.isWicket || ball.batterRuns === 4 || ball.batterRuns === 6 || ball.totalRuns >= 4)
      .map((ball) => {
        const headline = ball.isWicket
          ? `WICKET: ${ball.dismissedBatter || ball.batter} dismissed by ${ball.bowler}`
          : ball.batterRuns === 6
            ? `SIX: ${ball.batter} off ${ball.bowler}`
            : ball.batterRuns === 4
              ? `FOUR: ${ball.batter} off ${ball.bowler}`
              : `${ball.totalRuns} runs: ${ball.batter} off ${ball.bowler}`;
        return {
          id: ball.id,
          seq: ball.seq,
          innings: ball.innings,
          over: ball.over,
          ballInOver: ball.ballInOver,
          headline,
          commentary: ball.commentary,
          runs: ball.totalRuns,
          isWicket: ball.isWicket,
          shareText: `${match.title} · Innings ${ball.innings}, Over ${ball.over}, Ball ${ball.ballInOver}: ${headline}. ${ball.commentary}`,
        };
      })
      .sort((a, b) => Number(b.isWicket) - Number(a.isWicket) || b.runs - a.runs || b.seq - a.seq)
      .slice(0, 8);
    return res.json({ matchId: match.id, cycle: match.cycle, moments });
  });

  // Career profile derived from this application's recorded delivery history.
  app.get('/api/players/:name/stats', (req, res) => {
    const name = String(req.params.name || '').trim();
    if (!name || name.length > 100) return res.status(400).json({ error: 'Player name must be between 1 and 100 characters' });
    const stats = db.getPlayerCareerStats(name);
    return res.json({ profile: stats });
  });

  // Full-cycle analytics are aggregated server-side so charts are not limited
  // to the most recent 120 deliveries retained by the live client feed.
  app.get('/api/matches/:id/analytics', (req, res) => {
    const match = db.getMatch(req.params.id);
    if (!match) return res.status(404).json({ error: 'Match not found' });
    const balls = db.getCycleBalls(match.id, match.cycle);
    return res.json({
      matchId: match.id,
      cycle: match.cycle,
      analytics: buildMatchAnalytics(balls),
    });
  });

  // Downloadable, delivery-grounded CSV report. Formula-like text is neutralized by reporting.js.
  app.get('/api/matches/:id/report.csv', (req, res) => {
    const match = db.getMatch(req.params.id);
    if (!match) return res.status(404).json({ error: 'Match not found' });
    const deliveries = db.getCycleBalls(match.id, match.cycle);
    const state = computeMatchState(match, deliveries);
    const csv = buildMatchReportCsv(match, deliveries, state);
    const safeId = String(match.id).replace(/[^a-zA-Z0-9_-]/g, '_');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="krikbuzz-${safeId}-cycle-${match.cycle}.csv"`);
    return res.send(csv);
  });

  // Deterministic, transparent match intelligence (not a calibrated prediction).
  app.get('/api/matches/:id/intelligence', (req, res) => {
    const match = db.getMatch(req.params.id);
    if (!match) return res.status(404).json({ error: 'Match not found' });
    const cycleBalls = db.getCycleBalls(match.id, match.cycle);
    const state = computeMatchState(match, cycleBalls);
    const calibrationKnots = winProbabilityCalibration?.knots || null;
    const probability = calculateChaseProbability(match, state, calibrationKnots);
    return res.json({
      matchId: match.id,
      cycle: match.cycle,
      generatedAt: new Date().toISOString(),
      probability,
      whatIf: buildWhatIfScenarios(match, state, calibrationKnots),
      disclaimer: calibrationKnots
        ? 'Probability is adjusted by the configured match-grouped isotonic calibration artifact. Validate its source data and holdout metrics before relying on it; not betting advice.'
        : 'Heuristic estimate based on this match scorecard only. Not statistically calibrated and not betting advice.',
    });
  });

  app.get('/api/matches/:id/innings-summaries', (req, res) => {
    const match = db.getMatch(req.params.id);
    if (!match) return res.status(404).json({ error: 'Match not found' });
    return res.json({ summaries: db.getInningsSummaries(match.id, match.cycle) });
  });

  // -------------------------------------------------------
  // Predictions & Leaderboard (M4)
  // -------------------------------------------------------
  app.post('/api/matches/:id/predictions', requireAuth, (req, res) => {
    const match = db.getMatch(req.params.id);
    if (!match) return res.status(404).json({ error: 'Match not found' });

    const innings = Number(req.body?.innings);
    const over = Number(req.body?.over);
    const bucket = String(req.body?.bucket || '').trim();

    if (!Number.isInteger(innings) || (innings !== 1 && innings !== 2)) {
      return res.status(400).json({ error: 'innings must be 1 or 2' });
    }
    if (!Number.isInteger(over) || over < 1 || over > match.maxOvers) {
      return res.status(400).json({ error: `over must be an integer between 1 and ${match.maxOvers}` });
    }
    if (!isValidBucket(bucket)) {
      return res.status(400).json({ error: 'bucket must be one of "0-5", "6-10", "11+"' });
    }

    const cycleBalls = db.getCycleBalls(match.id, match.cycle);
    const matchState = computeMatchState(match, cycleBalls);
    const lock = isOverLocked({
      innings,
      over,
      cycleBalls,
      matchState,
      maxOvers: match.maxOvers,
    });
    if (lock.locked) {
      return res.status(409).json({ error: lock.reason, locked: true });
    }

    try {
      const row = db.createPrediction({
        matchId: match.id,
        cycle: match.cycle,
        userId: req.user.id,
        innings,
        over,
        bucket,
      });

      return res.status(201).json({
        prediction: {
          id: row.id,
          matchId: row.match_id,
          cycle: row.cycle,
          innings: row.innings,
          over: row.over,
          bucket: row.bucket,
          scored: Boolean(row.scored),
          points: row.points,
          actualRuns: row.actual_runs,
          actualBucket: row.actual_bucket,
          createdAt: row.created_at,
        },
      });
    } catch (err) {
      if (String(err.message).includes('UNIQUE constraint')) {
        return res.status(409).json({
          error: `You already submitted a prediction for innings ${innings}, over ${over}`,
          duplicate: true,
        });
      }
      throw err;
    }
  });

  app.get('/api/matches/:id/predictions/me', requireAuth, (req, res) => {
    const match = db.getMatch(req.params.id);
    if (!match) return res.status(404).json({ error: 'Match not found' });

    const rows = db.getUserPredictions(match.id, req.user.id, match.cycle);
    return res.json({
      cycle: match.cycle,
      predictions: rows.map((r) => ({
        id: r.id,
        innings: r.innings,
        over: r.over,
        bucket: r.bucket,
        scored: Boolean(r.scored),
        points: r.points,
        actualRuns: r.actual_runs,
        actualBucket: r.actual_bucket,
        createdAt: r.created_at,
      })),
    });
  });

  app.get('/api/matches/:id/leaderboard', (req, res) => {
    const match = db.getMatch(req.params.id);
    if (!match) return res.status(404).json({ error: 'Match not found' });
    return res.json({
      matchId: match.id,
      leaderboard: db.getLeaderboard(match.id),
    });
  });

  // -------------------------------------------------------
  // Persist one fantasy XI per authenticated fan, match and match cycle.
  app.get('/api/matches/:id/fantasy-team', requireAuth, (req, res) => {
    const match = db.getMatch(req.params.id);
    if (!match) return res.status(404).json({ error: 'Match not found' });
    return res.json({ team: db.getFantasyTeam(match.id, match.cycle, req.user.id) });
  });

  app.put('/api/matches/:id/fantasy-team', requireAuth, (req, res) => {
    const match = db.getMatch(req.params.id);
    if (!match) return res.status(404).json({ error: 'Match not found' });
    const { teamName = 'My Fantasy XI', players, captain, viceCaptain } = req.body || {};
    const available = new Set([...(match.teamA?.players || []), ...(match.teamB?.players || [])]);
    if (typeof teamName !== 'string' || !teamName.trim() || teamName.trim().length > 40) {
      return res.status(400).json({ error: 'Team name must be between 1 and 40 characters' });
    }
    if (!Array.isArray(players) || players.length !== 11 || new Set(players).size !== 11 ||
        players.some((name) => typeof name !== 'string' || !available.has(name))) {
      return res.status(400).json({ error: 'Select exactly 11 distinct players from this match' });
    }
    if (typeof captain !== 'string' || typeof viceCaptain !== 'string' ||
        captain === viceCaptain || !players.includes(captain) || !players.includes(viceCaptain)) {
      return res.status(400).json({ error: 'Captain and vice-captain must be different selected players' });
    }
    const team = db.saveFantasyTeam({ matchId: match.id, cycle: match.cycle, userId: req.user.id,
      teamName: teamName.trim(), players, captain, viceCaptain });
    return res.status(200).json({ team });
  });

  app.delete('/api/matches/:id/fantasy-team', requireAuth, (req, res) => {
    const match = db.getMatch(req.params.id);
    if (!match) return res.status(404).json({ error: 'Match not found' });
    const deleted = db.deleteFantasyTeam(match.id, match.cycle, req.user.id);
    return res.json({ deleted });
  });

  // Fan Match Polls
  // -------------------------------------------------------
  app.get('/api/matches/:id/poll', optionalAuth, (req, res) => {
    const match = db.getMatch(req.params.id);
    if (!match) return res.status(404).json({ error: 'Match not found' });
    return res.json({ poll: db.getActivePoll(match.id, req.user?.id || null) });
  });

  app.get('/api/matches/:id/polls', optionalAuth, (req, res) => {
    const match = db.getMatch(req.params.id);
    if (!match) return res.status(404).json({ error: 'Match not found' });
    return res.json({ polls: db.getActivePolls(match.id, req.user?.id || null) });
  });

  app.get('/api/matches/:id/poll-leaderboard', (req, res) => {
    const match = db.getMatch(req.params.id);
    if (!match) return res.status(404).json({ error: 'Match not found' });
    return res.json({ matchId: match.id, leaderboard: db.getPollLeaderboard(match.id) });
  });

  app.post('/api/admin/polls/:pollId/settle', requireAuth, requireRole('admin'), async (req, res) => {
    const { correctOptionIndex } = req.body || {};
    if (!Number.isInteger(correctOptionIndex)) {
      return res.status(400).json({ error: 'correctOptionIndex must be an integer' });
    }
    try {
      const poll = db.settlePoll({
        pollId: req.params.pollId,
        correctOptionIndex,
        adminId: req.user.id,
      });
      await wsHub.broadcast({ type: 'poll_update', matchId: poll.matchId, poll });
      return res.json({ poll, leaderboard: db.getPollLeaderboard(poll.matchId) });
    } catch (err) {
      if (err.code === 'POLL_NOT_FOUND') return res.status(404).json({ error: err.message });
      if (err.code === 'INVALID_OPTION') return res.status(400).json({ error: err.message });
      if (err.code === 'POLL_ALREADY_SETTLED') return res.status(409).json({ error: err.message });
      throw err;
    }
  });

  app.post('/api/polls/:pollId/vote', requireAuth, async (req, res) => {
    const { optionIndex } = req.body || {};
    if (!Number.isInteger(optionIndex)) return res.status(400).json({ error: 'optionIndex must be an integer' });
    const poll = db.getPollById(req.params.pollId, req.user.id);
    if (!poll || poll.status !== 'active') return res.status(404).json({ error: 'Active prediction challenge not found' });
    try {
      const updated = db.castPollVote({ pollId: poll.id, userId: req.user.id, optionIndex });
      await wsHub.broadcast({ type: 'poll_update', matchId: poll.matchId, poll: updated });
      return res.status(201).json({ poll: updated });
    } catch (err) {
      if (err.code === 'INVALID_OPTION') return res.status(400).json({ error: err.message });
      if (err.code === 'POLL_CLOSED') return res.status(409).json({ error: err.message });
      if (String(err.message).includes('UNIQUE constraint')) return res.status(409).json({ error: 'You have already submitted this prediction' });
      throw err;
    }
  });

  app.post('/api/matches/:id/poll/vote', requireAuth, async (req, res) => {
    const match = db.getMatch(req.params.id);
    if (!match) return res.status(404).json({ error: 'Match not found' });
    const { optionIndex } = req.body || {};
    if (!Number.isInteger(optionIndex)) {
      return res.status(400).json({ error: 'optionIndex must be an integer' });
    }
    const poll = db.getActivePoll(match.id, req.user.id);
    if (!poll) return res.status(404).json({ error: 'No active poll for this match' });
    if (poll.myVote !== null) return res.status(409).json({ error: 'You have already voted in this poll' });
    try {
      const updated = db.castPollVote({ pollId: poll.id, userId: req.user.id, optionIndex });
      await wsHub.broadcast({ type: 'poll_update', matchId: match.id, poll: updated });
      return res.status(201).json({ poll: updated });
    } catch (err) {
      if (err.code === 'INVALID_OPTION') return res.status(400).json({ error: err.message });
      if (err.code === 'POLL_CLOSED') return res.status(409).json({ error: err.message });
      if (String(err.message).includes('UNIQUE constraint')) {
        return res.status(409).json({ error: 'You have already voted in this poll' });
      }
      throw err;
    }
  });

  // -------------------------------------------------------
  // Fan Chat (M5)
  // -------------------------------------------------------
  app.get('/api/matches/:id/chat', (req, res) => {
    const match = db.getMatch(req.params.id);
    if (!match) return res.status(404).json({ error: 'Match not found' });
    return res.json({ messages: db.getRecentChatMessages(match.id, 60) });
  });

  app.post('/api/matches/:id/chat', requireAuth, async (req, res) => {
    const match = db.getMatch(req.params.id);
    if (!match) return res.status(404).json({ error: 'Match not found' });

    if (typeof req.body?.text !== 'string') {
      return res.status(400).json({ error: 'Chat message text must be a string' });
    }
    const text = req.body.text.trim();
    if (!text) {
      return res.status(400).json({ error: 'Chat message text is required' });
    }
    if (text.length > 300) {
      return res.status(400).json({ error: 'Message cannot exceed 300 characters' });
    }

    // Charge every chat attempt before moderation so abusive or repeated requests
    // cannot bypass the quota or trigger unbounded paid moderation calls.
    let rate;
    try {
      rate = await chatLimiter.check(`${match.id}:${req.user.id}`);
    } catch (err) {
      console.error('[Chat rate-limit error]', err.message);
      return res.status(503).json({ error: 'Chat protection is temporarily unavailable. Please retry shortly.' });
    }
    if (!rate.allowed) {
      res.set('Retry-After', String(rate.retryAfterSec));
      return res.status(429).json({
        error: `Rate limit exceeded: max ${config.chatRateLimitMax} messages per ${Math.round(config.chatRateLimitWindowMs / 1000)} seconds`,
        retryAfterSec: rate.retryAfterSec,
      });
    }

    // Run deterministic checks first, then remote AI moderation when configured.
    const mod = await moderateMessage(text, aiService);
    if (mod.unavailable) {
      return res.status(503).json({ error: mod.reason, category: mod.category, provider: mod.provider });
    }
    if (!mod.allowed) {
      return res.status(422).json({
        error: mod.reason,
        flagged: true,
        category: mod.category,
        provider: mod.provider,
      });
    }

    const message = db.insertChatMessage({
      matchId: match.id,
      userId: req.user.id,
      userName: req.user.name,
      userRole: req.user.role,
      text,
    });

    await wsHub.broadcast({
      type: 'chat',
      matchId: match.id,
      message,
    });

    return res.status(201).json({
      message,
      rateLimit: { remaining: rate.remaining, limit: rate.limit },
    });
  });

  // -------------------------------------------------------
  // Ask the Match AI (M6b)
  // -------------------------------------------------------
  app.post('/api/matches/:id/ask', optionalAuth, async (req, res) => {
    const match = db.getMatch(req.params.id);
    if (!match) return res.status(404).json({ error: 'Match not found' });

    if (typeof req.body?.question !== 'string') {
      return res.status(400).json({ error: 'question must be a string' });
    }
    const question = req.body.question.trim();
    if (!question) {
      return res.status(400).json({ error: 'question is required' });
    }
    if (question.length > 500) {
      return res.status(400).json({ error: 'Question cannot exceed 500 characters' });
    }

    const cycleBalls = db.getCycleBalls(match.id, match.cycle);
    const state = computeMatchState(match, cycleBalls);
    const facts = buildMatchFacts(match, state, cycleBalls);

    const result = await aiService.askMatch(question, facts);
    return res.json(result);
  });

  // Admin-only delivery correction. Original values remain in an immutable audit trail.
  app.get('/api/admin/matches/:id/corrections', requireAuth, requireRole('admin'), (req, res) => {
    const match = db.getMatch(req.params.id);
    if (!match) return res.status(404).json({ error: 'Match not found' });
    return res.json({ matchId: match.id, cycle: match.cycle, corrections: db.getBallCorrections(match.id, match.cycle) });
  });

  app.get('/api/admin/matches/:id/correction-analytics', requireAuth, requireRole('admin'), (req, res) => {
    const match = db.getMatch(req.params.id);
    if (!match) return res.status(404).json({ error: 'Match not found' });
    const deliveries = db.getCycleBalls(match.id, match.cycle);
    return res.json(db.getBallCorrectionAnalytics(match.id, match.cycle, deliveries.length));
  });

  app.post('/api/admin/matches/:id/deliveries/:ballId/correct', requireAuth, requireRole('admin'), async (req, res) => {
    const match = db.getMatch(req.params.id);
    if (!match) return res.status(404).json({ error: 'Match not found' });
    const body = req.body || {};
    if (typeof body.reason !== 'string' || body.reason.trim().length < 5 || body.reason.trim().length > 300) return res.status(400).json({ error: 'reason must contain 5 to 300 characters' });
    if (!Number.isInteger(body.runs) || body.runs < 0 || body.runs > 6) return res.status(400).json({ error: 'runs must be an integer between 0 and 6' });
    const extraTypes = [null, 'wide', 'noball', 'bye', 'legbye'];
    if (body.extraType !== undefined && !extraTypes.includes(body.extraType)) return res.status(400).json({ error: 'extraType must be wide, noball, bye, or legbye' });
    if (typeof body.isWicket !== 'boolean') return res.status(400).json({ error: 'isWicket must be a boolean' });
    const wicketTypes = ['bowled', 'caught', 'lbw', 'stumped', 'run out', 'hit wicket'];
    if (body.isWicket && !wicketTypes.includes(body.wicketType)) return res.status(400).json({ error: 'A supported wicketType is required for a wicket' });
    if (body.isWicket && body.extraType && !(body.wicketType === 'run out' || (body.extraType === 'wide' && ['stumped', 'hit wicket'].includes(body.wicketType)))) return res.status(400).json({ error: 'Only run outs are allowed on no-balls, byes and leg-byes; wides also allow stumpings and hit-wicket dismissals' });
    if (body.isWicket && !body.extraType && body.runs !== 0) return res.status(400).json({ error: 'Wicket corrections without extras must have zero runs' });
    if (body.extraType && body.extraType !== 'noball' && body.runs < 1) return res.status(400).json({ error: 'Wide, bye, and leg-bye deliveries must carry at least one run' });
    const deliveries = db.getCycleBalls(match.id, match.cycle);
    const existing = deliveries.find((ball) => ball.id === req.params.ballId);
    if (!existing) return res.status(404).json({ error: 'Delivery not found in the active match cycle' });
    const state = computeMatchState(match, deliveries);
    const inningsState = existing.innings === 1 ? state.innings1 : state.innings2;
    if (inningsState.isComplete || match.status === 'completed') return res.status(409).json({ error: 'Completed innings or matches cannot be corrected through the live scorer' });
    const dismissedBatter = body.isWicket ? (body.dismissedBatter || existing.batter) : null;
    if (body.isWicket && ![existing.batter, existing.nonStriker].includes(dismissedBatter)) return res.status(400).json({ error: 'dismissedBatter must be the striker or non-striker recorded on this delivery' });
    if (body.isWicket && dismissedBatter === existing.nonStriker && body.wicketType !== 'run out') return res.status(400).json({ error: 'Only a run out can dismiss the non-striker in this workflow' });
    const extraType = body.extraType || null;
    const isLegal = !['wide', 'noball'].includes(extraType);
    if (isLegal) {
      const bowlerLegalBalls = deliveries.filter((ball) =>
        ball.innings === existing.innings && ball.id !== existing.id &&
        ball.bowler === existing.bowler && ball.isLegal
      ).length;
      if (bowlerLegalBalls >= maxBowlerLegalBalls(match.maxOvers)) {
        return res.status(409).json({ error: 'This correction would exceed the bowler legal-ball quota' });
      }
    }
    const legalBallsBefore = deliveries.filter((ball) => ball.innings === existing.innings && ball.seq < existing.seq && ball.isLegal).length;
    const patch = {
      isLegal,
      over: Math.floor(legalBallsBefore / 6) + 1,
      ballInOver: Math.max(1, (legalBallsBefore % 6) + (isLegal ? 1 : 0)),
      extraType,
      batterRuns: ['wide', 'bye', 'legbye'].includes(extraType) ? 0 : body.runs,
      extras: extraType === 'noball' ? 1 : (extraType ? body.runs : 0),
      totalRuns: extraType === 'noball' ? body.runs + 1 : (extraType ? body.runs : (body.isWicket ? 0 : body.runs)),
      isWicket: body.isWicket,
      wicketType: body.isWicket ? body.wicketType : null,
      dismissedBatter,
      commentary: typeof body.commentary === 'string' ? body.commentary.trim().slice(0, 500) : 'Scoring correction: ' + body.reason.trim(),
    };
    try {
      const result = db.correctLatestBall({ matchId: match.id, cycle: match.cycle, ballId: existing.id, patch, actorId: req.user.id, reason: body.reason.trim() });
      const updatedMatch = db.getMatch(match.id);
      const correctedDeliveries = db.getCycleBalls(match.id, match.cycle);
      const correctedState = computeMatchState(updatedMatch, correctedDeliveries);
      const event = { type: 'score_correction', matchId: match.id, cycle: match.cycle, seq: result.ball.seq, ball: result.ball, matchState: correctedState };
      await wsHub.broadcast(event);
      return res.json({ ...event, correction: result.correction, audit: 'immutable' });
    } catch (error) {
      const conflicts = { DELIVERY_NOT_FOUND: 'Delivery not found', ONLY_LATEST_DELIVERY_CAN_BE_CORRECTED: 'Only the latest delivery in the active cycle can be corrected', SETTLED_PREDICTIONS_PREVENT_CORRECTION: 'This over has settled fan predictions and cannot be corrected' };
      if (conflicts[error.message]) return res.status(409).json({ error: conflicts[error.message] });
      throw error;
    }
  });
  // -------------------------------------------------------
  // Admin-Only Simulator Control (M1 & Contract)
  // -------------------------------------------------------
  app.post('/api/matches/:id/simulate', requireAuth, requireRole('admin'), async (req, res) => {
    const match = db.getMatch(req.params.id);
    if (!match) return res.status(404).json({ error: 'Match not found' });

    const body = req.body || {};
    if (body.runs !== undefined && (!Number.isInteger(body.runs) || body.runs < 0 || body.runs > 6)) {
      return res.status(400).json({ error: 'runs must be an integer between 0 and 6' });
    }
    const extraTypes = [null, 'wide', 'noball', 'bye', 'legbye'];
    if (body.extraType !== undefined && !extraTypes.includes(body.extraType)) {
      return res.status(400).json({ error: 'extraType must be wide, noball, bye, or legbye' });
    }
    const wicketTypes = ['bowled', 'caught', 'lbw', 'stumped', 'run out', 'hit wicket'];
    if (body.wicketType !== undefined && !wicketTypes.includes(body.wicketType)) {
      return res.status(400).json({ error: 'wicketType is not supported' });
    }
    if (body.isWicket !== undefined && typeof body.isWicket !== 'boolean') {
      return res.status(400).json({ error: 'isWicket must be a boolean' });
    }
    if (body.isWicket && body.extraType && !(body.wicketType === 'run out' || (body.extraType === 'wide' && ['stumped', 'hit wicket'].includes(body.wicketType)))) {
      return res.status(400).json({ error: 'Only run outs are allowed on no-balls, byes and leg-byes; wides also allow stumpings and hit-wicket dismissals' });
    }
    if (body.extraType && body.extraType !== 'noball' && body.runs !== undefined && body.runs < 1) {
      return res.status(400).json({ error: 'Extra deliveries must carry at least one run' });
    }

    const liveBalls = db.getCycleBalls(match.id, match.cycle);
    const liveState = computeMatchState(match, liveBalls);
    const battingPlayers = liveState.battingTeam?.players || [];
    const bowlingPlayers = liveState.bowlingTeam?.players || [];
    const dismissedPlayers = new Set(
      liveBalls.filter((ball) => ball.innings === liveState.innings && ball.isWicket)
        .map((ball) => ball.dismissedBatter || ball.batter)
    );
    const selectedPlayers = [
      ['batter', body.batter, battingPlayers],
      ['nonStriker', body.nonStriker, battingPlayers],
      ['bowler', body.bowler, bowlingPlayers],
    ];
    for (const [field, value, roster] of selectedPlayers) {
      if (value !== undefined && (typeof value !== 'string' || !roster.includes(value))) {
        return res.status(400).json({ error: `${field} must be selected from the active team lineup` });
      }
    }
    if (body.batter && body.nonStriker && body.batter === body.nonStriker) {
      return res.status(400).json({ error: 'Striker and non-striker must be different players' });
    }
    for (const [field, value] of [['batter', body.batter], ['nonStriker', body.nonStriker]]) {
      if (value && dismissedPlayers.has(value)) {
        return res.status(400).json({ error: `${field} has already been dismissed in this innings` });
      }
    }
    if (body.dismissedBatter !== undefined) {
      const dismissed = [body.batter, body.nonStriker].filter(Boolean);
      if (!dismissed.includes(body.dismissedBatter)) {
        return res.status(400).json({ error: 'dismissedBatter must be the striker or non-striker' });
      }
      if (body.dismissedBatter === body.nonStriker && body.wicketType !== 'run out') {
        return res.status(400).json({ error: 'Only a run out can dismiss the non-striker in this workflow' });
      }
    }

    const action = body.action === undefined ? 'ball' : body.action;
    if (!['ball', 'pause', 'resume', 'new_cycle'].includes(action)) {
      return res.status(400).json({
        error: 'action must be one of "ball", "pause", "resume", or "new_cycle"',
      });
    }

    if (action === 'pause') {
      const updated = db.updateMatchStatus(match.id, 'paused');
      await wsHub.broadcast({ type: 'status', matchId: match.id, status: 'paused' });
      return res.json({ match: hydrateMatch(updated), status: 'paused' });
    }

    if (action === 'resume') {
      const updated = db.updateMatchStatus(match.id, 'live');
      await wsHub.broadcast({ type: 'status', matchId: match.id, status: 'live' });
      return res.json({ match: hydrateMatch(updated), status: 'live' });
    }

    if (action === 'new_cycle') {
      const updated = db.startNewMatchCycle(match.id);
      const hydrated = hydrateMatch(updated);
      await wsHub.broadcast({
        type: 'cycle_reset',
        matchId: match.id,
        cycle: updated.cycle,
        match: hydrated,
      });
      return res.json({ match: hydrated });
    }

    if (liveState.innings2.isComplete) {
      return res.status(409).json({ error: 'Match cycle is complete; start a new cycle explicitly before scoring again' });
    }
    const requestedCount = body.count === undefined ? 1 : Number(body.count);
    if (!Number.isInteger(requestedCount) || requestedCount < 1 || requestedCount > 12) {
      return res.status(400).json({ error: 'count must be an integer between 1 and 12' });
    }
    const count = requestedCount;
    if (count > 1 && (
      body.isWicket === true || body.batter !== undefined ||
      body.nonStriker !== undefined || body.dismissedBatter !== undefined
    )) {
      return res.status(400).json({
        error: 'Multi-delivery batches cannot pin batter positions or repeat a wicket; submit those deliveries individually',
      });
    }
    if (body.bowler) {
      const bowlerLegalBalls = liveBalls.filter((ball) =>
        ball.innings === liveState.innings && ball.bowler === body.bowler && ball.isLegal
      ).length;
      const remainingLegalBalls = maxBowlerLegalBalls(match.maxOvers) - bowlerLegalBalls;
      if (count > remainingLegalBalls) {
        return res.status(409).json({
          error: `This batch could exceed the maximum legal-ball quota for this bowler; only ${remainingLegalBalls} legal delivery slots remain`,
        });
      }
    }
    const coordinateFields = [['shotAngle', 0, 359.9], ['shotDistance', 0, 120], ['pitchX', 0, 100], ['pitchY', 0, 100]];
    const coordinates = {};
    for (const [field, min, max] of coordinateFields) {
      if (body[field] === undefined || body[field] === null || body[field] === '') continue;
      const value = Number(body[field]);
      if (!Number.isFinite(value) || value < min || value > max) {
        return res.status(400).json({ error: field + ' must be a finite number between ' + min + ' and ' + max });
      }
      coordinates[field] = value;
    }
    if ((coordinates.shotAngle === undefined) !== (coordinates.shotDistance === undefined)) {
      return res.status(400).json({ error: 'shotAngle and shotDistance must be supplied together' });
    }
    if ((coordinates.pitchX === undefined) !== (coordinates.pitchY === undefined)) {
      return res.status(400).json({ error: 'pitchX and pitchY must be supplied together' });
    }
    const results = [];
    for (let i = 0; i < count; i++) {
      const simRes = await simulator.bowlOneBall(match.id, {
        runs: body.runs,
        isWicket: body.isWicket,
        wicketType: body.wicketType,
        extraType: body.extraType,
        batter: body.batter,
        nonStriker: body.nonStriker,
        bowler: body.bowler,
        dismissedBatter: body.dismissedBatter,
        ...coordinates,
      });
      results.push(simRes);
    }

    const latest = results[results.length - 1];
    return res.status(201).json({
      simulatedCount: results.length,
      ball: latest.ball,
      balls: results.map((r) => r.ball),
      match: latest.match,
    });
  });

  // Unknown API route -> JSON 404
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found' });
  });

  // Serve built React PWA frontend when available
  if (fs.existsSync(config.clientDistDir)) {
    app.use(express.static(config.clientDistDir));
    app.get(/.*/, (_req, res) => {
      res.sendFile(path.join(config.clientDistDir, 'index.html'));
    });
  } else {
    app.get('/', (_req, res) => {
      res.json({
        name: 'Krikbuzz Live API',
        status: 'ok',
        message: 'Frontend not built yet. Run `npm run build` from project root or `npm run dev` in client/.',
      });
    });
  }

  // Error handler
  app.use((err, _req, res, _next) => {
    console.error('[API Error]', err);
    res.status(500).json({ error: 'Internal server error' });
  });

  return { app, chatLimiter, authLimiter };
}
