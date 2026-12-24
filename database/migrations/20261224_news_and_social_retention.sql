BEGIN;

CREATE TABLE IF NOT EXISTS news_posts (
  id BIGSERIAL PRIMARY KEY,
  author_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title VARCHAR(120) NOT NULL CHECK (CHAR_LENGTH(title) BETWEEN 3 AND 120),
  body VARCHAR(5000) NOT NULL CHECK (CHAR_LENGTH(body) BETWEEN 5 AND 5000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS news_posts_created_idx ON news_posts(created_at DESC);
CREATE INDEX IF NOT EXISTS direct_messages_created_at_idx ON direct_messages(created_at);

COMMIT;
