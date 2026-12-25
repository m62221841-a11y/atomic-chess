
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
         AND NOT EXISTS (
           SELECT 1 FROM ranking_exclusions x
           WHERE x.ranking_key = 'global' AND x.user_id = users.id
         )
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

// UPDATE MY PUBLIC PROFILE
router.put("/me/profile", requireAuth, async (req, res, next) => {
  try {
    const displayName = String(req.body?.displayName || "").trim();
    const bio = String(req.body?.bio || "").trim();
    const avatarUrl = String(req.body?.avatarUrl || "").trim();

    if (displayName.length < 2 || displayName.length > 50) {
      return res.status(400).json({ error: "نام نمایشی باید بین ۲ تا ۵۰ نویسه باشد." });
    }
    if (bio.length > 300) {
      return res.status(400).json({ error: "معرفی پروفایل حداکثر ۳۰۰ نویسه است." });
    }
    if (avatarUrl && (avatarUrl.length > 500 || !/^https:\/\//i.test(avatarUrl))) {
      return res.status(400).json({ error: "نشانی تصویر باید یک پیوند HTTPS معتبر باشد." });
    }

    const result = await pool.query(
      `UPDATE users
       SET display_name = $1, bio = $2, avatar_url = $3, updated_at = NOW()
       WHERE id = $4
       RETURNING id, username, display_name, avatar_url, bio, rating,
                 games_played, games_won, games_lost, games_drawn, created_at`,
      [displayName, bio || null, avatarUrl || null, req.user.id]
    );
    return res.json({ user: result.rows[0], message: "پروفایل ذخیره شد." });
  } catch (error) {
    return next(error);
  }
});

// SAVED BOARD AND PIECE PREFERENCES
const BOARD_THEMES = new Set(["green", "blue", "wood", "slate"]);
const PIECE_STYLES = new Set(["classic", "bright", "soft"]);

router.get("/me/preferences", requireAuth, async (req, res, next) => {
  try {
    const result = await pool.query(
      `INSERT INTO user_preferences (user_id)
       VALUES ($1)
       ON CONFLICT (user_id) DO UPDATE SET updated_at = user_preferences.updated_at
       RETURNING board_theme, piece_style`,
      [req.user.id]
    );
    return res.json({ preferences: result.rows[0] });
  } catch (error) {
    return next(error);
  }
});

router.put("/me/preferences", requireAuth, async (req, res, next) => {
  try {
    const boardTheme = String(req.body?.boardTheme || "green");
    const pieceStyle = String(req.body?.pieceStyle || "classic");
    if (!BOARD_THEMES.has(boardTheme) || !PIECE_STYLES.has(pieceStyle)) {
      return res.status(400).json({ error: "تنظیمات ظاهری انتخاب‌شده معتبر نیست." });
    }
    const result = await pool.query(
      `INSERT INTO user_preferences (user_id, board_theme, piece_style)
       VALUES ($1, $2, $3)
       ON CONFLICT (user_id) DO UPDATE
       SET board_theme = EXCLUDED.board_theme,
           piece_style = EXCLUDED.piece_style,
           updated_at = NOW()
       RETURNING board_theme, piece_style`,
      [req.user.id, boardTheme, pieceStyle]
    );
    return res.json({ preferences: result.rows[0], message: "ظاهر صفحه ذخیره شد." });
  } catch (error) {
    return next(error);
  }
});

const ACHIEVEMENTS = [
  { code: "first_game", title: "اولین مسابقه", description: "ثبت اولین بازی", icon: "♟", test: user => Number(user.games_played) >= 1 },
  { code: "first_win", title: "اولین پیروزی", description: "بردن اولین بازی", icon: "🏅", test: user => Number(user.games_won) >= 1 },
  { code: "ten_wins", title: "ده پیروزی", description: "رسیدن به ۱۰ برد", icon: "🏆", test: user => Number(user.games_won) >= 10 },
  { code: "fifty_games", title: "بازیکن پرتلاش", description: "انجام ۵۰ بازی", icon: "⭐", test: user => Number(user.games_played) >= 50 },
  { code: "hundred_games", title: "صد مسابقه", description: "انجام ۱۰۰ بازی", icon: "💎", test: user => Number(user.games_played) >= 100 },
  { code: "rating_1400", title: "استاد رو به رشد", description: "رسیدن به امتیاز ۱۴۰۰", icon: "👑", test: user => Number(user.rating) >= 1400 },
  { code: "five_draws", title: "صلح‌طلب", description: "ثبت ۵ بازی مساوی", icon: "🤝", test: user => Number(user.games_drawn) >= 5 },
  { code: "level_five", title: "پیشرفت پیوسته", description: "رسیدن به ۵۰۰ امتیاز تجربه", icon: "⚡", test: user => Number(user.experience_points) >= 500 }
];

// Earned achievements are persisted, while their conditions come from real stats.
router.get("/:username/achievements", async (req, res, next) => {
  try {
    const username = String(req.params.username || "").trim();
    if (!USERNAME_PATTERN.test(username)) {
      return res.status(400).json({ error: "نام کاربری معتبر نیست." });
    }
    const found = await pool.query(
      `SELECT id, username, rating, games_played, games_won, games_drawn
       FROM users WHERE LOWER(username) = LOWER($1) AND is_banned = FALSE LIMIT 1`,
      [username]
    );
    const user = found.rows[0];
    if (!user) return res.status(404).json({ error: "بازیکن پیدا نشد." });

    const allStats = await pool.query(
      "SELECT games_played, games_won, games_drawn, experience_points FROM users WHERE id = $1",
      [user.id]
    );
    Object.assign(user, allStats.rows[0] || {});
    for (const achievement of ACHIEVEMENTS) {
      if (achievement.test(user)) {
        await pool.query(
          `INSERT INTO user_achievements (user_id, achievement_code)
           VALUES ($1, $2) ON CONFLICT (user_id, achievement_code) DO NOTHING`,
          [user.id, achievement.code]
        );
      }
    }
    const earned = await pool.query(
      "SELECT achievement_code, earned_at FROM user_achievements WHERE user_id = $1 ORDER BY earned_at",
      [user.id]
    );
    const earnedMap = new Map(earned.rows.map(row => [row.achievement_code, row.earned_at]));
    return res.json({
      achievements: ACHIEVEMENTS.map(item => ({
        code: item.code, title: item.title, description: item.description,
        icon: item.icon, earned: earnedMap.has(item.code),
        earnedAt: earnedMap.get(item.code) || null
      }))
    });
  } catch (error) {
    return next(error);
  }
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
         experience_points,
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

// Save a completed bot game for the signed-in player.
router.post("/me/bot-games", requireAuth, async (req, res, next) => {
  try {
    const pgn = String(req.body?.pgn || "").trim();
    const result = String(req.body?.result || "");
    const botLevel = Number(req.body?.botLevel || 1);
    if (!pgn || pgn.length > 20000) {
      return res.status(400).json({ error: "فایل PGN معتبر نیست." });
    }
    if (!["win", "loss", "draw"].includes(result) || !Number.isInteger(botLevel) || botLevel < 1 || botLevel > 4) {
      return res.status(400).json({ error: "نتیجه یا سطح بات معتبر نیست." });
    }
    const saved = await pool.query(
      `INSERT INTO bot_game_history (user_id, result, pgn, bot_level)
       VALUES ($1, $2, $3, $4)
       RETURNING id, result, pgn, bot_level, created_at`,
      [req.user.id, result, pgn, botLevel]
    );
    return res.status(201).json({ game: saved.rows[0] });
  } catch (error) {
    return next(error);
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
      `SELECT *
       FROM (
         SELECT
           g.id,
           g.result,
           g.time_control,
           g.pgn,
           g.started_at,
           g.ended_at,
           CASE WHEN g.white_player_id = $1 THEN 'white' ELSE 'black' END AS player_color,
           opponent.username AS opponent_username,
           'human'::text AS game_type
         FROM games g
         LEFT JOIN users opponent
           ON opponent.id = CASE
             WHEN g.white_player_id = $1 THEN g.black_player_id
             ELSE g.white_player_id
           END
         WHERE (g.white_player_id = $1 OR g.black_player_id = $1)
           AND g.status = 'finished'
           AND g.ended_at >= NOW() - INTERVAL '30 days'
           AND g.ended_at <= NOW()

         UNION ALL

         SELECT
           bg.id,
           CASE bg.result WHEN 'win' THEN 'white_win' WHEN 'loss' THEN 'black_win' ELSE 'draw' END AS result,
           NULL::varchar AS time_control,
           bg.pgn,
           bg.created_at AS started_at,
           bg.created_at AS ended_at,
           'white'::text AS player_color,
           'Atomic Chess Bot'::text AS opponent_username,
           'bot'::text AS game_type
         FROM bot_game_history bg
         WHERE bg.user_id = $1
           AND bg.created_at >= NOW() - INTERVAL '30 days'
           AND bg.created_at <= NOW()
       ) AS recent_games
       ORDER BY ended_at DESC NULLS LAST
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
