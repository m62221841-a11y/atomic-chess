CREATE TABLE IF NOT EXISTS bot_game_history (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  result VARCHAR(8) NOT NULL CHECK (result IN ('win', 'loss', 'draw')),
  pgn TEXT NOT NULL CHECK (CHAR_LENGTH(pgn) BETWEEN 1 AND 20000),
  bot_level SMALLINT NOT NULL DEFAULT 1 CHECK (bot_level BETWEEN 1 AND 4),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS bot_game_history_user_created_idx
ON bot_game_history(user_id, created_at DESC);
