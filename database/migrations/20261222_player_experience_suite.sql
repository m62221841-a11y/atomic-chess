BEGIN;

CREATE TABLE IF NOT EXISTS user_preferences (
  user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  board_theme VARCHAR(20) NOT NULL DEFAULT 'green'
    CHECK (board_theme IN ('green', 'blue', 'wood', 'slate')),
  piece_style VARCHAR(20) NOT NULL DEFAULT 'classic'
    CHECK (piece_style IN ('classic', 'bright', 'soft')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS user_achievements (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  achievement_code VARCHAR(40) NOT NULL,
  earned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, achievement_code)
);

CREATE INDEX IF NOT EXISTS user_achievements_user_earned_idx
  ON user_achievements(user_id, earned_at DESC);

COMMIT;
