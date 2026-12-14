
"use strict";

const express = require("express");
const { pool } = require("../config/database");
const { requireAuth } = require("../middleware/auth");

const router = express.Router();

const USERNAME_PATTERN = /^[a-zA-Z0-9_]{3,30}$/;

function escapeLike(value) {
  return value.replace(/[\\%_]/g, "\\$&");
}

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

    const searchPattern = `%${escapeLike(query)}%`;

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
           username ILIKE $1 ESCAPE E'\\\\'
           OR display_name ILIKE $1 ESCAPE E'\\\\'
         )
       ORDER BY rating DESC
       LIMIT 20`,
      [searchPattern]
    );

    return res.json({
      users: result.rows
    });
  } catch (error) {
    next(error);
  }
});

// MY PROFILE
router.get("/me", requireAuth, async (req, res) => {
  res.set("Cache-Control", "no-store");

  return res.json({
    user: req.user
  });
});

// PUBLIC PLAYER PROFILE
router.get("/:username", async (req, res, next) => {
  try {
    const username = String(req.params.username || "").trim();

    if (!USERNAME_PATTERN.test(username)) {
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

    return res.json({ user });
  } catch (error) {
    next(error);
  }
});

// PLAYER GAME HISTORY
router.get("/:username/games", async (req, res, next) => {
  try {
    const username = String(req.params.username || "").trim();

    if (!USERNAME_PATTERN.test(username)) {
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

    const user = userResult.rows[0];

    if (!user) {
      return res.status(404).json({
        error: "بازیکن موردنظر پیدا نشد."
      });
    }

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
         opponent.username AS opponent_username
       FROM games g
       LEFT JOIN users opponent
         ON opponent.id = CASE
           WHEN g.white_player_id = $1
             THEN g.black_player_id
           ELSE g.white_player_id
         END
       WHERE (
         g.white_player_id = $1
         OR g.black_player_id = $1
       )
       AND g.status = 'finished'
       ORDER BY g.ended_at DESC NULLS LAST
       LIMIT 30`,
      [user.id]
    );

    return res.json({
      games: gamesResult.rows
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
