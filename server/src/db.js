import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { hashPassword } from './auth.js';

export function createDatabase(config) {
  const dir = path.dirname(config.dbPath);
  if (config.dbPath !== ':memory:' && !fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const db = new DatabaseSync(config.dbPath);

  if (config.dbPath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
    db.exec('PRAGMA synchronous = NORMAL;');
  }
  db.exec('PRAGMA foreign_keys = ON;');

  // Schema
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      name TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('fan', 'admin')) DEFAULT 'fan',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS matches (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      format TEXT NOT NULL DEFAULT 'T5',
      venue TEXT NOT NULL,
      max_overs INTEGER NOT NULL DEFAULT 5,
      team_a_json TEXT NOT NULL,
      team_b_json TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('live', 'paused', 'completed')) DEFAULT 'live',
      cycle INTEGER NOT NULL DEFAULT 1,
      last_seq INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS tournaments (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      format TEXT NOT NULL,
      season TEXT NOT NULL DEFAULT '',
      organizer TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'upcoming' CHECK(status IN ('upcoming', 'ongoing', 'completed')),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS fixtures (
      id TEXT PRIMARY KEY,
      tournament_id TEXT NOT NULL,
      team_a_json TEXT NOT NULL,
      team_b_json TEXT NOT NULL,
      venue TEXT NOT NULL DEFAULT '',
      scheduled_at TEXT,
      status TEXT NOT NULL DEFAULT 'scheduled' CHECK(status IN ('scheduled', 'live', 'completed', 'abandoned')),
      match_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (tournament_id) REFERENCES tournaments(id) ON DELETE CASCADE,
      FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE SET NULL
    );
    CREATE INDEX IF NOT EXISTS idx_fixtures_tournament_schedule
      ON fixtures(tournament_id, scheduled_at);

    CREATE TABLE IF NOT EXISTS balls (
      id TEXT PRIMARY KEY,
      match_id TEXT NOT NULL,
      cycle INTEGER NOT NULL DEFAULT 1,
      seq INTEGER NOT NULL,
      innings INTEGER NOT NULL,
      over INTEGER NOT NULL,
      ball_in_over INTEGER NOT NULL,
      is_legal INTEGER NOT NULL DEFAULT 1,
      extra_type TEXT,
      batter_runs INTEGER NOT NULL DEFAULT 0,
      extras INTEGER NOT NULL DEFAULT 0,
      total_runs INTEGER NOT NULL DEFAULT 0,
      is_wicket INTEGER NOT NULL DEFAULT 0,
      wicket_type TEXT,
      dismissed_batter TEXT,
      shot_angle REAL,
      shot_distance REAL,
      pitch_x REAL,
      pitch_y REAL,
      batter TEXT NOT NULL,
      non_striker TEXT NOT NULL,
      bowler TEXT NOT NULL,
      commentary TEXT NOT NULL DEFAULT '',
      ai_generated INTEGER NOT NULL DEFAULT 0,
      timestamp TEXT NOT NULL,
      FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE,
      UNIQUE(match_id, seq)
    );

    CREATE INDEX IF NOT EXISTS idx_balls_match_seq ON balls(match_id, seq);
    CREATE INDEX IF NOT EXISTS idx_balls_match_cycle_seq ON balls(match_id, cycle, seq);

    CREATE TABLE IF NOT EXISTS ball_corrections (
      id TEXT PRIMARY KEY,
      match_id TEXT NOT NULL,
      ball_id TEXT NOT NULL,
      cycle INTEGER NOT NULL,
      seq INTEGER NOT NULL,
      actor_id TEXT NOT NULL,
      reason TEXT NOT NULL,
      before_json TEXT NOT NULL,
      after_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE,
      FOREIGN KEY (ball_id) REFERENCES balls(id) ON DELETE CASCADE,
      FOREIGN KEY (actor_id) REFERENCES users(id)
    );
    CREATE INDEX IF NOT EXISTS idx_ball_corrections_match_seq
      ON ball_corrections(match_id, cycle, seq, created_at);

    CREATE TABLE IF NOT EXISTS predictions (
      id TEXT PRIMARY KEY,
      match_id TEXT NOT NULL,
      cycle INTEGER NOT NULL DEFAULT 1,
      user_id TEXT NOT NULL,
      innings INTEGER NOT NULL,
      over INTEGER NOT NULL,
      bucket TEXT NOT NULL CHECK(bucket IN ('0-5', '6-10', '11+')),
      scored INTEGER NOT NULL DEFAULT 0,
      points INTEGER,
      actual_runs INTEGER,
      actual_bucket TEXT,
      created_at TEXT NOT NULL,
      scored_at TEXT,
      FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      UNIQUE(match_id, cycle, user_id, innings, over)
    );

    CREATE INDEX IF NOT EXISTS idx_predictions_match_cycle ON predictions(match_id, cycle);
    CREATE INDEX IF NOT EXISTS idx_predictions_lookup ON predictions(match_id, cycle, innings, over, scored);

    CREATE TABLE IF NOT EXISTS chat_messages (
      id TEXT PRIMARY KEY,
      match_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      user_name TEXT NOT NULL,
      user_role TEXT NOT NULL,
      text TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_chat_match_time ON chat_messages(match_id, created_at);

    CREATE TABLE IF NOT EXISTS innings_summaries (
      id TEXT PRIMARY KEY,
      match_id TEXT NOT NULL,
      cycle INTEGER NOT NULL,
      innings INTEGER NOT NULL,
      team_name TEXT NOT NULL,
      score_line TEXT NOT NULL,
      summary TEXT NOT NULL,
      highlights_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE,
      UNIQUE(match_id, cycle, innings)
    );

    CREATE TABLE IF NOT EXISTS fan_polls (
      id TEXT PRIMARY KEY,
      match_id TEXT NOT NULL,
      cycle INTEGER NOT NULL,
      question TEXT NOT NULL,
      options_json TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'closed')),
      correct_option_index INTEGER,
      settled_by TEXT,
      settled_at TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE,
      FOREIGN KEY (settled_by) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS fan_poll_votes (
      id TEXT PRIMARY KEY,
      poll_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      option_index INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (poll_id) REFERENCES fan_polls(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      UNIQUE(poll_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS match_snapshots (
      id TEXT PRIMARY KEY,
      match_id TEXT NOT NULL,
      cycle INTEGER NOT NULL,
      seq INTEGER NOT NULL,
      innings INTEGER NOT NULL,
      snapshot_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE,
      UNIQUE(match_id, cycle, seq)
    );

    CREATE INDEX IF NOT EXISTS idx_snapshots_match_cycle_seq
      ON match_snapshots(match_id, cycle, seq);


    CREATE TABLE IF NOT EXISTS fantasy_teams (
      id TEXT PRIMARY KEY,
      match_id TEXT NOT NULL,
      cycle INTEGER NOT NULL,
      user_id TEXT NOT NULL,
      team_name TEXT NOT NULL,
      players_json TEXT NOT NULL,
      captain TEXT NOT NULL,
      vice_captain TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      UNIQUE(match_id, cycle, user_id)
    );
    CREATE INDEX IF NOT EXISTS idx_fantasy_teams_match_cycle ON fantasy_teams(match_id, cycle);

    CREATE TABLE IF NOT EXISTS push_subscriptions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      match_id TEXT NOT NULL,
      endpoint TEXT NOT NULL UNIQUE,
      p256dh TEXT NOT NULL,
      auth TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_push_subscriptions_match
      ON push_subscriptions(match_id);
  `);

  // Additive poll-settlement migration for databases created before challenge scoring.
  const pollColumns = new Set(db.prepare('PRAGMA table_info(fan_polls)').all().map((column) => column.name));
  for (const [column, type] of [['correct_option_index', 'INTEGER'], ['settled_by', 'TEXT'], ['settled_at', 'TEXT']]) {
    if (!pollColumns.has(column)) db.exec(`ALTER TABLE fan_polls ADD COLUMN ${column} ${type}`);
  }

  // Additive migration: older deliveries remain NULL until a scorer records coordinates.
  const ballColumns = new Set(db.prepare('PRAGMA table_info(balls)').all().map((column) => column.name));
  for (const [column, type] of [['shot_angle', 'REAL'], ['shot_distance', 'REAL'], ['pitch_x', 'REAL'], ['pitch_y', 'REAL']]) {
    if (!ballColumns.has(column)) db.exec(`ALTER TABLE balls ADD COLUMN ${column} ${type}`);
  }

  function seed() {
    const now = new Date().toISOString();

    // Keep the two application-owned demo accounts aligned with the
    // effective environment configuration on every startup. This matters
    // when deployment secrets are rotated while the SQLite volume persists.
    db.prepare(
      `INSERT INTO users (id, email, password_hash, name, role, created_at)
       VALUES (?, ?, ?, ?, 'admin', ?)
       ON CONFLICT(id) DO UPDATE SET
         email = excluded.email,
         password_hash = excluded.password_hash,
         name = excluded.name,
         role = 'admin'`
    ).run(
      'user-admin',
      config.adminEmail,
      hashPassword(config.adminPassword),
      config.adminName,
      now
    );

    db.prepare(
      `INSERT INTO users (id, email, password_hash, name, role, created_at)
       VALUES (?, ?, ?, ?, 'fan', ?)
       ON CONFLICT(id) DO UPDATE SET
         email = excluded.email,
         password_hash = excluded.password_hash,
         name = excluded.name,
         role = 'fan'`
    ).run(
      'user-fan-demo',
      config.fanEmail,
      hashPassword(config.fanPassword),
      config.fanName,
      now
    );

    // Seed always-live demo match
    const demoTeamA = {
      name: 'India',
      shortName: 'IND',
      color: '#2563EB',
      accent: '#F59E0B',
      flag: '🇮🇳',
      players: [
        'Rohit Sharma',
        'Yashasvi Jaiswal',
        'Virat Kohli',
        'Suryakumar Yadav',
        'Hardik Pandya',
        'Rishabh Pant',
        'Ravindra Jadeja',
        'Axar Patel',
        'Jasprit Bumrah',
        'Arshdeep Singh',
        'Kuldeep Yadav',
      ],
    };

    const demoTeamB = {
      name: 'Australia',
      shortName: 'AUS',
      color: '#EAB308',
      accent: '#15803D',
      flag: '🇦🇺',
      players: [
        'Travis Head',
        'Mitchell Marsh',
        'Glenn Maxwell',
        'Steve Smith',
        'Marcus Stoinis',
        'Tim David',
        'Matthew Wade',
        'Pat Cummins',
        'Mitchell Starc',
        'Josh Hazlewood',
        'Adam Zampa',
      ],
    };

    const existingDemo = db.prepare('SELECT id FROM matches WHERE id = ?').get('demo');
    if (!existingDemo) {
      db.prepare(
        `INSERT INTO matches (id, title, format, venue, max_overs, team_a_json, team_b_json, status, cycle, last_seq, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'live', 1, 0, ?, ?)`
      ).run(
        'demo',
        'India vs Australia · Live T5',
        `T${config.demoOvers}`,
        'Wankhede Stadium, Mumbai',
        config.demoOvers,
        JSON.stringify(demoTeamA),
        JSON.stringify(demoTeamB),
        now,
        now
      );
    }

    // Seed second showcase match (manual / admin simulated)
    const rcb = {
      name: 'Royal Challengers Bengaluru',
      shortName: 'RCB',
      color: '#DC2626',
      accent: '#FACC15',
      flag: '🔴',
      players: [
        'Virat Kohli',
        'Phil Salt',
        'Rajat Patidar',
        'Liam Livingstone',
        'Jitesh Sharma',
        'Tim David',
        'Krunal Pandya',
        'Bhuvneshwar Kumar',
        'Josh Hazlewood',
        'Yash Dayal',
        'Suyash Sharma',
      ],
    };
    const mi = {
      name: 'Mumbai Indians',
      shortName: 'MI',
      color: '#1D4ED8',
      accent: '#38BDF8',
      flag: '🔵',
      players: [
        'Rohit Sharma',
        'Ryan Rickelton',
        'Suryakumar Yadav',
        'Tilak Varma',
        'Hardik Pandya',
        'Naman Dhir',
        'Mitchell Santner',
        'Deepak Chahar',
        'Jasprit Bumrah',
        'Trent Boult',
        'Karn Sharma',
      ],
    };

    const existingRcbMi = db.prepare('SELECT id FROM matches WHERE id = ?').get('rcb-mi');
    if (!existingRcbMi) {
      db.prepare(
        `INSERT INTO matches (id, title, format, venue, max_overs, team_a_json, team_b_json, status, cycle, last_seq, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'paused', 1, 0, ?, ?)`
      ).run(
        'rcb-mi',
        'RCB vs MI · Rivalry Clash',
        'T5',
        'M. Chinnaswamy Stadium, Bengaluru',
        5,
        JSON.stringify(rcb),
        JSON.stringify(mi),
        now,
        now
      );
    }
  }

  seed();

  // Seed match winner, player-of-match and top-run-scorer fan challenges.
  for (const match of db.prepare('SELECT id, cycle, team_a_json, team_b_json FROM matches').all()) {
    const teamA = JSON.parse(match.team_a_json);
    const teamB = JSON.parse(match.team_b_json);
    const players = [...new Set([...(teamA.players || []), ...(teamB.players || [])])];
    const challenges = [
      [`poll-${match.id}-${match.cycle}`, 'Who will win this match?', [teamA.shortName, teamB.shortName]],
      [`poll-${match.id}-${match.cycle}-potm`, 'Who will be Player of the Match?', players],
      [`poll-${match.id}-${match.cycle}-top-scorer`, 'Who will score the most runs?', players],
    ];
    for (const [id, question, options] of challenges) {
      db.prepare('INSERT OR IGNORE INTO fan_polls (id, match_id, cycle, question, options_json, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(id, match.id, match.cycle, question, JSON.stringify(options), 'active', new Date().toISOString());
    }
  }

  function mapMatch(row) {
    if (!row) return null;
    return {
      id: row.id,
      title: row.title,
      format: row.format,
      venue: row.venue,
      maxOvers: row.max_overs,
      teamA: JSON.parse(row.team_a_json),
      teamB: JSON.parse(row.team_b_json),
      status: row.status,
      cycle: row.cycle,
      lastSeq: row.last_seq,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  function mapBall(row) {
    if (!row) return null;
    return {
      id: row.id,
      matchId: row.match_id,
      cycle: row.cycle,
      seq: row.seq,
      innings: row.innings,
      over: row.over,
      ballInOver: row.ball_in_over,
      isLegal: Boolean(row.is_legal),
      extraType: row.extra_type || null,
      batterRuns: row.batter_runs,
      extras: row.extras,
      totalRuns: row.total_runs,
      runs: row.total_runs,
      isWicket: Boolean(row.is_wicket),
      wicketType: row.wicket_type || null,
      dismissedBatter: row.dismissed_batter || null,
      shotAngle: row.shot_angle == null ? null : row.shot_angle,
      shotDistance: row.shot_distance == null ? null : row.shot_distance,
      pitchX: row.pitch_x == null ? null : row.pitch_x,
      pitchY: row.pitch_y == null ? null : row.pitch_y,
      batter: row.batter,
      nonStriker: row.non_striker,
      bowler: row.bowler,
      commentary: row.commentary,
      aiGenerated: Boolean(row.ai_generated),
      timestamp: row.timestamp,
    };
  }

  return {
    raw: db,

    // Users
    createUser({ email, passwordHash, name, role = 'fan' }) {
      const id = `usr-${crypto.randomUUID()}`;
      const now = new Date().toISOString();
      db.prepare(
        `INSERT INTO users (id, email, password_hash, name, role, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).run(id, email.toLowerCase(), passwordHash, name.trim(), role, now);
      return this.getUserById(id);
    },

    getUserByEmail(email) {
      return db
        .prepare('SELECT * FROM users WHERE email = ?')
        .get(email.toLowerCase());
    },

    getUserById(id) {
      return db.prepare('SELECT * FROM users WHERE id = ?').get(id);
    },

    // Matches
    listMatches() {
      return db
        .prepare('SELECT * FROM matches ORDER BY CASE WHEN id = \'demo\' THEN 0 ELSE 1 END, created_at ASC')
        .all()
        .map(mapMatch);
    },

    getMatch(id) {
      return mapMatch(db.prepare('SELECT * FROM matches WHERE id = ?').get(id));
    },

    updateMatchStatus(id, status) {
      const now = new Date().toISOString();
      db.prepare('UPDATE matches SET status = ?, updated_at = ? WHERE id = ?').run(
        status,
        now,
        id
      );
      return this.getMatch(id);
    },

    startNewMatchCycle(id) {
      const now = new Date().toISOString();
      db.prepare(
        'UPDATE matches SET cycle = cycle + 1, status = \'live\', updated_at = ? WHERE id = ?'
      ).run(now, id);
      const row = db.prepare('SELECT * FROM matches WHERE id = ?').get(id);
      if (row) {
        const teamA = JSON.parse(row.team_a_json);
        const teamB = JSON.parse(row.team_b_json);
        const players = [...new Set([...(teamA.players || []), ...(teamB.players || [])])];
        const challenges = [
          [`poll-${row.id}-${row.cycle}`, 'Who will win this match?', [teamA.shortName, teamB.shortName]],
          [`poll-${row.id}-${row.cycle}-potm`, 'Who will be Player of the Match?', players],
          [`poll-${row.id}-${row.cycle}-top-scorer`, 'Who will score the most runs?', players],
        ];
        for (const [pollId, question, options] of challenges) {
          db.prepare('INSERT INTO fan_polls (id, match_id, cycle, question, options_json, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
            .run(pollId, row.id, row.cycle, question, JSON.stringify(options), 'active', now);
        }
      }
      return this.getMatch(id);
    },

    // Tournament and fixture administration.
    listTournaments() {
      return db.prepare('SELECT * FROM tournaments ORDER BY created_at DESC').all();
    },

    getTournament(id) {
      return db.prepare('SELECT * FROM tournaments WHERE id = ?').get(id) || null;
    },

    createTournament({ name, format, season = '', organizer = '' }) {
      const id = `tournament-${crypto.randomUUID()}`;
      const now = new Date().toISOString();
      db.prepare(
        'INSERT INTO tournaments (id, name, format, season, organizer, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
      ).run(id, name, format, season, organizer, 'upcoming', now, now);
      return this.getTournament(id);
    },

    updateTournamentStatus(id, status) {
      db.prepare('UPDATE tournaments SET status = ?, updated_at = ? WHERE id = ?')
        .run(status, new Date().toISOString(), id);
      return this.getTournament(id);
    },

    listFixtures(tournamentId) {
      return db.prepare(
        'SELECT * FROM fixtures WHERE tournament_id = ? ORDER BY scheduled_at IS NULL, scheduled_at ASC, created_at ASC'
      ).all(tournamentId).map((row) => ({
        id: row.id,
        tournamentId: row.tournament_id,
        teamA: JSON.parse(row.team_a_json),
        teamB: JSON.parse(row.team_b_json),
        venue: row.venue,
        scheduledAt: row.scheduled_at,
        status: row.status,
        matchId: row.match_id,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      }));
    },

    getFixture(id) {
      const row = db.prepare('SELECT tournament_id FROM fixtures WHERE id = ?').get(id);
      if (!row) return null;
      return this.listFixtures(row.tournament_id).find((fixture) => fixture.id === id) || null;
    },

    getFixtureByMatchId(matchId) {
      if (!matchId) return null;
      const row = db.prepare('SELECT id FROM fixtures WHERE match_id = ? LIMIT 1').get(matchId);
      return row ? this.getFixture(row.id) : null;
    },

    linkFixtureMatch(id, matchId) {
      const fixture = this.getFixture(id);
      if (!fixture) return null;
      db.prepare('UPDATE fixtures SET match_id = ?, updated_at = ? WHERE id = ?')
        .run(matchId, new Date().toISOString(), id);
      return this.getFixture(id);
    },

    createFixture({ tournamentId, teamA, teamB, venue = '', scheduledAt = null }) {
      const id = `fixture-${crypto.randomUUID()}`;
      const now = new Date().toISOString();
      db.prepare(
        'INSERT INTO fixtures (id, tournament_id, team_a_json, team_b_json, venue, scheduled_at, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
      ).run(id, tournamentId, JSON.stringify(teamA), JSON.stringify(teamB), venue, scheduledAt, 'scheduled', now, now);
      return this.listFixtures(tournamentId).find((fixture) => fixture.id === id) || null;
    },

    updateFixtureStatus(id, status) {
      const now = new Date().toISOString();
      db.prepare('UPDATE fixtures SET status = ?, updated_at = ? WHERE id = ?').run(status, now, id);
      const row = db.prepare('SELECT * FROM fixtures WHERE id = ?').get(id);
      if (!row) return null;
      return this.listFixtures(row.tournament_id).find((fixture) => fixture.id === id) || null;
    },

    // Ball event-stream integrity: sequence continuity and database health.
    getBallSequenceIntegrity(matchId) {
      const match = db.prepare('SELECT id, last_seq, cycle FROM matches WHERE id = ?').get(matchId);
      if (!match) return null;
      const stats = db.prepare(
        'SELECT COUNT(*) AS count, MIN(seq) AS min_seq, MAX(seq) AS max_seq FROM balls WHERE match_id = ?'
      ).get(matchId);
      const duplicate = db.prepare(
        'SELECT seq, COUNT(*) AS count FROM balls WHERE match_id = ? GROUP BY seq HAVING COUNT(*) > 1 LIMIT 1'
      ).get(matchId);
      const databaseCheck = db.prepare('PRAGMA quick_check').all().map((row) => Object.values(row)[0]);
      const expectedCount = Number(match.last_seq);
      const actualCount = Number(stats.count);
      const contiguous = actualCount === 0
        ? expectedCount === 0
        : Number(stats.min_seq) === 1 && Number(stats.max_seq) === expectedCount && actualCount === expectedCount;
      return {
        matchId,
        cycle: Number(match.cycle),
        lastSequence: expectedCount,
        storedBallCount: actualCount,
        firstSequence: stats.min_seq === null ? null : Number(stats.min_seq),
        latestSequence: stats.max_seq === null ? null : Number(stats.max_seq),
        sequenceContiguous: contiguous && !duplicate,
        duplicateSequence: duplicate ? Number(duplicate.seq) : null,
        database: databaseCheck.every((value) => value === 'ok') ? 'ok' : 'error',
        databaseMessages: databaseCheck,
        healthy: contiguous && !duplicate && databaseCheck.every((value) => value === 'ok'),
      };
    },

    // Balls
    getBallsSince(matchId, sinceSeq = 0, limit = 5000) {
      return db
        .prepare(
          `SELECT * FROM balls
           WHERE match_id = ? AND seq > ?
           ORDER BY seq ASC
           LIMIT ?`
        )
        .all(matchId, Number(sinceSeq) || 0, limit)
        .map(mapBall);
    },

    getRecentCycleBalls(matchId, cycle, limit = 120) {
      return db
        .prepare(
          `SELECT * FROM balls
           WHERE match_id = ? AND cycle = ?
           ORDER BY seq DESC
           LIMIT ?`
        )
        .all(matchId, cycle, limit)
        .map(mapBall);
    },

    getBallsBefore(matchId, cycle, beforeSeq, limit = 120) {
      return db
        .prepare(
          `SELECT * FROM balls
           WHERE match_id = ? AND cycle = ? AND seq < ?
           ORDER BY seq DESC
           LIMIT ?`
        )
        .all(matchId, cycle, Number(beforeSeq), limit)
        .map(mapBall);
    },

    getCycleBalls(matchId, cycle) {
      return db
        .prepare(
          `SELECT * FROM balls
           WHERE match_id = ? AND cycle = ?
           ORDER BY seq ASC`
        )
        .all(matchId, cycle)
        .map(mapBall);
    },

    // Career figures are calculated from stored deliveries across all matches
    // and cycles. Names are exact-match keys; no external player data is implied.
    getPlayerCareerStats(playerName) {
      const name = String(playerName || '').trim();
      if (!name) return null;
      const deliveries = db.prepare(
        'SELECT * FROM balls WHERE batter = ? OR bowler = ? ORDER BY timestamp ASC, seq ASC'
      ).all(name, name).map(mapBall);
      if (!deliveries.length) return {
        playerName: name, matches: 0,
        batting: { innings: 0, runs: 0, ballsFaced: 0, fours: 0, sixes: 0, dismissals: 0, average: null, strikeRate: 0 },
        bowling: { balls: 0, runsConceded: 0, wickets: 0, economy: 0, average: null, strikeRate: null, dotBalls: 0 },
        source: 'stored-deliveries',
      };
      const matchKeys = new Set(deliveries.map((ball) => `${ball.matchId}:${ball.cycle}`));
      const battingBalls = deliveries.filter((ball) => ball.batter === name);
      const bowlingBalls = deliveries.filter((ball) => ball.bowler === name);
      const dismissed = new Set(battingBalls.filter((ball) => ball.isWicket && ball.dismissedBatter === name)
        .map((ball) => `${ball.matchId}:${ball.cycle}:${ball.innings}`));
      const inningsKeys = new Set(battingBalls.map((ball) => `${ball.matchId}:${ball.cycle}:${ball.innings}`));
      const runs = battingBalls.reduce((sum, ball) => sum + Number(ball.batterRuns || 0), 0);
      const ballsFaced = battingBalls.filter((ball) => ball.extraType !== 'wide').length;
      const fours = battingBalls.filter((ball) => Number(ball.batterRuns) === 4).length;
      const sixes = battingBalls.filter((ball) => Number(ball.batterRuns) === 6).length;
      const wickets = bowlingBalls.filter((ball) => ball.isWicket && !['run out', 'run-out', 'retired hurt', 'obstructing the field'].includes(String(ball.wicketType || '').toLowerCase())).length;
      const conceded = bowlingBalls.reduce((sum, ball) => {
        const bye = ['bye', 'legbye', 'leg-bye'].includes(String(ball.extraType || '').toLowerCase());
        return sum + (bye ? Math.max(0, Number(ball.totalRuns || 0) - Number(ball.extras || 0)) : Number(ball.totalRuns || 0));
      }, 0);
      const legalBalls = bowlingBalls.filter((ball) => ball.isLegal).length;
      const outs = dismissed.size;
      return {
        playerName: name,
        matches: matchKeys.size,
        batting: {
          innings: inningsKeys.size, runs, ballsFaced, fours, sixes, dismissals: outs,
          average: outs ? Number((runs / outs).toFixed(2)) : null,
          strikeRate: ballsFaced ? Number((runs * 100 / ballsFaced).toFixed(2)) : 0,
        },
        bowling: {
          balls: legalBalls, runsConceded: conceded, wickets,
          economy: legalBalls ? Number((conceded * 6 / legalBalls).toFixed(2)) : 0,
          average: wickets ? Number((conceded / wickets).toFixed(2)) : null,
          strikeRate: wickets ? Number((legalBalls / wickets).toFixed(2)) : null,
          dotBalls: bowlingBalls.filter((ball) => Number(ball.totalRuns || 0) === 0).length,
        },
        source: 'stored-deliveries',
      };
    },

    insertBall(ball) {
      const id = ball.id || `ball-${crypto.randomUUID()}`;
      const timestamp = ball.timestamp || new Date().toISOString();

      db.exec('BEGIN IMMEDIATE');
      try {
        const matchRow = db
          .prepare('SELECT last_seq, cycle FROM matches WHERE id = ?')
          .get(ball.matchId);
        if (!matchRow) {
          throw new Error(`Match not found: ${ball.matchId}`);
        }
        const seq = matchRow.last_seq + 1;
        const cycle = ball.cycle ?? matchRow.cycle;

        db.prepare(
          `INSERT INTO balls (
            id, match_id, cycle, seq, innings, over, ball_in_over, is_legal,
            extra_type, batter_runs, extras, total_runs, is_wicket, wicket_type,
            dismissed_batter, shot_angle, shot_distance, pitch_x, pitch_y,
            batter, non_striker, bowler, commentary, ai_generated, timestamp
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          id,
          ball.matchId,
          cycle,
          seq,
          ball.innings,
          ball.over,
          ball.ballInOver,
          ball.isLegal ? 1 : 0,
          ball.extraType || null,
          ball.batterRuns || 0,
          ball.extras || 0,
          ball.totalRuns || 0,
          ball.isWicket ? 1 : 0,
          ball.wicketType || null,
          ball.dismissedBatter || null,
          ball.shotAngle ?? null,
          ball.shotDistance ?? null,
          ball.pitchX ?? null,
          ball.pitchY ?? null,
          ball.batter,
          ball.nonStriker,
          ball.bowler,
          ball.commentary || '',
          ball.aiGenerated ? 1 : 0,
          timestamp
        );

        db.prepare(
          'UPDATE matches SET last_seq = ?, updated_at = ? WHERE id = ?'
        ).run(seq, timestamp, ball.matchId);

        db.exec('COMMIT');
        return mapBall(db.prepare('SELECT * FROM balls WHERE id = ?').get(id));
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
    },

    hasScoredPredictionForOver(matchId, cycle, innings, over) {
      return Boolean(db.prepare(
        'SELECT id FROM predictions WHERE match_id = ? AND cycle = ? AND innings = ? AND over = ? AND scored = 1 LIMIT 1'
      ).get(matchId, cycle, innings, over));
    },

    correctLatestBall({ matchId, cycle, ballId, patch, actorId, reason }) {
      const correctionId = `correction-${crypto.randomUUID()}`;
      const createdAt = new Date().toISOString();
      db.exec('BEGIN IMMEDIATE');
      try {
        const row = db.prepare(
          'SELECT * FROM balls WHERE id = ? AND match_id = ? AND cycle = ?'
        ).get(ballId, matchId, cycle);
        if (!row) throw new Error('DELIVERY_NOT_FOUND');
        const latest = db.prepare(
          'SELECT id, seq FROM balls WHERE match_id = ? AND cycle = ? ORDER BY seq DESC LIMIT 1'
        ).get(matchId, cycle);
        if (!latest || latest.id !== ballId) throw new Error('ONLY_LATEST_DELIVERY_CAN_BE_CORRECTED');
        const settledPrediction = db.prepare(
          'SELECT id FROM predictions WHERE match_id = ? AND cycle = ? AND innings = ? AND over = ? AND scored = 1 LIMIT 1'
        ).get(matchId, cycle, row.innings, row.over);
        if (settledPrediction) throw new Error('SETTLED_PREDICTIONS_PREVENT_CORRECTION');
        const before = mapBall(row);
        const after = {
          ...before,
          isLegal: Boolean(patch.isLegal),
          over: patch.over ?? before.over,
          ballInOver: patch.ballInOver ?? before.ballInOver,
          extraType: patch.extraType || null,
          batterRuns: patch.batterRuns,
          extras: patch.extras,
          totalRuns: patch.totalRuns,
          runs: patch.totalRuns,
          isWicket: Boolean(patch.isWicket),
          wicketType: patch.wicketType || null,
          dismissedBatter: patch.dismissedBatter || null,
          commentary: patch.commentary ?? before.commentary,
          aiGenerated: false,
        };
        db.prepare(
          `UPDATE balls SET over = ?, ball_in_over = ?, is_legal = ?, extra_type = ?, batter_runs = ?, extras = ?,
             total_runs = ?, is_wicket = ?, wicket_type = ?, dismissed_batter = ?,
             commentary = ?, ai_generated = 0 WHERE id = ?`
        ).run(
          after.over, after.ballInOver, after.isLegal ? 1 : 0, after.extraType, after.batterRuns, after.extras,
          after.totalRuns, after.isWicket ? 1 : 0, after.wicketType,
          after.dismissedBatter, after.commentary, ballId
        );
        db.prepare(
          `INSERT INTO ball_corrections
           (id, match_id, ball_id, cycle, seq, actor_id, reason, before_json, after_json, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(correctionId, matchId, ballId, cycle, row.seq, actorId, reason,
          JSON.stringify(before), JSON.stringify(after), createdAt);
        db.prepare(
          'DELETE FROM match_snapshots WHERE match_id = ? AND cycle = ? AND seq >= ?'
        ).run(matchId, cycle, row.seq);
        db.prepare('UPDATE matches SET updated_at = ? WHERE id = ?').run(createdAt, matchId);
        db.exec('COMMIT');
        return {
          ball: mapBall(db.prepare('SELECT * FROM balls WHERE id = ?').get(ballId)),
          correction: { id: correctionId, matchId, ballId, cycle, seq: row.seq, actorId, reason, before, after, createdAt },
        };
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },

    getBallCorrections(matchId, cycle = null) {
      const rows = cycle === null
        ? db.prepare('SELECT * FROM ball_corrections WHERE match_id = ? ORDER BY created_at DESC LIMIT 200').all(matchId)
        : db.prepare('SELECT * FROM ball_corrections WHERE match_id = ? AND cycle = ? ORDER BY created_at DESC LIMIT 200').all(matchId, cycle);
      return rows.map((row) => ({
        id: row.id, matchId: row.match_id, ballId: row.ball_id, cycle: row.cycle,
        seq: row.seq, actorId: row.actor_id, reason: row.reason,
        before: JSON.parse(row.before_json), after: JSON.parse(row.after_json), createdAt: row.created_at,
      }));
    },

    getBallCorrectionAnalytics(matchId, cycle, deliveryCount) {
      const rows = db.prepare(
        'SELECT ball_id, before_json, after_json FROM ball_corrections WHERE match_id = ? AND cycle = ?'
      ).all(matchId, cycle);
      const categories = { scoring: 0, extras: 0, wicket: 0, participants: 0, other: 0 };
      const changed = (before, after, keys) => keys.some((key) => before[key] !== after[key]);
      for (const row of rows) {
        const before = JSON.parse(row.before_json);
        const after = JSON.parse(row.after_json);
        let classified = false;
        if (changed(before, after, ['batterRuns', 'totalRuns'])) {
          categories.scoring += 1;
          classified = true;
        }
        if (changed(before, after, ['extras', 'extraType', 'isLegal'])) {
          categories.extras += 1;
          classified = true;
        }
        if (changed(before, after, ['isWicket', 'wicketType', 'dismissedBatter'])) {
          categories.wicket += 1;
          classified = true;
        }
        if (changed(before, after, ['batter', 'nonStriker', 'bowler'])) {
          categories.participants += 1;
          classified = true;
        }
        if (!classified) categories.other += 1;
      }
      const total = rows.length;
      return {
        matchId, cycle, totalCorrections: total,
        correctedDeliveries: new Set(rows.map((row) => row.ball_id)).size,
        deliveryCount,
        correctionsPer100Deliveries: deliveryCount > 0
          ? Number(((total / deliveryCount) * 100).toFixed(2)) : 0,
        categories,
      };
    },

    updateBallCommentary(ballId, commentary, aiGenerated = true) {
      const hasCorrection = db.prepare(
        'SELECT id FROM ball_corrections WHERE ball_id = ? LIMIT 1'
      ).get(ballId);
      if (!hasCorrection) {
        db.prepare(
          'UPDATE balls SET commentary = ?, ai_generated = ? WHERE id = ?'
        ).run(commentary, aiGenerated ? 1 : 0, ballId);
      }
      return mapBall(db.prepare('SELECT * FROM balls WHERE id = ?').get(ballId));
    },

    // Predictions
    createPrediction({ matchId, cycle, userId, innings, over, bucket }) {
      const id = `pred-${crypto.randomUUID()}`;
      const now = new Date().toISOString();
      db.prepare(
        `INSERT INTO predictions (id, match_id, cycle, user_id, innings, over, bucket, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(id, matchId, cycle, userId, innings, over, bucket, now);
      return db.prepare('SELECT * FROM predictions WHERE id = ?').get(id);
    },

    getUserPredictions(matchId, userId, cycle = null) {
      if (cycle !== null) {
        return db
          .prepare(
            `SELECT * FROM predictions
             WHERE match_id = ? AND user_id = ? AND cycle = ?
             ORDER BY innings DESC, over DESC`
          )
          .all(matchId, userId, cycle);
      }
      return db
        .prepare(
          `SELECT * FROM predictions
           WHERE match_id = ? AND user_id = ?
           ORDER BY created_at DESC`
        )
        .all(matchId, userId);
    },

    getUnscoredPredictionsForOver(matchId, cycle, innings, over) {
      return db
        .prepare(
          `SELECT * FROM predictions
           WHERE match_id = ? AND cycle = ? AND innings = ? AND over = ? AND scored = 0`
        )
        .all(matchId, cycle, innings, over);
    },

    scorePredictionRow(id, points, actualRuns, actualBucket) {
      const now = new Date().toISOString();
      db.prepare(
        `UPDATE predictions
         SET scored = 1, points = ?, actual_runs = ?, actual_bucket = ?, scored_at = ?
         WHERE id = ?`
      ).run(points, actualRuns, actualBucket, now, id);
    },

    getLeaderboard(matchId) {
      const rows = db
        .prepare(
          `SELECT
             u.id AS user_id,
             u.name AS name,
             COALESCE(SUM(CASE WHEN p.scored = 1 THEN p.points ELSE 0 END), 0) AS points,
             COALESCE(SUM(CASE WHEN p.scored = 1 AND p.points = 10 THEN 1 ELSE 0 END), 0) AS exact_hits,
             COALESCE(SUM(CASE WHEN p.scored = 1 AND p.points = 3 THEN 1 ELSE 0 END), 0) AS near_hits,
             COUNT(p.id) AS predictions_count,
             COALESCE(SUM(CASE WHEN p.scored = 1 THEN 1 ELSE 0 END), 0) AS scored_count
           FROM predictions p
           JOIN users u ON u.id = p.user_id
           WHERE p.match_id = ?
           GROUP BY u.id, u.name
           ORDER BY points DESC, exact_hits DESC, near_hits DESC, u.name ASC`
        )
        .all(matchId);

      return rows.map((row, idx) => {
        const rank = idx + 1;
        const points = Number(row.points);
        const exactHits = Number(row.exact_hits);
        const nearHits = Number(row.near_hits);
        const predictionsCount = Number(row.predictions_count);
        const badges = [];
        if (rank === 1 && points > 0) badges.push('Leaderboard leader');
        if (exactHits >= 3) badges.push('Sharp shooter');
        if (nearHits >= 5) badges.push('Consistent predictor');
        if (predictionsCount >= 5) badges.push('Active fan');
        return {
          rank,
          userId: row.user_id,
          name: row.name,
          points,
          exactHits,
          nearHits,
          predictionsCount,
          scoredCount: Number(row.scored_count),
          badges,
        };
      });
    },

    // Fan prediction challenges (winner, player of match, top run-scorer).
    getPollById(pollId, userId = null) {
      const row = db.prepare('SELECT * FROM fan_polls WHERE id = ?').get(pollId);
      if (!row) return null;
      const options = JSON.parse(row.options_json);
      const counts = db.prepare('SELECT option_index, COUNT(*) AS votes FROM fan_poll_votes WHERE poll_id = ? GROUP BY option_index').all(row.id);
      const totals = options.map((label, index) => ({ label, votes: Number(counts.find((entry) => entry.option_index === index)?.votes || 0) }));
      const totalVotes = totals.reduce((sum, option) => sum + option.votes, 0);
      const myVote = userId ? db.prepare('SELECT option_index FROM fan_poll_votes WHERE poll_id = ? AND user_id = ?').get(row.id, userId) : null;
      return {
        id: row.id, matchId: row.match_id, cycle: row.cycle, question: row.question,
        options: totals.map((option) => ({ ...option, percentage: totalVotes ? Math.round(option.votes * 100 / totalVotes) : 0 })),
        totalVotes, myVote: myVote ? Number(myVote.option_index) : null,
        status: row.status,
        correctOptionIndex: row.settled_at ? Number(row.correct_option_index) : null,
        settledBy: row.settled_by || null,
        settledAt: row.settled_at || null,
        createdAt: row.created_at,
      };
    },

    settlePoll({ pollId, correctOptionIndex, adminId }) {
      const poll = db.prepare('SELECT * FROM fan_polls WHERE id = ?').get(pollId);
      if (!poll) { const error = new Error('Poll not found'); error.code = 'POLL_NOT_FOUND'; throw error; }
      if (poll.status !== 'active' || poll.settled_at) {
        const error = new Error('Poll has already been settled or closed'); error.code = 'POLL_ALREADY_SETTLED'; throw error;
      }
      const options = JSON.parse(poll.options_json);
      if (!Number.isInteger(correctOptionIndex) || correctOptionIndex < 0 || correctOptionIndex >= options.length) {
        const error = new Error('Invalid correct option'); error.code = 'INVALID_OPTION'; throw error;
      }
      const settledAt = new Date().toISOString();
      db.exec('BEGIN IMMEDIATE');
      try {
        const result = db.prepare(
          "UPDATE fan_polls SET status = 'closed', correct_option_index = ?, settled_by = ?, settled_at = ? WHERE id = ? AND status = 'active' AND settled_at IS NULL"
        ).run(correctOptionIndex, adminId, settledAt, pollId);
        if (Number(result.changes) !== 1) {
          const error = new Error('Poll has already been settled or closed'); error.code = 'POLL_ALREADY_SETTLED'; throw error;
        }
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
      return this.getPollById(pollId);
    },

    getPollLeaderboard(matchId) {
      const rows = db.prepare(
        `SELECT u.id AS user_id, u.name,
                COUNT(*) AS predictions_count,
                SUM(CASE WHEN v.option_index = p.correct_option_index THEN 1 ELSE 0 END) AS correct_count
         FROM fan_poll_votes v
         JOIN fan_polls p ON p.id = v.poll_id
         JOIN users u ON u.id = v.user_id
         WHERE p.match_id = ? AND p.settled_at IS NOT NULL
         GROUP BY u.id, u.name
         ORDER BY correct_count DESC, predictions_count DESC, u.name ASC`
      ).all(matchId);
      return rows.map((row, index) => ({
        rank: index + 1,
        userId: row.user_id,
        name: row.name,
        points: Number(row.correct_count) * 10,
        correctPredictions: Number(row.correct_count),
        predictionsCount: Number(row.predictions_count),
        accuracy: Number(row.predictions_count)
          ? Number((Number(row.correct_count) * 100 / Number(row.predictions_count)).toFixed(1)) : 0,
      }));
    },

    getActivePolls(matchId, userId = null) {
      const rows = db.prepare('SELECT id FROM fan_polls WHERE match_id = ? AND cycle = (SELECT cycle FROM matches WHERE id = ?) ORDER BY created_at ASC, id ASC').all(matchId, matchId);
      return rows.map((row) => this.getPollById(row.id, userId));
    },

    getActivePoll(matchId, userId = null) {
      return this.getActivePolls(matchId, userId).find((poll) => poll.status === 'active') || null;
    },

    castPollVote({ pollId, userId, optionIndex }) {
      const poll = db.prepare("SELECT * FROM fan_polls WHERE id = ? AND status = 'active'").get(pollId);
      if (!poll) { const error = new Error('Poll is not active'); error.code = 'POLL_CLOSED'; throw error; }
      const options = JSON.parse(poll.options_json);
      if (!Number.isInteger(optionIndex) || optionIndex < 0 || optionIndex >= options.length) {
        const error = new Error('Invalid poll option'); error.code = 'INVALID_OPTION'; throw error;
      }
      db.prepare('INSERT INTO fan_poll_votes (id, poll_id, user_id, option_index, created_at) VALUES (?, ?, ?, ?, ?)')
        .run(`vote-${crypto.randomUUID()}`, pollId, userId, optionIndex, new Date().toISOString());
      return this.getPollById(pollId, userId);
    },

    // Chat
    insertChatMessage({ matchId, userId, userName, userRole, text }) {
      const id = `msg-${crypto.randomUUID()}`;
      const now = new Date().toISOString();
      db.prepare(
        `INSERT INTO chat_messages (id, match_id, user_id, user_name, user_role, text, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(id, matchId, userId, userName, userRole, text, now);
      return {
        id,
        matchId,
        userId,
        userName,
        userRole,
        text,
        createdAt: now,
      };
    },

    getRecentChatMessages(matchId, limit = 50) {
      const rows = db
        .prepare(
          `SELECT id, match_id, user_id, user_name, user_role, text, created_at
           FROM chat_messages
           WHERE match_id = ?
           ORDER BY created_at DESC
           LIMIT ?`
        )
        .all(matchId, limit)
        .reverse();

      return rows.map((r) => ({
        id: r.id,
        matchId: r.match_id,
        userId: r.user_id,
        userName: r.user_name,
        userRole: r.user_role,
        text: r.text,
        createdAt: r.created_at,
      }));
    },

    // Immutable over-boundary snapshots for fast timeline hydration and audit.
    saveMatchSnapshot({ matchId, cycle, seq, innings, state }) {
      const id = `snap-${matchId}-${cycle}-${seq}`;
      const createdAt = new Date().toISOString();
      const snapshot = {
        innings: state.innings,
        target: state.target,
        resultText: state.resultText,
        battingTeam: state.battingTeam?.shortName || null,
        bowlingTeam: state.bowlingTeam?.shortName || null,
        innings1: state.innings1,
        innings2: state.innings2,
      };
      db.prepare(
        'INSERT OR IGNORE INTO match_snapshots (id, match_id, cycle, seq, innings, snapshot_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
      ).run(id, matchId, cycle, seq, innings, JSON.stringify(snapshot), createdAt);
      return { id, matchId, cycle, seq, innings, snapshot, createdAt };
    },

    getMatchSnapshots(matchId, cycle = null) {
      const rows = cycle === null
        ? db.prepare('SELECT * FROM match_snapshots WHERE match_id = ? ORDER BY cycle DESC, seq DESC LIMIT 100').all(matchId)
        : db.prepare('SELECT * FROM match_snapshots WHERE match_id = ? AND cycle = ? ORDER BY seq ASC').all(matchId, cycle);
      return rows.map((row) => ({
        id: row.id,
        matchId: row.match_id,
        cycle: row.cycle,
        seq: row.seq,
        innings: row.innings,
        snapshot: JSON.parse(row.snapshot_json),
        createdAt: row.created_at,
      }));
    },

    // Innings Summaries (G2)
    saveInningsSummary({ matchId, cycle, innings, teamName, scoreLine, summary, highlights }) {
      const id = `sum-${crypto.randomUUID()}`;
      const now = new Date().toISOString();
      db.prepare(
        `INSERT INTO innings_summaries (id, match_id, cycle, innings, team_name, score_line, summary, highlights_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(match_id, cycle, innings) DO UPDATE SET
           summary = excluded.summary,
           highlights_json = excluded.highlights_json`
      ).run(
        id,
        matchId,
        cycle,
        innings,
        teamName,
        scoreLine,
        summary,
        JSON.stringify(highlights),
        now
      );
      return {
        matchId,
        cycle,
        innings,
        teamName,
        scoreLine,
        summary,
        highlights,
        createdAt: now,
      };
    },

    getInningsSummaries(matchId, cycle = null) {
      const rows =
        cycle !== null
          ? db
              .prepare(
                `SELECT * FROM innings_summaries WHERE match_id = ? AND cycle = ? ORDER BY innings ASC`
              )
              .all(matchId, cycle)
          : db
              .prepare(
                `SELECT * FROM innings_summaries WHERE match_id = ? ORDER BY cycle DESC, innings ASC LIMIT 10`
              )
              .all(matchId);

      return rows.map((r) => ({
        id: r.id,
        matchId: r.match_id,
        cycle: r.cycle,
        innings: r.innings,
        teamName: r.team_name,
        scoreLine: r.score_line,
        summary: r.summary,
        highlights: JSON.parse(r.highlights_json),
        createdAt: r.created_at,
      }));
    },

    saveFantasyTeam({ matchId, cycle, userId, teamName, players, captain, viceCaptain }) {
      const now = new Date().toISOString();
      const id = `fantasy-${crypto.randomUUID()}`;
      db.prepare(`INSERT INTO fantasy_teams
        (id, match_id, cycle, user_id, team_name, players_json, captain, vice_captain, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(match_id, cycle, user_id) DO UPDATE SET
          team_name = excluded.team_name, players_json = excluded.players_json,
          captain = excluded.captain, vice_captain = excluded.vice_captain,
          updated_at = excluded.updated_at`).run(
        id, matchId, cycle, userId, teamName, JSON.stringify(players), captain, viceCaptain, now, now
      );
      return this.getFantasyTeam(matchId, cycle, userId);
    },

    getFantasyTeam(matchId, cycle, userId) {
      const row = db.prepare('SELECT * FROM fantasy_teams WHERE match_id = ? AND cycle = ? AND user_id = ?').get(matchId, cycle, userId);
      if (!row) return null;
      return { id: row.id, matchId: row.match_id, cycle: row.cycle, userId: row.user_id,
        teamName: row.team_name, players: JSON.parse(row.players_json), captain: row.captain,
        viceCaptain: row.vice_captain, createdAt: row.created_at, updatedAt: row.updated_at };
    },

    deleteFantasyTeam(matchId, cycle, userId) {
      return db.prepare('DELETE FROM fantasy_teams WHERE match_id = ? AND cycle = ? AND user_id = ?').run(matchId, cycle, userId).changes > 0;
    },

    savePushSubscription({ userId, matchId, endpoint, p256dh, auth }) {
      const now = new Date().toISOString();
      db.prepare(
        `INSERT INTO push_subscriptions (id, user_id, match_id, endpoint, p256dh, auth, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(endpoint) DO UPDATE SET
           user_id = excluded.user_id,
           match_id = excluded.match_id,
           p256dh = excluded.p256dh,
           auth = excluded.auth,
           created_at = excluded.created_at`
      ).run(`push-${crypto.randomUUID()}`, userId, matchId, endpoint, p256dh, auth, now);
      return { userId, matchId, endpoint, createdAt: now };
    },

    getPushSubscriptions(matchId) {
      return db.prepare(
        'SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE match_id = ?'
      ).all(matchId).map((row) => ({
        endpoint: row.endpoint,
        keys: { p256dh: row.p256dh, auth: row.auth },
      }));
    },

    deletePushSubscription(endpoint, userId = null) {
      if (userId) {
        return db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ? AND user_id = ?').run(endpoint, userId).changes > 0;
      }
      return db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').run(endpoint).changes > 0;
    },

    close() {
      db.close();
    },
  };
}
