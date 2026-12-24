BEGIN;

-- Keep a lightweight tombstone so everyone in the conversation sees that a
-- manually removed message was deleted, while its original text/image is erased.
ALTER TABLE direct_messages
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;

ALTER TABLE club_messages
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;

-- The hourly 30-day cleanup filters by creation time.
CREATE INDEX IF NOT EXISTS direct_messages_created_at_idx
  ON direct_messages(created_at);
CREATE INDEX IF NOT EXISTS club_messages_created_at_idx
  ON club_messages(created_at);

-- Polling clients receive tombstones for messages deleted after their last sync.
CREATE INDEX IF NOT EXISTS direct_messages_deleted_at_idx
  ON direct_messages(deleted_at) WHERE deleted_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS club_messages_deleted_at_idx
  ON club_messages(deleted_at) WHERE deleted_at IS NOT NULL;

COMMIT;
