BEGIN;

CREATE TABLE IF NOT EXISTS email_verification_tokens (
    id BIGSERIAL PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash CHAR(64) NOT NULL UNIQUE,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS email_verification_tokens_user_index
ON email_verification_tokens(user_id);

CREATE INDEX IF NOT EXISTS email_verification_tokens_expiry_index
ON email_verification_tokens(expires_at);

CREATE TABLE IF NOT EXISTS password_reset_tokens (
    id BIGSERIAL PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash CHAR(64) NOT NULL UNIQUE,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS password_reset_tokens_user_index
ON password_reset_tokens(user_id);

CREATE INDEX IF NOT EXISTS password_reset_tokens_expiry_index
ON password_reset_tokens(expires_at);

CREATE TABLE IF NOT EXISTS tournaments (
    id BIGSERIAL PRIMARY KEY,
    name VARCHAR(60) NOT NULL,
    description VARCHAR(300),
    owner_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    status VARCHAR(20) NOT NULL DEFAULT 'registration'
        CHECK (status IN ('registration', 'in_progress', 'completed', 'cancelled')),
    time_control VARCHAR(20) NOT NULL DEFAULT '10+0',
    max_players SMALLINT NOT NULL DEFAULT 8
        CHECK (max_players BETWEEN 2 AND 12),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS tournaments_status_created_index
ON tournaments(status, created_at DESC);

CREATE INDEX IF NOT EXISTS tournaments_owner_index
ON tournaments(owner_id);

CREATE TABLE IF NOT EXISTS tournament_players (
    id BIGSERIAL PRIMARY KEY,
    tournament_id BIGINT NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(tournament_id, user_id)
);

CREATE INDEX IF NOT EXISTS tournament_players_user_index
ON tournament_players(user_id, joined_at DESC);

CREATE TABLE IF NOT EXISTS tournament_matches (
    id BIGSERIAL PRIMARY KEY,
    tournament_id BIGINT NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
    round_number SMALLINT NOT NULL CHECK (round_number > 0),
    room_id BIGINT NOT NULL UNIQUE REFERENCES rooms(id) ON DELETE CASCADE,
    white_player_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    black_player_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    status VARCHAR(20) NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'finished')),
    result VARCHAR(20)
        CHECK (result IS NULL OR result IN ('white_win', 'black_win', 'draw', 'abandoned')),
    winner_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    finished_at TIMESTAMPTZ,
    CHECK (white_player_id <> black_player_id)
);

CREATE INDEX IF NOT EXISTS tournament_matches_tournament_round_index
ON tournament_matches(tournament_id, round_number, id);

CREATE INDEX IF NOT EXISTS tournament_matches_status_index
ON tournament_matches(tournament_id, status);

COMMIT;
