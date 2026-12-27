-- Persisted fantasy XI selections, isolated by user, match and match cycle.
BEGIN;

CREATE TABLE IF NOT EXISTS fantasy_teams (
  id TEXT PRIMARY KEY,
  match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  cycle INTEGER NOT NULL CHECK (cycle > 0),
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  team_name TEXT NOT NULL CHECK (length(team_name) BETWEEN 1 AND 40),
  players_json TEXT NOT NULL,
  captain TEXT NOT NULL,
  vice_captain TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CONSTRAINT fantasy_team_one_per_user_cycle UNIQUE (match_id, cycle, user_id),
  CONSTRAINT fantasy_team_distinct_leaders CHECK (captain <> vice_captain)
);

CREATE INDEX IF NOT EXISTS idx_fantasy_teams_match_cycle
  ON fantasy_teams(match_id, cycle);

INSERT INTO schema_migrations (version, checksum)
VALUES ('002_fantasy_teams', 'fantasy-teams-v1')
ON CONFLICT (version) DO NOTHING;

COMMIT;
