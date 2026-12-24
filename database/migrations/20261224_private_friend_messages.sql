BEGIN;

-- Private messages are retained and can only be read through the accepted-friend API.
CREATE TABLE IF NOT EXISTS direct_messages (
  id BIGSERIAL PRIMARY KEY,
  sender_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  recipient_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  content VARCHAR(1000) NOT NULL CHECK (CHAR_LENGTH(content) BETWEEN 1 AND 1000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT direct_messages_distinct_users CHECK (sender_id <> recipient_id)
);

CREATE INDEX IF NOT EXISTS direct_messages_sender_recipient_idx
  ON direct_messages(sender_id, recipient_id, id DESC);

CREATE INDEX IF NOT EXISTS direct_messages_recipient_sender_idx
  ON direct_messages(recipient_id, sender_id, id DESC);

COMMIT;
