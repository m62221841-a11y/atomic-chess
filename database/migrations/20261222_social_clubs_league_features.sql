BEGIN;

-- Social requests and in-app notifications.
CREATE TABLE IF NOT EXISTS friend_requests (
  id BIGSERIAL PRIMARY KEY,
  requester_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  addressee_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status VARCHAR(12) NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'accepted', 'rejected', 'cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (requester_id <> addressee_id),
  UNIQUE (requester_id, addressee_id)
);
CREATE INDEX IF NOT EXISTS friend_requests_inbox_idx
  ON friend_requests(addressee_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS notifications (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type VARCHAR(40) NOT NULL,
  title VARCHAR(120) NOT NULL,
  body VARCHAR(500) NOT NULL DEFAULT '',
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS notifications_inbox_idx
  ON notifications(user_id, read_at, created_at DESC);

-- Clans: the creator becomes the first owner/member.
CREATE TABLE IF NOT EXISTS clubs (
  id BIGSERIAL PRIMARY KEY,
  name VARCHAR(40) NOT NULL,
  slug VARCHAR(48) NOT NULL UNIQUE,
  description VARCHAR(300) NOT NULL DEFAULT '',
  owner_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  visibility VARCHAR(10) NOT NULL DEFAULT 'public'
    CHECK (visibility IN ('public', 'private')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS clubs_name_unique ON clubs(LOWER(name));
CREATE INDEX IF NOT EXISTS clubs_owner_idx ON clubs(owner_id);

CREATE TABLE IF NOT EXISTS club_members (
  club_id BIGINT NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role VARCHAR(12) NOT NULL DEFAULT 'member'
    CHECK (role IN ('owner', 'admin', 'member')),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (club_id, user_id)
);
CREATE INDEX IF NOT EXISTS club_members_user_idx
  ON club_members(user_id, joined_at DESC);

CREATE TABLE IF NOT EXISTS club_join_requests (
  id BIGSERIAL PRIMARY KEY,
  club_id BIGINT NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  message VARCHAR(300) NOT NULL DEFAULT '',
  status VARCHAR(12) NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'accepted', 'rejected', 'cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (club_id, user_id)
);
CREATE INDEX IF NOT EXISTS club_join_requests_inbox_idx
  ON club_join_requests(club_id, status, created_at DESC);

-- League configuration. Real-money collection is deliberately disabled.
ALTER TABLE tournaments
  ADD COLUMN IF NOT EXISTS format VARCHAR(24) NOT NULL DEFAULT 'round_robin',
  ADD COLUMN IF NOT EXISTS is_private BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS invite_code VARCHAR(12),
  ADD COLUMN IF NOT EXISTS demo_entry_amount NUMERIC(10,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS prize_description VARCHAR(300) NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS payments_enabled BOOLEAN NOT NULL DEFAULT FALSE;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'tournaments_format_check'
      AND conrelid = 'tournaments'::regclass
  ) THEN
    ALTER TABLE tournaments
      ADD CONSTRAINT tournaments_format_check
      CHECK (format IN ('round_robin', 'single_elimination', 'groups'));
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS tournaments_invite_code_unique
  ON tournaments(invite_code) WHERE invite_code IS NOT NULL;

-- Bot entries are kept separate from user accounts and can be edited before
-- the league starts. This avoids fake accounts and preserves account integrity.
CREATE TABLE IF NOT EXISTS tournament_bots (
  id BIGSERIAL PRIMARY KEY,
  tournament_id BIGINT NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
  display_name VARCHAR(40) NOT NULL DEFAULT 'بات',
  difficulty SMALLINT NOT NULL DEFAULT 1 CHECK (difficulty BETWEEN 1 AND 4),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS tournament_bots_tournament_idx
  ON tournament_bots(tournament_id, id);

CREATE TABLE IF NOT EXISTS tournament_invites (
  id BIGSERIAL PRIMARY KEY,
  tournament_id BIGINT NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
  invited_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  invited_by BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status VARCHAR(12) NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'accepted', 'rejected', 'cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tournament_id, invited_user_id)
);
CREATE INDEX IF NOT EXISTS tournament_invites_user_idx
  ON tournament_invites(invited_user_id, status, created_at DESC);

ALTER TABLE tournament_matches ADD COLUMN IF NOT EXISTS group_number SMALLINT;

CREATE TABLE IF NOT EXISTS tournament_bot_matches (
  id BIGSERIAL PRIMARY KEY,
  tournament_id BIGINT NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
  round_number SMALLINT NOT NULL DEFAULT 1 CHECK (round_number > 0),
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  bot_id BIGINT NOT NULL REFERENCES tournament_bots(id) ON DELETE CASCADE,
  status VARCHAR(12) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'finished')),
  result VARCHAR(12) CHECK (result IS NULL OR result IN ('user_win', 'bot_win', 'draw')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  finished_at TIMESTAMPTZ,
  UNIQUE (tournament_id, user_id, bot_id)
);
CREATE INDEX IF NOT EXISTS tournament_bot_matches_tournament_idx
  ON tournament_bot_matches(tournament_id, status, round_number);

CREATE TABLE IF NOT EXISTS tournament_bye_advancements (
  id BIGSERIAL PRIMARY KEY,
  tournament_id BIGINT NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
  round_number SMALLINT NOT NULL CHECK (round_number > 0),
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  UNIQUE (tournament_id, round_number, user_id)
);



COMMIT;
