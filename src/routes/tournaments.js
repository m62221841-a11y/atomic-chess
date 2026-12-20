"use strict";

const express = require("express");
const crypto = require("crypto");

const { pool } = require("../config/database");
const { requireAuth } = require("../middleware/auth");
const { createRoundRobinSchedule, createKnockoutSchedule } = require("../services/tournament");

const router = express.Router();

const ALLOWED_TIME_CONTROLS = [
  "1+0", "2+1", "3+0", "3+2", "5+0",
  "5+3", "10+0", "10+5", "15+10", "30+0"
];

function parseId(value) {
  const id = String(value || "");
  return /^\d{1,18}$/.test(id) ? id : null;
}

function createRoomCode() {
  return crypto.randomBytes(4).toString("hex").toUpperCase();
}

async function insertTournamentRoom(client, tournament, whiteId, blackId) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = createRoomCode();
    const result = await client.query(
      `INSERT INTO rooms (
         room_code, owner_id, white_player_id, black_player_id,
         status, visibility, time_control
       )
       VALUES ($1, $2, $3, $4, 'playing', 'private', $5)
       ON CONFLICT (room_code) DO NOTHING
       RETURNING id, room_code`,
      [
        code,
        tournament.owner_id,
        whiteId,
        blackId,
        tournament.time_control
      ]
    );

    if (result.rows[0]) {
      return result.rows[0];
    }
  }

  throw new Error("ساخت اتاق مسابقه ناموفق بود.");
}

// Public tournament directory.
router.get("/", async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT
         t.id,
         t.name,
         t.description,
         t.status,
         t.format,
         t.time_control,
         t.max_players,
         t.created_at,
         t.started_at,
         t.completed_at,
         t.owner_id,
         u.username AS owner_username,
         u.display_name AS owner_display_name,
         COUNT(tp.user_id)::INTEGER AS participant_count
       FROM tournaments t
       JOIN users u ON u.id = t.owner_id
       LEFT JOIN tournament_players tp ON tp.tournament_id = t.id
       WHERE t.status <> 'cancelled'
       GROUP BY t.id, u.username, u.display_name
       ORDER BY
         CASE t.status
           WHEN 'registration' THEN 0
           WHEN 'in_progress' THEN 1
           ELSE 2
         END,
         t.created_at DESC
       LIMIT 50`
    );

    return res.json({ tournaments: result.rows });
  } catch (error) {
    return next(error);
  }
});

// Create a round-robin league and automatically register its organizer.
router.post("/", requireAuth, async (req, res, next) => {
  const name = String(req.body?.name || "").trim();
  const description = String(req.body?.description || "").trim();
  const timeControl = String(req.body?.timeControl || "10+0");
  const maxPlayers = Number(req.body?.maxPlayers || 8);
  const format = String(req.body?.format || "round_robin");

  if (name.length < 3 || name.length > 60) {
    return res.status(400).json({
      error: "نام لیگ باید بین ۳ تا ۶۰ کاراکتر باشد."
    });
  }

  if (description.length > 300) {
    return res.status(400).json({
      error: "توضیحات نباید بیشتر از ۳۰۰ کاراکتر باشد."
    });
  }

  if (!["round_robin", "knockout"].includes(format)) {
    return res.status(400).json({ error: "نوع مسابقه معتبر نیست." });
  }

  if (!ALLOWED_TIME_CONTROLS.includes(timeControl)) {
    return res.status(400).json({
      error: "زمان بازی انتخاب‌شده معتبر نیست."
    });
  }

  if (!Number.isInteger(maxPlayers) || maxPlayers < 2 || maxPlayers > 12) {
    return res.status(400).json({
      error: "ظرفیت لیگ باید بین ۲ تا ۱۲ بازیکن باشد."
    });
  }

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const created = await client.query(
      `INSERT INTO tournaments (
         name, description, owner_id, time_control, max_players, format
       )
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, name, description, owner_id, status,
                 time_control, max_players, format, created_at`,
      [
        name,
        description || null,
        req.user.id,
        timeControl,
        maxPlayers,
        format
      ]
    );

    const tournament = created.rows[0];

    await client.query(
      `INSERT INTO tournament_players (tournament_id, user_id)
       VALUES ($1, $2)`,
      [tournament.id, req.user.id]
    );

    await client.query("COMMIT");

    return res.status(201).json({
      message: "لیگ ساخته شد و شما به آن پیوستید.",
      tournament
    });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    return next(error);
  } finally {
    client.release();
  }
});

// Tournament details, standings and match rooms.
router.get("/:id", async (req, res, next) => {
  const tournamentId = parseId(req.params.id);

  if (!tournamentId) {
    return res.status(400).json({ error: "شناسه لیگ معتبر نیست." });
  }

  try {
    const tournamentResult = await pool.query(
      `SELECT
         t.*,
         u.username AS owner_username,
         u.display_name AS owner_display_name,
         COUNT(tp.user_id)::INTEGER AS participant_count
       FROM tournaments t
       JOIN users u ON u.id = t.owner_id
       LEFT JOIN tournament_players tp ON tp.tournament_id = t.id
       WHERE t.id = $1
       GROUP BY t.id, u.username, u.display_name
       LIMIT 1`,
      [tournamentId]
    );

    const tournament = tournamentResult.rows[0];

    if (!tournament) {
      return res.status(404).json({ error: "لیگ موردنظر پیدا نشد." });
    }

    const [playersResult, matchesResult] = await Promise.all([
      pool.query(
        `SELECT
           tp.user_id,
           tp.joined_at,
           u.username,
           u.display_name,
           u.rating
         FROM tournament_players tp
         JOIN users u ON u.id = tp.user_id
         WHERE tp.tournament_id = $1
         ORDER BY tp.joined_at, tp.user_id`,
        [tournamentId]
      ),
      pool.query(
        `SELECT
           tm.id,
           tm.round_number,
           tm.status,
           tm.result,
           tm.winner_id,
           tm.white_player_id,
           tm.black_player_id,
           tm.finished_at,
           r.room_code,
           white.username AS white_username,
           white.display_name AS white_display_name,
           black.username AS black_username,
           black.display_name AS black_display_name
         FROM tournament_matches tm
         JOIN rooms r ON r.id = tm.room_id
         JOIN users white ON white.id = tm.white_player_id
         JOIN users black ON black.id = tm.black_player_id
         WHERE tm.tournament_id = $1
         ORDER BY tm.round_number, tm.id`,
        [tournamentId]
      )
    ]);

    const standings = new Map(
      playersResult.rows.map((player) => [
        String(player.user_id),
        {
          ...player,
          played: 0,
          wins: 0,
          draws: 0,
          losses: 0,
          points: 0
        }
      ])
    );

    for (const match of matchesResult.rows) {
      if (match.status !== "finished") continue;

      const white = standings.get(String(match.white_player_id));
      const black = standings.get(String(match.black_player_id));

      if (!white || !black) continue;

      white.played++;
      black.played++;

      if (match.result === "white_win") {
        white.wins++;
        white.points += 3;
        black.losses++;
      } else if (match.result === "black_win") {
        black.wins++;
        black.points += 3;
        white.losses++;
      } else if (match.result === "draw") {
        white.draws++;
        black.draws++;
        white.points++;
        black.points++;
      }
    }

    const sortedStandings = Array.from(standings.values()).sort(
      (first, second) =>
        second.points - first.points ||
        second.wins - first.wins ||
        Number(second.rating) - Number(first.rating) ||
        first.username.localeCompare(second.username)
    );

    return res.json({
      tournament,
      standings: sortedStandings,
      matches: matchesResult.rows
    });
  } catch (error) {
    return next(error);
  }
});

// Join while registration is open.
router.post("/:id/join", requireAuth, async (req, res, next) => {
  const tournamentId = parseId(req.params.id);

  if (!tournamentId) {
    return res.status(400).json({ error: "شناسه لیگ معتبر نیست." });
  }

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const tournamentResult = await client.query(
      `SELECT id, status, max_players
       FROM tournaments
       WHERE id = $1
       FOR UPDATE`,
      [tournamentId]
    );

    const tournament = tournamentResult.rows[0];

    if (!tournament) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "لیگ موردنظر پیدا نشد." });
    }

    if (tournament.status !== "registration") {
      await client.query("ROLLBACK");
      return res.status(409).json({
        error: "ثبت‌نام این لیگ به پایان رسیده است."
      });
    }

    const existing = await client.query(
      `SELECT 1
       FROM tournament_players
       WHERE tournament_id = $1 AND user_id = $2`,
      [tournamentId, req.user.id]
    );

    if (existing.rowCount > 0) {
      await client.query("COMMIT");
      return res.json({ message: "از قبل عضو این لیگ هستید." });
    }

    const countResult = await client.query(
      `SELECT COUNT(*)::INTEGER AS count
       FROM tournament_players
       WHERE tournament_id = $1`,
      [tournamentId]
    );

    if (countResult.rows[0].count >= tournament.max_players) {
      await client.query("ROLLBACK");
      return res.status(409).json({ error: "ظرفیت لیگ تکمیل شده است." });
    }

    await client.query(
      `INSERT INTO tournament_players (tournament_id, user_id)
       VALUES ($1, $2)`,
      [tournamentId, req.user.id]
    );

    await client.query("COMMIT");

    return res.status(201).json({ message: "با موفقیت عضو لیگ شدید." });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    return next(error);
  } finally {
    client.release();
  }
});

// Start all scheduled rounds; every pair plays exactly once.
router.post("/:id/start", requireAuth, async (req, res, next) => {
  const tournamentId = parseId(req.params.id);

  if (!tournamentId) {
    return res.status(400).json({ error: "شناسه لیگ معتبر نیست." });
  }

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const tournamentResult = await client.query(
      `SELECT *
       FROM tournaments
       WHERE id = $1
       FOR UPDATE`,
      [tournamentId]
    );

    const tournament = tournamentResult.rows[0];

    if (!tournament) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "لیگ موردنظر پیدا نشد." });
    }

    if (String(tournament.owner_id) !== String(req.user.id)) {
      await client.query("ROLLBACK");
      return res.status(403).json({ error: "فقط سازنده لیگ می‌تواند آن را آغاز کند." });
    }

    if (tournament.status !== "registration") {
      await client.query("ROLLBACK");
      return res.status(409).json({ error: "این لیگ قبلاً آغاز شده یا پایان یافته است." });
    }

    const playersResult = await client.query(
      `SELECT tp.user_id
       FROM tournament_players tp
       JOIN users u ON u.id = tp.user_id
       WHERE tp.tournament_id = $1 AND u.is_banned = FALSE
       ORDER BY tp.joined_at, tp.user_id`,
      [tournamentId]
    );

    const playerIds = playersResult.rows.map((row) => String(row.user_id));

    if (playerIds.length < 2) {
      await client.query("ROLLBACK");
      return res.status(400).json({
        error: "برای آغاز لیگ دست‌کم دو بازیکن لازم است."
      });
    }

    if (tournament.format === "knockout" && ![2, 4, 8].includes(playerIds.length)) {
      await client.query("ROLLBACK");
      return res.status(400).json({
        error: "برای مسابقه حذفی باید دقیقاً ۲، ۴ یا ۸ بازیکن ثبت‌نام کرده باشند."
      });
    }

    const rounds = tournament.format === "knockout"
      ? createKnockoutSchedule(playerIds)
      : createRoundRobinSchedule(playerIds);
    let matchCount = 0;

    for (let roundIndex = 0; roundIndex < rounds.length; roundIndex++) {
      for (const match of rounds[roundIndex]) {
        const room = await insertTournamentRoom(
          client,
          tournament,
          match.whitePlayerId,
          match.blackPlayerId
        );

        await client.query(
          `INSERT INTO tournament_matches (
             tournament_id, round_number, room_id,
             white_player_id, black_player_id
           )
           VALUES ($1, $2, $3, $4, $5)`,
          [
            tournamentId,
            roundIndex + 1,
            room.id,
            match.whitePlayerId,
            match.blackPlayerId
          ]
        );

        matchCount++;
      }
    }

    await client.query(
      `UPDATE tournaments
       SET status = 'in_progress', started_at = NOW()
       WHERE id = $1`,
      [tournamentId]
    );

    await client.query("COMMIT");

    return res.json({
      message: tournament.format === "knockout"
        ? "مسابقه حذفی آغاز شد؛ برنده‌ها به دور بعد می‌روند. مساوی باعث ساخت بازی تکراری می‌شود."
        : "لیگ آغاز شد. برنامه همه دورها ساخته شده است.",
      rounds: rounds.length,
      matches: matchCount
    });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    return next(error);
  } finally {
    client.release();
  }
});

module.exports = router;
