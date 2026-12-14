
const express = require("express");
const router = express.Router();

const { pool } = require("../config/database");
const { requireAuth } = require("../middleware/auth");

// تعداد نتایج در هر درخواست
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;

function getPagination(query) {
  const requestedLimit = Number.parseInt(query.limit, 10);
  const requestedOffset = Number.parseInt(query.offset, 10);

  return {
    limit: Number.isInteger(requestedLimit)
      ? Math.min(Math.max(requestedLimit, 1), MAX_LIMIT)
      : DEFAULT_LIMIT,

    offset: Number.isInteger(requestedOffset)
      ? Math.max(requestedOffset, 0)
      : 0
  };
}

function publicUser(user) {
  if (!user) return null;

  return {
    id: user.id,
    username: user.username,
    displayName: user.display_name,
    avatarUrl: user.avatar_url,
    bio: user.bio,
    rating: user.rating,
    gamesPlayed: user.games_played,
    gamesWon: user.games_won,
    gamesLost: user.games_lost,
    gamesDrawn: user.games_drawn,
    createdAt: user.created_at
  };
}

// -----------------------------
// جدول رتبه‌بندی
// GET /api/users/leaderboard
// -----------------------------

router.get("/leaderboard", async (req, res, next) => {
  try {
    const { limit, offset } = getPagination(req.query);

    const result = await pool.query(
      `SELECT
         id,
         username,
         display_name,
         avatar_url,
         rating,
         games_played,
         games_won,
         games_lost,
         games_drawn
       FROM users
       WHERE is_banned = FALSE
       ORDER BY rating DESC, games_won DESC, username ASC
       LIMIT $1 OFFSET $2`,
      [limit, offset]
    );

    res.json({
      success: true,
      users: result.rows.map((user, index) => ({
        rank: offset + index + 1,
        ...publicUser(user)
      }))
    });
  } catch (error) {
    next(error);
  }
});

// -----------------------------
// جست‌وجوی بازیکن‌ها
// GET /api/users/search?q=...
// -----------------------------

router.get("/search", requireAuth, async (req, res, next) => {
  try {
    const query = String(req.query.q || "").trim();

    if (query.length < 2) {
      return res.status(400).json({
        success: false,
        message: "برای جست‌وجو حداقل دو حرف وارد کن."
      });
    }

    const { limit } = getPagination(req.query);

    const result = await pool.query(
      `SELECT
         id,
         username,
         display_name,
         avatar_url,
         rating,
         games_played
       FROM users
       WHERE is_banned = FALSE
         AND id <> $1
         AND (
           username ILIKE $2
           OR display_name ILIKE $2
         )
       ORDER BY rating DESC
       LIMIT $3`,
      [req.user.id, `%${query}%`, limit]
    );

    res.json({
      success: true,
      users: result.rows.map(publicUser)
    });
  } catch (error) {
    next(error);
  }
});

// -----------------------------
// پروفایل خود کاربر
// GET /api/users/me
// -----------------------------

router.get("/me", requireAuth, async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT
         id,
         username,
         display_name,
         email,
         avatar_url,
         bio,
         rating,
         games_played,
         games_won,
         games_lost,
         games_drawn,
         created_at
       FROM users
       WHERE id = $1
         AND is_banned = FALSE`,
      [req.user.id]
    );

    if (!result.rows[0]) {
      return res.status(404).json({
        success: false,
        message: "کاربر پیدا نشد."
      });
    }

    res.json({
      success: true,
      user: {
        ...publicUser(result.rows[0]),
        email: result.rows[0].email
      }
    });
  } catch (error) {
    next(error);
  }
});

// -----------------------------
// تاریخچه بازی‌های کاربر
// GET /api/users/:username/games
// -----------------------------

router.get("/:username/games", async (req, res, next) => {
  try {
    const username = String(req.params.username || "").trim();

    const userResult = await pool.query(
      `SELECT id, username
       FROM users
       WHERE username = $1
         AND is_banned = FALSE`,
      [username]
    );

    const user = userResult.rows[0];

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "کاربر پیدا نشد."
      });
    }

    const { limit, offset } = getPagination(req.query);

    const gamesResult = await pool.query(
      `SELECT
         g.id,
         g.result,
         g.status,
         g.started_at,
         g.ended_at,
         g.white_player_id,
         g.black_player_id,
         white.username AS white_username,
         white.display_name AS white_display_name,
         black.username AS black_username,
         black.display_name AS black_display_name
       FROM games g
       LEFT JOIN users white
         ON white.id = g.white_player_id
       LEFT JOIN users black
         ON black.id = g.black_player_id
       WHERE (
         g.white_player_id = $1
         OR g.black_player_id = $1
       )
       ORDER BY g.started_at DESC NULLS LAST
       LIMIT $2 OFFSET $3`,
      [user.id, limit, offset]
    );

    res.json({
      success: true,
      games: gamesResult.rows.map((game) => ({
        id: game.id,
        result: game.result,
        status: game.status,
        startedAt: game.started_at,
        endedAt: game.ended_at,
        color:
          String(game.white_player_id) === String(user.id)
            ? "white"
            : "black",
        opponent:
          String(game.white_player_id) === String(user.id)
            ? {
                username: game.black_username,
                displayName: game.black_display_name
              }
            : {
                username: game.white_username,
                displayName: game.white_display_name
              }
      }))
    });
  } catch (error) {
    next(error);
  }
});

// -----------------------------
// پروفایل عمومی بازیکن
// GET /api/users/:username
// -----------------------------

router.get("/:username", async (req, res, next) => {
  try {
    const username = String(req.params.username || "").trim();

    const result = await pool.query(
      `SELECT
         id,
         username,
         display_name,
         avatar_url,
         bio,
         rating,
         games_played,
         games_won,
         games_lost,
         games_drawn,
         created_at
       FROM users
       WHERE username = $1
         AND is_banned = FALSE`,
      [username]
    );

    if (!result.rows[0]) {
      return res.status(404).json({
        success: false,
        message: "کاربر پیدا نشد."
      });
    }

    res.json({
      success: true,
      user: publicUser(result.rows[0])
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
