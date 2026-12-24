BEGIN;
ALTER TABLE users ADD COLUMN IF NOT EXISTS experience_points INTEGER NOT NULL DEFAULT 0;
CREATE TABLE IF NOT EXISTS user_experience_events (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  source_type VARCHAR(24) NOT NULL,
  source_id BIGINT NOT NULL,
  amount INTEGER NOT NULL CHECK (amount > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, source_type, source_id)
);
CREATE INDEX IF NOT EXISTS user_experience_events_user_created_idx ON user_experience_events(user_id, created_at DESC);
CREATE TABLE IF NOT EXISTS user_follows (
  follower_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  followed_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (follower_id, followed_id),
  CHECK (follower_id <> followed_id)
);
CREATE INDEX IF NOT EXISTS user_follows_followed_idx ON user_follows(followed_id, created_at DESC);
CREATE TABLE IF NOT EXISTS user_blocks (
  blocker_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  blocked_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (blocker_id, blocked_id),
  CHECK (blocker_id <> blocked_id)
);
CREATE INDEX IF NOT EXISTS user_blocks_blocked_idx ON user_blocks(blocked_id);

-- Older production databases may already have user_reports with
-- reported_user_id. Keep that column and its data, while adding the
-- reported_id column expected by the current application.
CREATE TABLE IF NOT EXISTS user_reports (
  id BIGSERIAL PRIMARY KEY,
  reporter_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reported_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason VARCHAR(24) NOT NULL CHECK (reason IN ('harassment', 'cheating', 'spam', 'inappropriate', 'other')),
  details VARCHAR(500),
  status VARCHAR(16) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'reviewed', 'dismissed', 'actioned')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (reporter_id <> reported_id)
);
ALTER TABLE user_reports
  ADD COLUMN IF NOT EXISTS reported_id BIGINT REFERENCES users(id) ON DELETE CASCADE;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'user_reports'
      AND column_name = 'reported_user_id'
  ) THEN
    EXECUTE 'UPDATE user_reports SET reported_id = reported_user_id WHERE reported_id IS NULL';
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS user_reports_review_idx ON user_reports(status, created_at DESC);
CREATE INDEX IF NOT EXISTS user_reports_pair_idx ON user_reports(reporter_id, reported_id, created_at DESC);
ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS season_key VARCHAR(16);
UPDATE tournaments
SET season_key = EXTRACT(YEAR FROM created_at)::INTEGER::TEXT || '-Q' || EXTRACT(QUARTER FROM created_at)::INTEGER::TEXT
WHERE season_key IS NULL;
ALTER TABLE tournaments
  ALTER COLUMN season_key SET DEFAULT (
    EXTRACT(YEAR FROM CURRENT_DATE)::INTEGER::TEXT
    || '-Q' || EXTRACT(QUARTER FROM CURRENT_DATE)::INTEGER::TEXT
  );
CREATE INDEX IF NOT EXISTS tournaments_season_category_status_idx ON tournaments(season_key, category, status);
COMMIT;
