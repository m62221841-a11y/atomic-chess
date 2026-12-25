BEGIN;

-- Additive-only administration metadata. Existing users and game records are preserved.
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS ban_expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS ban_reason TEXT;

ALTER TABLE news_posts
  ADD COLUMN IF NOT EXISTS image_url TEXT;

ALTER TABLE tournaments
  ADD COLUMN IF NOT EXISTS scheduled_at TIMESTAMPTZ;

-- Keep moderator workflow state separate from older report status constraints.
ALTER TABLE user_reports
  ADD COLUMN IF NOT EXISTS admin_status VARCHAR(20) NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS admin_review_note TEXT;

CREATE TABLE IF NOT EXISTS admin_audit_log (
  id BIGSERIAL PRIMARY KEY,
  admin_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
  action VARCHAR(60) NOT NULL,
  target_type VARCHAR(40),
  target_id VARCHAR(80),
  reason TEXT,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS admin_audit_log_created_idx
  ON admin_audit_log(created_at DESC);
CREATE INDEX IF NOT EXISTS admin_audit_log_target_idx
  ON admin_audit_log(target_type, target_id, created_at DESC);

CREATE TABLE IF NOT EXISTS admin_ban_history (
  id BIGSERIAL PRIMARY KEY,
  admin_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
  target_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  action VARCHAR(20) NOT NULL CHECK (action IN ('banned', 'unbanned', 'expired')),
  reason TEXT,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS admin_ban_history_user_idx
  ON admin_ban_history(target_user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS ranking_exclusions (
  ranking_key VARCHAR(40) NOT NULL CHECK (ranking_key IN ('global', 'seasonal')),
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason TEXT,
  created_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (ranking_key, user_id)
);

COMMIT;
