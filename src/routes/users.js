
const express = require("express");
const { pool } = require("../config/database");
const { requireAuth } = require("../middleware/auth");

const router = express.Router();

// LEADERBOARD
router.get("/leaderboard", async (req, res, next) => {
  try {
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
       ORDER BY rating DESC, games_won DESC
       LIMIT 50`
    );

    res.json({
      users: result.rows
    });
  } catch (error) {
    next(error);
  }
});

// SEARCH PLAYERS
router.get("/search", requireAuth, async (req, res, next) => {
  try {
    const query = String(req.query.q || "").trim();

    if (query.length < 2 || query.length > 30) {
      return res.status(400).json({
        error: "عبارت جست‌وجو باید بین ۲ تا ۳۰ کاراکتر باشد."
      });
    }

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
         AND (
           username ILIKE $1
           OR display_name ILIKE $1
         )
       ORDER BY rating DESC
       LIMIT 20`,
      [`%${query}%`]
    );

    res.json({
      users: result.rows
    });
  } catch (error) {
    next(error);
  }
});

// MY PROFILE
router.get("/me", requireAuth, async (req, res) => {
  res.json({
    user: req.user
  });
});

// PUBLIC PLAYER PROFILE
router.get("/:username", async (req, res, next) => {
  try {
    const username = String(req.params.username || "").trim();

    if (!/^[a-zA-Z0-9_]{3,30}$/.test(username)) {
      return res.status(400).json({
        error: "نام کاربری معتبر نیست."
      });
    }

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
       WHERE LOWER(username) = LOWER($1)
         AND is_banned = FALSE
       LIMIT 1`,
      [username]
    );

    const user = result.rows[0];

    if (!user) {
      return res.status(404).json({
        error: "بازیکن موردنظر پیدا نشد."
      });
    }

    res.json({ user });
  } catch (error) {
    next(error);
  }
});

// PLAYER GAME HISTORY
router.get("/:username/games", async (req, res, next) => {
  try {
    const username = String(req.params.username || "").trim();

    if (!/^[a-zA-Z0-9_]{3,30}$/.test(username)) {
      return res.status(400).json({
        error: "نام کاربری معتبر نیست."
      });
    }

    const userResult = await pool.query(
      `SELECT id
       FROM users
       WHERE LOWER(username) = LOWER($1)
         AND is_banned = FALSE
       LIMIT 1`,
      [username]
    );

    if (!userResult.rows[0]) {
      return res.status(404).json({
        error: "بازیکن موردنظر پیدا نشد."
      });
    }

    const userId = userResult.rows[0].id;

    const gamesResult = await pool.query(
      `SELECT
         g.id,
         g.result,
         g.time_control,
         g.pgn,
         g.started_at,
         g.ended_at,
         CASE
           WHEN g.white_player_id = $1 THEN 'white'
           ELSE 'black'
         END AS player_color,
         CASE
           WHEN g.white_player_id = $1 THEN
             (SELECT username FROM users WHERE id = g.black_player_id)
           ELSE
             (SELECT username FROM users WHERE id = g.white_player_id)
         END AS opponent_username
       FROM games g
       WHERE (
         g.white_player_id = $1
         OR g.black_player_id = $1
       )
       AND g.status = 'finished'
       ORDER BY g.ended_at DESC NULLS LAST
       LIMIT 30`,
      [userId]
    );

    res.json({
      games: gamesResult.rows
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
