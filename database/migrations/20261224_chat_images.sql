BEGIN;

-- Store small chat images in PostgreSQL so they survive app restarts and deploys.
CREATE TABLE IF NOT EXISTS chat_images (
  id BIGSERIAL PRIMARY KEY,
  conversation_type VARCHAR(10) NOT NULL CHECK (conversation_type IN ('direct', 'club')),
  sender_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  recipient_id BIGINT REFERENCES users(id) ON DELETE CASCADE,
  club_id BIGINT REFERENCES clubs(id) ON DELETE CASCADE,
  mime_type VARCHAR(20) NOT NULL CHECK (mime_type IN ('image/jpeg', 'image/png', 'image/webp')),
  image_data BYTEA NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (
    (conversation_type = 'direct' AND recipient_id IS NOT NULL AND club_id IS NULL AND sender_id <> recipient_id)
    OR
    (conversation_type = 'club' AND recipient_id IS NULL AND club_id IS NOT NULL)
  )
);

ALTER TABLE direct_messages
  ADD COLUMN IF NOT EXISTS attachment_id BIGINT REFERENCES chat_images(id) ON DELETE SET NULL;

ALTER TABLE club_messages
  ADD COLUMN IF NOT EXISTS attachment_id BIGINT REFERENCES chat_images(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS chat_images_created_at_idx ON chat_images(created_at);

COMMIT;
