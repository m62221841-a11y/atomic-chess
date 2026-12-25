"use strict";

const express = require("express");
const crypto = require("crypto");

const { pool } = require("../config/database");
const { requireAuth, optionalAuth } = require("../middleware/auth");
const { createRoundRobinSchedule } = require("../services/tournament");

const router = express.Router();

function getCurrentSeasonKey(date = new Date()) {
  return `${date.getUTCFullYear()}-Q${Math.floor(date.getUTCMonth() / 3) + 1}`;
}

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
router.get("/", optionalAuth, async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT
         t.id,
         t.name,
         t.description,
         t.status,
         t.time_control,
         t.max_players,
         t.format,
         t.is_private,
         t.demo_entry_amount,
         t.entry_amount,
         t.prize_amount,
         t.prize_description,
         t.created_at,
         t.started_at,
         t.completed_at,
         t.season_key,
         t.owner_id,
         u.username AS owner_username,
         u.display_name AS owner_display_name,
         (COUNT(tp.user_id) + (SELECT COUNT(*) FROM tournament_bots tb WHERE tb.tournament_id = t.id))::INTEGER AS participant_count
       FROM tournaments t
       JOIN users u ON u.id = t.owner_id
       LEFT JOIN tournament_players tp ON tp.tournament_id = t.id
       WHERE t.status <> 'cancelled'
         AND t.category = $2
         AND (t.is_private = FALSE OR t.owner_id = $1 OR EXISTS (SELECT 1 FROM tournament_players mine WHERE mine.tournament_id = t.id AND mine.user_id = $1))
       GROUP BY t.id, u.username, u.display_name
       ORDER BY
         CASE t.status
           WHEN 'registration' THEN 0
           WHEN 'in_progress' THEN 1
           ELSE 2
         END,
         t.created_at DESC
       LIMIT 50`,
      [req.user?.id || null, req.query?.type === "competition" ? "competition" : "league"]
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
  const format = ["round_robin", "single_elimination", "groups"].includes(req.body?.format) ? req.body.format : "round_robin";
  const isPrivate = req.body?.isPrivate === true;
  const inviteCode = isPrivate ? crypto.randomBytes(5).toString("hex").toUpperCase() : null;
  const category = req.body?.category === "competition" ? "competition" : "league";
  const demoEntryAmount = category === "competition" ? Number(req.body?.entryAmount || 0) : 0;
  const prizeAmount = category === "competition" ? Number(req.body?.prizeAmount || 0) : 0;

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

  if (!ALLOWED_TIME_CONTROLS.includes(timeControl)) {
    return res.status(400).json({
      error: "زمان بازی انتخاب‌شده معتبر نیست."
    });
  }

  if (!Number.isInteger(demoEntryAmount) || demoEntryAmount < 0 || demoEntryAmount > 100000000 || !Number.isInteger(prizeAmount) || prizeAmount < 0 || prizeAmount > 1000000000) {
    return res.status(400).json({ error: "مبلغ ورودی یا جایزه از محدوده مجاز بیشتر است." });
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
         name, description, owner_id, time_control, max_players,
         format, is_private, invite_code, demo_entry_amount, entry_amount, prize_amount, prize_description, payments_enabled, category
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, FALSE, $13)
       RETURNING id, name, description, owner_id, status,
                 time_control, max_players, format, is_private, invite_code,
                 demo_entry_amount, entry_amount, prize_amount, prize_description, payments_enabled, category, created_at`,
      [
        name,
        description || null,
        req.user.id,
        timeControl,
        maxPlayers,
        format,
        isPrivate,
        inviteCode,
        demoEntryAmount,
        demoEntryAmount,
        prizeAmount,
        String(req.body?.prizeDescription || "").trim().slice(0, 300),
        category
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
      message: category === "competition" ? "تورنمنت ساخته شد و شما ثبت‌نام شدید." : "لیگ رایگان ساخته شد و شما به آن پیوستید.",
      tournament
    });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    return next(error);
  } finally {
    client.release();
  }
});

// Current-season standings for all finished friendly-league matches.
router.get("/seasons/current/standings", optionalAuth, async (req, res, next) => {
  try {
    const seasonKey = getCurrentSeasonKey();
    const result = await pool.query(
      `WITH player_results AS (
         SELECT tm.white_player_id AS user_id,
                CASE WHEN tm.result='white_win' THEN 'win'
                     WHEN tm.result='draw' THEN 'draw' ELSE 'loss' END AS outcome
         FROM tournament_matches tm
         JOIN tournaments t ON t.id=tm.tournament_id
         WHERE t.category='league' AND t.season_key=$1 AND tm.status='finished'
         UNION ALL
         SELECT tm.black_player_id AS user_id,
                CASE WHEN tm.result='black_win' THEN 'win'
                     WHEN tm.result='draw' THEN 'draw' ELSE 'loss' END AS outcome
         FROM tournament_matches tm
         JOIN tournaments t ON t.id=tm.tournament_id
         WHERE t.category='league' AND t.season_key=$1 AND tm.status='finished'
       )
       SELECT u.id, u.username, u.display_name, u.avatar_url, u.rating,
              COUNT(*)::INTEGER AS played,
              SUM(CASE WHEN p.outcome='win' THEN 3 WHEN p.outcome='draw' THEN 1 ELSE 0 END)::INTEGER AS points,
              SUM(CASE WHEN p.outcome='win' THEN 1 ELSE 0 END)::INTEGER AS wins,
              SUM(CASE WHEN p.outcome='draw' THEN 1 ELSE 0 END)::INTEGER AS draws
       FROM player_results p
       JOIN users u ON u.id=p.user_id AND u.is_banned=FALSE
       WHERE NOT EXISTS (
         SELECT 1 FROM ranking_exclusions x
         WHERE x.ranking_key = 'seasonal' AND x.user_id = u.id
       )
       GROUP BY u.id
       ORDER BY points DESC, wins DESC, rating DESC, u.username
       LIMIT 50`,
      [seasonKey]
    );
    return res.json({ seasonKey, standings: result.rows });
  } catch (error) {
    return next(error);
  }
});

// Tournament details, standings and match rooms.
router.get("/:id", optionalAuth, async (req, res, next) => {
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
         (COUNT(tp.user_id) + (SELECT COUNT(*) FROM tournament_bots tb WHERE tb.tournament_id = t.id))::INTEGER AS participant_count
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
    if (tournament.is_private) {
      const member = req.user ? await pool.query("SELECT 1 FROM tournament_players WHERE tournament_id = $1 AND user_id = $2", [tournamentId, req.user.id]) : { rowCount: 0 };
      if (!req.user || (String(tournament.owner_id) !== String(req.user.id) && member.rowCount === 0)) return res.status(403).json({ error: "این لیگ خصوصی است؛ برای مشاهده باید دعوت شده باشی." });
    }

    const [playersResult, matchesResult, botsResult, botMatchesResult] = await Promise.all([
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
           tm.group_number,
           tm.status,
           tm.result,
           tm.winner_id,
           tm.white_player_id,
           tm.black_player_id,
           tm.finished_at,
           r.room_code,
           EXISTS (SELECT 1 FROM games live_game WHERE live_game.room_id = tm.room_id AND live_game.status = 'playing') AS is_live,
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
      ),
      pool.query("SELECT id, display_name, difficulty, created_at FROM tournament_bots WHERE tournament_id = $1 ORDER BY id", [tournamentId]),
      pool.query("SELECT bm.id, bm.round_number, bm.user_id, bm.bot_id, bm.status, bm.result, u.username, u.display_name, b.display_name AS bot_name, b.difficulty FROM tournament_bot_matches bm JOIN users u ON u.id = bm.user_id JOIN tournament_bots b ON b.id = bm.bot_id WHERE bm.tournament_id = $1 ORDER BY bm.round_number, bm.id", [tournamentId])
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

    for (const match of botMatchesResult.rows) {
      const player = standings.get(String(match.user_id));
      if (!player || match.status !== "finished") continue;
      player.played++;
      if (match.result === "user_win") { player.wins++; player.points += 3; }
      else if (match.result === "bot_win") player.losses++;
      else if (match.result === "draw") { player.draws++; player.points++; }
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
      matches: matchesResult.rows,
      bots: botsResult.rows,
      botMatches: botMatchesResult.rows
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
      `SELECT id, status, max_players, is_private, invite_code, category, entry_amount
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

    if (tournament.category === "competition" && Number(tournament.entry_amount || 0) > 0) {
      await client.query("ROLLBACK");
      return res.status(403).json({ error: "برای این تورنمنت از مسیر ثبت‌نام آزمایشی استفاده کن." });
    }

    if (tournament.status !== "registration") {
      await client.query("ROLLBACK");
      return res.status(409).json({
        error: "ثبت‌نام این لیگ به پایان رسیده است."
      });
    }

    if (tournament.is_private && String(req.body?.inviteCode || "").toUpperCase() !== String(tournament.invite_code || "")) {
      await client.query("ROLLBACK");
      return res.status(403).json({ error: "برای ورود به لیگ خصوصی باید کد دعوت را وارد کنی." });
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
      "SELECT (SELECT COUNT(*) FROM tournament_players WHERE tournament_id = $1)::int + (SELECT COUNT(*) FROM tournament_bots WHERE tournament_id = $1)::int AS count",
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


router.post("/join-by-code", requireAuth, async (req,res,next) => {
  const code=String(req.body?.inviteCode||"").trim().toUpperCase();
  if(!/^[A-F0-9]{10}$/.test(code)) return res.status(400).json({error:"کد دعوت معتبر نیست."});
  const client=await pool.connect();
  try {
    await client.query("BEGIN");
    const found=await client.query("SELECT id,status,max_players FROM tournaments WHERE invite_code=$1 AND is_private=TRUE FOR UPDATE",[code]);
    const tournament=found.rows[0];
    if(!tournament){await client.query("ROLLBACK");return res.status(404).json({error:"لیگ خصوصی با این کد پیدا نشد."});}
    if(tournament.status!=="registration"){await client.query("ROLLBACK");return res.status(409).json({error:"ثبت‌نام این لیگ بسته شده است."});}
    const existing=await client.query("SELECT 1 FROM tournament_players WHERE tournament_id=$1 AND user_id=$2",[tournament.id,req.user.id]);
    if(existing.rowCount){await client.query("COMMIT");return res.json({message:"از قبل عضو این لیگ هستی.",tournamentId:tournament.id});}
    const count=await client.query("SELECT (SELECT COUNT(*) FROM tournament_players WHERE tournament_id=$1)::int+(SELECT COUNT(*) FROM tournament_bots WHERE tournament_id=$1)::int AS count",[tournament.id]);
    if(count.rows[0].count>=tournament.max_players){await client.query("ROLLBACK");return res.status(409).json({error:"ظرفیت لیگ تکمیل است."});}
    await client.query("INSERT INTO tournament_players(tournament_id,user_id) VALUES($1,$2)",[tournament.id,req.user.id]);
    await client.query("COMMIT");
    return res.status(201).json({message:"با کد دعوت عضو لیگ شدی.",tournamentId:tournament.id});
  } catch(error){await client.query("ROLLBACK").catch(()=>{});return next(error);}
  finally{client.release();}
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

    if (String(tournament.owner_id) !== String(req.user.id) && !req.user.is_admin) {
      await client.query("ROLLBACK");
      return res.status(403).json({ error: "فقط سازنده یا مدیر سایت می‌تواند آن را آغاز کند." });
    }

    if (tournament.status !== "registration") {
      await client.query("ROLLBACK");
      return res.status(409).json({ error: "این لیگ قبلاً آغاز شده یا پایان یافته است." });
    }

    if (tournament.scheduled_at && new Date(tournament.scheduled_at).getTime() > Date.now()) {
      await client.query("ROLLBACK");
      return res.status(409).json({ error: "زمان تعیین‌شده برای شروع جام هنوز نرسیده است." });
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
    const botResult = await client.query("SELECT id FROM tournament_bots WHERE tournament_id = $1 ORDER BY id", [tournamentId]);
    const botIds = botResult.rows.map((row) => String(row.id));

    if (playerIds.length < 1 || playerIds.length + botIds.length < 2) {
      await client.query("ROLLBACK");
      return res.status(400).json({ error: "برای آغاز لیگ دست‌کم یک بازیکن انسانی و دو شرکت‌کننده لازم است." });
    }

    if (tournament.format === "single_elimination" && botIds.length > 0) {
      await client.query("ROLLBACK");
      return res.status(400).json({ error: "در قالب حذفی فعلاً فقط بازیکنان انسانی وارد جدول حذفی می‌شوند؛ برای رقابت با بات، قالب دوره‌ای یا گروهی را انتخاب کن." });
    }

    let scheduledRounds = [];
    if (tournament.format === "round_robin") {
      scheduledRounds = createRoundRobinSchedule(playerIds).map((matches) => matches.map((match) => ({ ...match, groupNumber: null })));
    } else if (tournament.format === "groups") {
      const groups = [];
      for (let i = 0; i < playerIds.length; i += 4) groups.push(playerIds.slice(i, i + 4));
      const groupSchedules = groups.map((group) => createRoundRobinSchedule(group));
      const roundCount = Math.max(0, ...groupSchedules.map((schedule) => schedule.length));
      for (let round = 0; round < roundCount; round++) {
        const matches = [];
        groupSchedules.forEach((schedule, index) => (schedule[round] || []).forEach((match) => matches.push({ ...match, groupNumber: index + 1 })));
        scheduledRounds.push(matches);
      }
    } else if (tournament.format === "single_elimination") {
      if (playerIds.length < 2 || playerIds.length % 2 !== 0) {
        await client.query("ROLLBACK");
        return res.status(400).json({ error: "برای شروع مرحله حذفی باید تعداد بازیکنان انسانی زوج و حداقل ۲ نفر باشد." });
      }
      const firstRound = [];
      for (let i = 0; i < playerIds.length; i += 2) firstRound.push({ whitePlayerId: playerIds[i], blackPlayerId: playerIds[i + 1], groupNumber: null });
      scheduledRounds = [firstRound];
    }

    let matchCount = 0;

    for (let roundIndex = 0; roundIndex < scheduledRounds.length; roundIndex++) {
      for (const match of scheduledRounds[roundIndex]) {
        const room = await insertTournamentRoom(
          client,
          tournament,
          match.whitePlayerId,
          match.blackPlayerId
        );

        await client.query(
          `INSERT INTO tournament_matches (
             tournament_id, round_number, room_id,
             white_player_id, black_player_id, group_number
           )
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [
            tournamentId,
            roundIndex + 1,
            room.id,
            match.whitePlayerId,
            match.blackPlayerId,
            match.groupNumber
          ]
        );

        matchCount++;
      }
    }

    let botMatchCount = 0;
    for (const userId of playerIds) {
      for (const botId of botIds) {
        await client.query("INSERT INTO tournament_bot_matches (tournament_id, round_number, user_id, bot_id) VALUES ($1, 1, $2, $3) ON CONFLICT DO NOTHING", [tournamentId, userId, botId]);
        botMatchCount++;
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
      message: "لیگ آغاز شد. برنامه همه دورها ساخته شده است.",
      rounds: scheduledRounds.length,
      matches: matchCount + botMatchCount,
      humanMatches: matchCount,
      botMatches: botMatchCount
    });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    return next(error);
  } finally {
    client.release();
  }
});


async function ownerAccess(client, tournamentId, userId) {
  const result = await client.query("SELECT * FROM tournaments WHERE id = $1 FOR UPDATE", [tournamentId]);
  const tournament = result.rows[0];
  if (!tournament) return { status: 404, error: "لیگ پیدا نشد." };
  if (String(tournament.owner_id) !== String(userId)) return { status: 403, error: "فقط سازنده لیگ اجازه مدیریت دارد." };
  if (tournament.status !== "registration") return { status: 409, error: "پس از شروع لیگ، فهرست اعضا قابل تغییر نیست." };
  return { tournament };
}

router.post("/:id/bots", requireAuth, async (req, res, next) => {
  const tid = parseId(req.params.id), difficulty = Number(req.body?.difficulty || 1);
  if (!tid || !Number.isInteger(difficulty) || difficulty < 1 || difficulty > 4) return res.status(400).json({ error: "سطح بات باید بین ۱ تا ۴ باشد." });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const access = await ownerAccess(client, tid, req.user.id);
    if (access.error) { await client.query("ROLLBACK"); return res.status(access.status).json({ error: access.error }); }
    const count = await client.query("SELECT (SELECT COUNT(*) FROM tournament_players WHERE tournament_id=$1)::int + (SELECT COUNT(*) FROM tournament_bots WHERE tournament_id=$1)::int AS count", [tid]);
    if (count.rows[0].count >= access.tournament.max_players) { await client.query("ROLLBACK"); return res.status(409).json({ error: "ظرفیت لیگ تکمیل است." }); }
    const bot = await client.query("INSERT INTO tournament_bots (tournament_id, display_name, difficulty) VALUES ($1,$2,$3) RETURNING id, display_name, difficulty", [tid, String(req.body?.displayName || "بات").trim().slice(0,40) || "بات", difficulty]);
    await client.query("COMMIT");
    return res.status(201).json({ message: "بات به فهرست لیگ اضافه شد.", bot: bot.rows[0] });
  } catch (error) { await client.query("ROLLBACK").catch(() => {}); return next(error); }
  finally { client.release(); }
});

router.patch("/:id/bots/:botId", requireAuth, async (req, res, next) => {
  const tid = parseId(req.params.id), bid = parseId(req.params.botId), difficulty = Number(req.body?.difficulty);
  if (!tid || !bid || !Number.isInteger(difficulty) || difficulty < 1 || difficulty > 4) return res.status(400).json({ error: "شناسه یا سطح بات معتبر نیست." });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const access = await ownerAccess(client, tid, req.user.id);
    if (access.error) { await client.query("ROLLBACK"); return res.status(access.status).json({ error: access.error }); }
    const result = await client.query("UPDATE tournament_bots SET difficulty=$1 WHERE id=$2 AND tournament_id=$3 RETURNING id,display_name,difficulty", [difficulty,bid,tid]);
    if (!result.rowCount) { await client.query("ROLLBACK"); return res.status(404).json({ error: "بات پیدا نشد." }); }
    await client.query("COMMIT");
    return res.json({ message: "درجه سختی بات تغییر کرد.", bot: result.rows[0] });
  } catch (error) { await client.query("ROLLBACK").catch(() => {}); return next(error); }
  finally { client.release(); }
});

router.delete("/:id/bots/:botId", requireAuth, async (req, res, next) => {
  const tid = parseId(req.params.id), bid = parseId(req.params.botId);
  if (!tid || !bid) return res.status(400).json({ error: "شناسه نامعتبر است." });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const access = await ownerAccess(client, tid, req.user.id);
    if (access.error) { await client.query("ROLLBACK"); return res.status(access.status).json({ error: access.error }); }
    await client.query("DELETE FROM tournament_bots WHERE id=$1 AND tournament_id=$2", [bid,tid]);
    await client.query("COMMIT");
    return res.json({ message: "بات حذف شد." });
  } catch (error) { await client.query("ROLLBACK").catch(() => {}); return next(error); }
  finally { client.release(); }
});

router.post("/:id/players", requireAuth, async (req, res, next) => {
  const tid = parseId(req.params.id), username = String(req.body?.username || "").trim();
  if (!tid || !/^[a-zA-Z0-9_]{3,30}$/.test(username)) return res.status(400).json({ error: "نام کاربری معتبر نیست." });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const access = await ownerAccess(client,tid,req.user.id);
    if (access.error) { await client.query("ROLLBACK"); return res.status(access.status).json({ error: access.error }); }
    const user = await client.query("SELECT id FROM users WHERE LOWER(username)=LOWER($1) AND is_banned=FALSE", [username]);
    if (!user.rows[0]) { await client.query("ROLLBACK"); return res.status(404).json({ error: "بازیکن پیدا نشد." }); }
    const count = await client.query("SELECT (SELECT COUNT(*) FROM tournament_players WHERE tournament_id=$1)::int + (SELECT COUNT(*) FROM tournament_bots WHERE tournament_id=$1)::int AS count", [tid]);
    if (count.rows[0].count >= access.tournament.max_players) { await client.query("ROLLBACK"); return res.status(409).json({ error: "ظرفیت لیگ تکمیل است." }); }
    await client.query("INSERT INTO tournament_players(tournament_id,user_id) VALUES($1,$2) ON CONFLICT DO NOTHING", [tid,user.rows[0].id]);
    await client.query("COMMIT");
    return res.status(201).json({ message: "بازیکن اضافه شد." });
  } catch (error) { await client.query("ROLLBACK").catch(() => {}); return next(error); }
  finally { client.release(); }
});

router.delete("/:id/players/:userId", requireAuth, async (req, res, next) => {
  const tid = parseId(req.params.id), uid = parseId(req.params.userId);
  if (!tid || !uid) return res.status(400).json({ error: "شناسه نامعتبر است." });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const access = await ownerAccess(client,tid,req.user.id);
    if (access.error) { await client.query("ROLLBACK"); return res.status(access.status).json({ error: access.error }); }
    if (String(uid) === String(req.user.id)) { await client.query("ROLLBACK"); return res.status(400).json({ error: "سازنده لیگ را نمی‌توان حذف کرد." }); }
    await client.query("DELETE FROM tournament_players WHERE tournament_id=$1 AND user_id=$2", [tid,uid]);
    await client.query("COMMIT");
    return res.json({ message: "بازیکن حذف شد." });
  } catch (error) { await client.query("ROLLBACK").catch(() => {}); return next(error); }
  finally { client.release(); }
});



router.post("/:id/invite", requireAuth, async (req, res, next) => {
  const tid = parseId(req.params.id);
  const username = String(req.body?.username || "").trim();
  if (!tid || !/^[a-zA-Z0-9_]{3,30}$/.test(username)) return res.status(400).json({error:"نام کاربری معتبر نیست."});
  try {
    const t = await pool.query("SELECT id,name,owner_id FROM tournaments WHERE id=$1", [tid]);
    if (!t.rows[0]) return res.status(404).json({error:"لیگ پیدا نشد."});
    if (String(t.rows[0].owner_id) !== String(req.user.id)) return res.status(403).json({error:"فقط سازنده لیگ می‌تواند دعوت کند."});
    const u = await pool.query("SELECT id FROM users WHERE LOWER(username)=LOWER($1) AND is_banned=FALSE", [username]);
    if (!u.rows[0]) return res.status(404).json({error:"بازیکن پیدا نشد."});
    await pool.query("INSERT INTO tournament_invites(tournament_id,invited_user_id,invited_by) VALUES($1,$2,$3) ON CONFLICT(tournament_id,invited_user_id) DO UPDATE SET status='pending',updated_at=NOW()", [tid,u.rows[0].id,req.user.id]);
    await pool.query("INSERT INTO notifications(user_id,type,title,body,data) VALUES($1,'tournament_invite','دعوت به لیگ',$2,$3::jsonb)", [u.rows[0].id,"برای شرکت در لیگ «"+t.rows[0].name+"» دعوت شده‌ای.",JSON.stringify({tournamentId:Number(tid)})]);
    return res.status(201).json({message:"دعوت‌نامه ارسال شد."});
  } catch(error) { return next(error); }
});

router.get("/invites/inbox", requireAuth, async (req,res,next) => {
  try {
    const r = await pool.query("SELECT i.id,i.tournament_id,i.created_at,t.name,t.invite_code FROM tournament_invites i JOIN tournaments t ON t.id=i.tournament_id WHERE i.invited_user_id=$1 AND i.status='pending' ORDER BY i.created_at DESC", [req.user.id]);
    return res.json({invites:r.rows});
  } catch(error) { return next(error); }
});

router.post("/invites/:inviteId/respond", requireAuth, async (req,res,next) => {
  const iid=parseId(req.params.inviteId), action=req.body?.action;
  if(!iid || !["accept","reject"].includes(action)) return res.status(400).json({error:"درخواست نامعتبر است."});
  const client=await pool.connect();
  try {
    await client.query("BEGIN");
    const found=await client.query("SELECT * FROM tournament_invites WHERE id=$1 AND invited_user_id=$2 AND status='pending' FOR UPDATE",[iid,req.user.id]);
    if(!found.rows[0]) { await client.query("ROLLBACK"); return res.status(404).json({error:"دعوت پیدا نشد."}); }
    const invite=found.rows[0];
    if(action==="accept") {
      const t=await client.query("SELECT status,max_players FROM tournaments WHERE id=$1 FOR UPDATE",[invite.tournament_id]);
      if(!t.rows[0] || t.rows[0].status!=="registration") { await client.query("ROLLBACK"); return res.status(409).json({error:"ثبت‌نام لیگ بسته است."}); }
      const n=await client.query("SELECT (SELECT COUNT(*) FROM tournament_players WHERE tournament_id=$1)::int+(SELECT COUNT(*) FROM tournament_bots WHERE tournament_id=$1)::int AS count",[invite.tournament_id]);
      if(n.rows[0].count>=t.rows[0].max_players) { await client.query("ROLLBACK"); return res.status(409).json({error:"ظرفیت لیگ تکمیل است."}); }
      await client.query("INSERT INTO tournament_players(tournament_id,user_id) VALUES($1,$2) ON CONFLICT DO NOTHING",[invite.tournament_id,req.user.id]);
    }
    await client.query("UPDATE tournament_invites SET status=$1,updated_at=NOW() WHERE id=$2",[action==="accept"?"accepted":"rejected",iid]);
    await client.query("COMMIT");
    return res.json({message:action==="accept"?"دعوت پذیرفته شد.":"دعوت رد شد."});
  } catch(error) { await client.query("ROLLBACK").catch(()=>{}); return next(error); }
  finally { client.release(); }
});


router.post("/:id/bot-matches/:matchId/result", requireAuth, async (req,res,next) => {
  const tid=parseId(req.params.id), mid=parseId(req.params.matchId), result=req.body?.result;
  if(!tid || !mid || !["user_win","bot_win","draw"].includes(result)) return res.status(400).json({error:"نتیجه مسابقه معتبر نیست."});
  const client=await pool.connect();
  try {
    await client.query("BEGIN");
    const match=await client.query("SELECT * FROM tournament_bot_matches WHERE id=$1 AND tournament_id=$2 FOR UPDATE",[mid,tid]);
    if(!match.rows[0] || String(match.rows[0].user_id)!==String(req.user.id)) { await client.query("ROLLBACK"); return res.status(404).json({error:"مسابقه بات برای حساب تو پیدا نشد."}); }
    if(match.rows[0].status==="finished") { await client.query("COMMIT"); return res.json({message:"نتیجه این مسابقه قبلاً ثبت شده است."}); }
    await client.query("UPDATE tournament_bot_matches SET status='finished',result=$1,finished_at=NOW() WHERE id=$2",[result,mid]);
    const remaining=await client.query(
      "SELECT (SELECT COUNT(*) FROM tournament_matches WHERE tournament_id=$1 AND status<>'finished')::int + (SELECT COUNT(*) FROM tournament_bot_matches WHERE tournament_id=$1 AND status<>'finished')::int AS count",
      [tid]
    );
    if(remaining.rows[0].count===0) await client.query("UPDATE tournaments SET status='completed',completed_at=NOW() WHERE id=$1 AND status='in_progress'",[tid]);
    await client.query("COMMIT");
    return res.json({message:"نتیجه مسابقه بات ثبت شد."});
  } catch(error) { await client.query("ROLLBACK").catch(()=>{}); return next(error); }
  finally { client.release(); }
});

module.exports = router;
