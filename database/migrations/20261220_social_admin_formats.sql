BEGIN;

-- Additive platform features. Existing users, games and tournaments are preserved.
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS is_admin BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE tournaments
  ADD COLUMN IF NOT EXISTS format VARCHAR(20) NOT NULL DEFAULT 'round_robin';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'tournaments_format_check'
      AND conrelid = 'tournaments'::regclass
  ) THEN
    ALTER TABLE tournaments
      ADD CONSTRAINT tournaments_format_check
      CHECK (format IN ('round_robin', 'knockout'));
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS notifications (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type VARCHAR(40) NOT NULL,
  title VARCHAR(120) NOT NULL,
  body VARCHAR(500) NOT NULL DEFAULT '',
  link VARCHAR(300),
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS notifications_user_created_index
  ON notifications(user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS notifications_unread_index
  ON notifications(user_id, created_at DESC)
  WHERE read_at IS NULL;

COMMIT;
