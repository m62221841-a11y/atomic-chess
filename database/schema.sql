
BEGIN;

-- =========================================
-- 1. USERS
-- =========================================

CREATE TABLE IF NOT EXISTS users (
    id BIGSERIAL PRIMARY KEY,
    username VARCHAR(30) NOT NULL,
    display_name VARCHAR(50) NOT NULL,
    email VARCHAR(255),
    password_hash TEXT NOT NULL,
    avatar_url TEXT,
    bio VARCHAR(300),
    rating INTEGER NOT NULL DEFAULT 1200,
    games_played INTEGER NOT NULL DEFAULT 0,
    games_won INTEGER NOT NULL DEFAULT 0,
    games_lost INTEGER NOT NULL DEFAULT 0,
    games_drawn INTEGER NOT NULL DEFAULT 0,
    is_verified BOOLEAN NOT NULL DEFAULT FALSE,
    is_banned BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS users_username_unique
ON users (LOWER(username));

CREATE UNIQUE INDEX IF NOT EXISTS users_email_unique
ON users (LOWER(email))
WHERE email IS NOT NULL;


-- =========================================
-- 2. ROOMS
-- =========================================

CREATE TABLE IF NOT EXISTS rooms (
    id BIGSERIAL PRIMARY KEY,
    room_code VARCHAR(12) NOT NULL UNIQUE,
    owner_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
    white_player_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
    black_player_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'waiting'
        CHECK (status IN ('waiting', 'playing', 'finished', 'closed')),
    visibility VARCHAR(10) NOT NULL DEFAULT 'private'
        CHECK (visibility IN ('public', 'private')),
    time_control VARCHAR(20) NOT NULL DEFAULT '10+0',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS rooms_status_index
ON rooms(status);

CREATE INDEX IF NOT EXISTS rooms_owner_index
ON rooms(owner_id);


-- =========================================
-- 3. GAMES
-- =========================================

CREATE TABLE IF NOT EXISTS games (
    id BIGSERIAL PRIMARY KEY,
    room_id BIGINT REFERENCES rooms(id) ON DELETE SET NULL,
    white_player_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
    black_player_id BIGINT REFERENCES users(id) ON DELETE SET NULL,

    status VARCHAR(20) NOT NULL DEFAULT 'waiting'
        CHECK (status IN ('waiting', 'playing', 'finished')),

    result VARCHAR(20),

    -- Current application fields
    fen TEXT,
    pgn TEXT,
    turn VARCHAR(5) DEFAULT 'w'
        CHECK (turn IN ('w', 'b')),
    ended_at TIMESTAMPTZ,

    -- Clock fields
    white_time_ms BIGINT,
    black_time_ms BIGINT,
    time_control VARCHAR(20) NOT NULL DEFAULT '10+0',

    started_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    -- Legacy fields retained for compatibility
    current_fen TEXT,
    current_turn VARCHAR(5) DEFAULT 'white',
    finished_at TIMESTAMPTZ
);

-- Make sure the new fields exist in older databases too

ALTER TABLE games
ADD COLUMN IF NOT EXISTS fen TEXT;

ALTER TABLE games
ADD COLUMN IF NOT EXISTS turn VARCHAR(5) DEFAULT 'w';

ALTER TABLE games
ADD COLUMN IF NOT EXISTS ended_at TIMESTAMPTZ;

ALTER TABLE games
ADD COLUMN IF NOT EXISTS pgn TEXT;

-- Copy old data into the new fields

UPDATE games
SET fen = current_fen
WHERE fen IS NULL AND current_fen IS NOT NULL;

UPDATE games
SET turn = CASE
    WHEN current_turn = 'black' THEN 'b'
    ELSE 'w'
END
WHERE current_turn IS NOT NULL;

UPDATE games
SET ended_at = finished_at
WHERE ended_at IS NULL AND finished_at IS NOT NULL;

-- Allow results used by the game server

ALTER TABLE games
DROP CONSTRAINT IF EXISTS games_result_check;

ALTER TABLE games
ADD CONSTRAINT games_result_check
CHECK (
    result IS NULL OR result IN (
        'white_win',
        'black_win',
        'draw',
        'abandoned',
        '1-0',
        '0-1',
        '1/2-1/2'
    )
);

CREATE INDEX IF NOT EXISTS games_white_player_index
ON games(white_player_id);

CREATE INDEX IF NOT EXISTS games_black_player_index
ON games(black_player_id);

CREATE INDEX IF NOT EXISTS games_created_index
ON games(created_at DESC);

CREATE INDEX IF NOT EXISTS games_room_status_index
ON games(room_id, status);


-- =========================================
-- 4. GAME MOVES
-- =========================================

CREATE TABLE IF NOT EXISTS game_moves (
    id BIGSERIAL PRIMARY KEY,
    game_id BIGINT NOT NULL
        REFERENCES games(id) ON DELETE CASCADE,

    move_number INTEGER NOT NULL,

    player_id BIGINT
        REFERENCES users(id) ON DELETE SET NULL,

    color VARCHAR(5)
        CHECK (color IN ('white', 'black')),

    from_square VARCHAR(2) NOT NULL,
    to_square VARCHAR(2) NOT NULL,
    promotion VARCHAR(5),
    san VARCHAR(20) NOT NULL,
    fen_after TEXT NOT NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    UNIQUE(game_id, move_number, color)
);

-- Compatibility with the current game server

ALTER TABLE game_moves
ADD COLUMN IF NOT EXISTS player_id BIGINT
REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE game_moves
ALTER COLUMN color DROP NOT NULL;

CREATE INDEX IF NOT EXISTS game_moves_game_index
ON game_moves(game_id, move_number);

CREATE INDEX IF NOT EXISTS game_moves_player_index
ON game_moves(player_id);


-- =========================================
-- 5. CHAT MESSAGES
-- =========================================

CREATE TABLE IF NOT EXISTS chat_messages (
    id BIGSERIAL PRIMARY KEY,
    room_id BIGINT NOT NULL
        REFERENCES rooms(id) ON DELETE CASCADE,

    user_id BIGINT
        REFERENCES users(id) ON DELETE SET NULL,

    message TEXT NOT NULL
        CHECK (CHAR_LENGTH(message) BETWEEN 1 AND 2000),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS chat_messages_room_index
ON chat_messages(room_id, created_at);


-- =========================================
-- 6. FRIENDSHIPS
-- =========================================

CREATE TABLE IF NOT EXISTS friendships (
    id BIGSERIAL PRIMARY KEY,

    requester_id BIGINT NOT NULL
        REFERENCES users(id) ON DELETE CASCADE,

    addressee_id BIGINT NOT NULL
        REFERENCES users(id) ON DELETE CASCADE,

    status VARCHAR(12) NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'accepted', 'blocked')),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CHECK (requester_id <> addressee_id),
    UNIQUE(requester_id, addressee_id)
);

CREATE INDEX IF NOT EXISTS friendships_addressee_index
ON friendships(addressee_id, status);


-- =========================================
-- 7. RATING HISTORY
-- =========================================

CREATE TABLE IF NOT EXISTS rating_history (
    id BIGSERIAL PRIMARY KEY,

    user_id BIGINT NOT NULL
        REFERENCES users(id) ON DELETE CASCADE,

    game_id BIGINT
        REFERENCES games(id) ON DELETE SET NULL,

    old_rating INTEGER NOT NULL,
    new_rating INTEGER NOT NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS rating_history_user_index
ON rating_history(user_id, created_at DESC);


-- =========================================
-- 8. USER REPORTS
-- =========================================

CREATE TABLE IF NOT EXISTS user_reports (
    id BIGSERIAL PRIMARY KEY,

    reporter_id BIGINT
        REFERENCES users(id) ON DELETE SET NULL,

    reported_user_id BIGINT
        REFERENCES users(id) ON DELETE SET NULL,

    room_id BIGINT
        REFERENCES rooms(id) ON DELETE SET NULL,

    reason VARCHAR(100) NOT NULL,
    details TEXT,

    status VARCHAR(20) NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'reviewing', 'resolved', 'rejected')),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS user_reports_status_index
ON user_reports(status);


-- =========================================
-- 9. AUTOMATIC UPDATED_AT
-- =========================================

CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS users_updated_at ON users;

CREATE TRIGGER users_updated_at
BEFORE UPDATE ON users
FOR EACH ROW
EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS rooms_updated_at ON rooms;

CREATE TRIGGER rooms_updated_at
BEFORE UPDATE ON rooms
FOR EACH ROW
EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS friendships_updated_at ON friendships;

CREATE TRIGGER friendships_updated_at
BEFORE UPDATE ON friendships
FOR EACH ROW
EXECUTE FUNCTION update_updated_at_column();


-- =========================================
-- END OF ATOMIC CHESS DATABASE
-- =========================================

COMMIT;
