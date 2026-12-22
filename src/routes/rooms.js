
"use strict";

const express = require("express");
const crypto = require("crypto");
const { pool } = require("../config/database");
const { requireAuth } = require("../middleware/auth");

const router = express.Router();

router.use(requireAuth);

const ALLOWED_TIME_CONTROLS = [
  "1+0", "2+1", "3+0", "3+2", "5+0",
  "5+3", "10+0", "10+5", "15+10", "30+0"
];

function createRoomCode() {
  return crypto.randomBytes(4).toString("hex").toUpperCase();
}

function getRoomLink(code, req) {
  const configuredBase = String(process.env.APP_URL || "").trim();
  const requestBase = `${req.protocol}://${req.get("host")}`;
  const baseUrl = (configuredBase || requestBase).replace(/\/+$/, "");
  return `${baseUrl}/?room=${encodeURIComponent(code)}`;
}

function sameId(first, second) {
  return first != null &&
    second != null &&
    String(first) === String(second);
}

// CREATE ROOM
router.post("/", async (req, res, next) => {
  try {
    const visibility =
      req.body.visibility === "public" ? "public" : "private";

    const timeControl = String(req.body.timeControl || "10+0");

    if (!ALLOWED_TIME_CONTROLS.includes(timeControl)) {
      return res.status(400).json({
        error: "زمان انتخاب‌شده معتبر نیست."
      });
    }

    let room;

    for (let attempt = 0; attempt < 3; attempt++) {
      const code = createRoomCode();

      try {
        const result = await pool.query(
          `INSERT INTO rooms (
            room_code,
            owner_id,
            white_player_id,
            status,
            visibility,
            time_control
          )
          VALUES ($1, $2, $2, 'waiting', $3, $4)
          RETURNING id, room_code, owner_id, white_player_id,
                    black_player_id, status, visibility,
                    time_control, created_at`,
          [code, req.user.id, visibility, timeControl]
        );

        room = result.rows[0];
        break;
      } catch (error) {
        if (error.code !== "23505") throw error;
      }
    }

    if (!room) {
      return res.status(503).json({
        error: "ساخت کد اتاق ناموفق بود. دوباره تلاش کنید."
      });
    }

    return res.status(201).json({
      message: "اتاق با موفقیت ساخته شد.",
      room,
      inviteLink: getRoomLink(room.room_code, req)
    });
  } catch (error) {
    next(error);
  }
});

// LIST PUBLIC WAITING ROOMS
router.get("/public", async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT
        r.room_code,
        r.time_control,
        r.created_at,
        u.username AS owner_username,
        u.display_name AS owner_display_name,
        u.rating AS owner_rating
       FROM rooms r
       JOIN users u ON u.id = r.owner_id
       WHERE r.visibility = 'public'
         AND r.status = 'waiting'
         AND r.black_player_id IS NULL
         AND r.owner_id <> $1
       ORDER BY r.created_at DESC
       LIMIT 50`,
      [req.user.id]
    );

    return res.json({ rooms: result.rows });
  } catch (error) {
    next(error);
  }
});

// PUBLIC LIVE GAMES AVAILABLE FOR SPECTATING
router.get("/live", async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT r.room_code, r.time_control, g.started_at,
              white.username AS white_username,
              white.display_name AS white_display_name,
              black.username AS black_username,
              black.display_name AS black_display_name,
              white.rating AS white_rating,
              black.rating AS black_rating
       FROM rooms r
       JOIN games g ON g.room_id = r.id AND g.status = 'playing'
       JOIN users white ON white.id = r.white_player_id
       JOIN users black ON black.id = r.black_player_id
       WHERE r.status = 'playing'
         AND r.visibility = 'public'
         AND r.white_player_id <> $1
         AND r.black_player_id <> $1
       ORDER BY g.started_at DESC
       LIMIT 40`,
      [req.user.id]
    );
    return res.json({ games: result.rows });
  } catch (error) {
    return next(error);
  }
});

// GET MY ACTIVE ROOMS
router.get("/mine", async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT
        id, room_code, owner_id, white_player_id,
        black_player_id, status, visibility,
        time_control, created_at
       FROM rooms
       WHERE owner_id = $1
          OR white_player_id = $1
          OR black_player_id = $1
       ORDER BY updated_at DESC
       LIMIT 50`,
      [req.user.id]
    );

    return res.json({ rooms: result.rows });
  } catch (error) {
    next(error);
  }
});

// INVITE AN ACCEPTED FRIEND TO A PRIVATE ROOM
router.post("/invite/:username", async (req, res, next) => {
  const username = String(req.params.username || "").trim();
  if (!/^[a-zA-Z0-9_]{3,30}$/.test(username)) {
    return res.status(400).json({ error: "نام کاربری معتبر نیست." });
  }
  const timeControl = String(req.body?.timeControl || "10+0");
  if (!ALLOWED_TIME_CONTROLS.includes(timeControl)) {
    return res.status(400).json({ error: "زمان بازی معتبر نیست." });
  }
  try {
    const friend = await pool.query(
      `SELECT u.id, u.username
       FROM users u
       JOIN friend_requests fr
         ON fr.status = 'accepted'
        AND ((fr.requester_id = $1 AND fr.addressee_id = u.id)
          OR (fr.addressee_id = $1 AND fr.requester_id = u.id))
       WHERE LOWER(u.username) = LOWER($2) AND u.is_banned = FALSE
       LIMIT 1`,
      [req.user.id, username]
    );
    if (!friend.rows[0]) {
      return res.status(403).json({ error: "فقط می‌توانی دوست تأییدشده‌ات را دعوت کنی." });
    }

    let room;
    for (let attempt = 0; attempt < 3; attempt++) {
      const code = createRoomCode();
      try {
        const created = await pool.query(
          `INSERT INTO rooms (room_code, owner_id, white_player_id, status, visibility, time_control)
           VALUES ($1, $2, $2, 'waiting', 'private', $3)
           RETURNING id, room_code`,
          [code, req.user.id, timeControl]
        );
        room = created.rows[0];
        break;
      } catch (error) {
        if (error.code !== "23505") throw error;
      }
    }
    if (!room) return res.status(503).json({ error: "ساخت اتاق ناموفق بود." });

    const inviteLink = getRoomLink(room.room_code, req);
    await pool.query(
      `INSERT INTO notifications (user_id, type, title, body, data)
       VALUES ($1, 'game_invite', 'دعوت به بازی شطرنج', $2, $3::jsonb)`,
      [friend.rows[0].id,
        (req.user.display_name || req.user.username) + " تو را به یک بازی شطرنج دعوت کرده است.",
        JSON.stringify({ roomCode: room.room_code, inviteLink, fromUsername: req.user.username })]
    );
    return res.status(201).json({ roomCode: room.room_code, inviteLink, message: "دعوت بازی برای دوستت فرستاده شد." });
  } catch (error) {
    return next(error);
  }
});

// JOIN ROOM
router.post("/:code/join", async (req, res, next) => {
  const code = String(req.params.code || "").trim().toUpperCase();

  if (!/^[A-F0-9]{6,8}$/.test(code)) {
    return res.status(400).json({
      error: "کد اتاق معتبر نیست."
    });
  }

  let client;

  try {
    client = await pool.connect();

    await client.query("BEGIN");

    const roomResult = await client.query(
      `SELECT *
       FROM rooms
       WHERE room_code = $1
       FOR UPDATE`,
      [code]
    );

    const room = roomResult.rows[0];

    if (
      !room ||
      room.status === "closed" ||
      room.status === "finished"
    ) {
      await client.query("ROLLBACK");

      return res.status(404).json({
        error: "اتاق پیدا نشد یا بسته شده است."
      });
    }

    let color = null;

    if (sameId(room.white_player_id, req.user.id)) {
      color = "white";
    } else if (sameId(room.black_player_id, req.user.id)) {
      color = "black";
    } else if (!room.white_player_id) {
      color = "white";

      await client.query(
        `UPDATE rooms
         SET white_player_id = $1
         WHERE id = $2`,
        [req.user.id, room.id]
      );
    } else if (!room.black_player_id) {
      color = "black";

      await client.query(
        `UPDATE rooms
         SET black_player_id = $1
         WHERE id = $2`,
        [req.user.id, room.id]
      );
    } else {
      await client.query("ROLLBACK");

      return res.status(409).json({
        error: "ظرفیت بازیکنان این اتاق تکمیل شده است."
      });
    }

    const updatedResult = await client.query(
      `UPDATE rooms
       SET status = CASE
         WHEN white_player_id IS NOT NULL
          AND black_player_id IS NOT NULL
          THEN 'playing'
         ELSE 'waiting'
       END
       WHERE id = $1
       RETURNING id, room_code, owner_id, white_player_id,
                 black_player_id, status, visibility,
                 time_control, created_at`,
      [room.id]
    );

    await client.query("COMMIT");

    return res.json({
      message: "با موفقیت وارد اتاق شدید.",
      room: updatedResult.rows[0],
      color,
      inviteLink: getRoomLink(code, req)
    });
  } catch (error) {
    if (client) {
      await client.query("ROLLBACK").catch(() => {});
    }

    next(error);
  } finally {
    if (client) {
      client.release();
    }
  }
});

// GET ROOM DETAILS
router.get("/:code", async (req, res, next) => {
  try {
    const code = String(req.params.code || "").trim().toUpperCase();

    if (!/^[A-F0-9]{6,8}$/.test(code)) {
      return res.status(400).json({
        error: "کد اتاق معتبر نیست."
      });
    }

    const result = await pool.query(
      `SELECT
        r.id,
        r.room_code,
        r.owner_id,
        r.white_player_id,
        r.black_player_id,
        r.status,
        r.visibility,
        r.time_control,
        r.created_at,
        w.username AS white_username,
        w.display_name AS white_display_name,
        b.username AS black_username,
        b.display_name AS black_display_name
       FROM rooms r
       LEFT JOIN users w ON w.id = r.white_player_id
       LEFT JOIN users b ON b.id = r.black_player_id
       WHERE r.room_code = $1
       LIMIT 1`,
      [code]
    );

    const room = result.rows[0];

    if (!room || room.status === "closed") {
      return res.status(404).json({
        error: "اتاق پیدا نشد."
      });
    }

    if (
      room.visibility === "private" &&
      !sameId(room.white_player_id, req.user.id) &&
      !sameId(room.black_player_id, req.user.id)
    ) {
      return res.status(403).json({
        error: "برای مشاهده این اتاق باید ابتدا از طریق دعوت وارد آن شوید."
      });
    }

    return res.json({ room });
  } catch (error) {
    next(error);
  }
});

// LEAVE WAITING ROOM
router.post("/:code/leave", async (req, res, next) => {
  const code = String(req.params.code || "").trim().toUpperCase();

  if (!/^[A-F0-9]{6,8}$/.test(code)) {
    return res.status(400).json({
      error: "کد اتاق معتبر نیست."
    });
  }

  let client;

  try {
    client = await pool.connect();

    await client.query("BEGIN");

    const result = await client.query(
      `SELECT *
       FROM rooms
       WHERE room_code = $1
       FOR UPDATE`,
      [code]
    );

    const room = result.rows[0];

    if (!room) {
      await client.query("ROLLBACK");

      return res.status(404).json({
        error: "اتاق پیدا نشد."
      });
    }

    if (room.status === "playing") {
      await client.query("ROLLBACK");

      return res.status(409).json({
        error: "برای خروج از مسابقه در حال اجرا، از گزینه خروج داخل صفحه بازی استفاده کنید."
      });
    }

    if (
      room.status === "closed" ||
      room.status === "finished"
    ) {
      await client.query("ROLLBACK");

      return res.status(400).json({
        error: "این اتاق دیگر فعال نیست."
      });
    }

    const isWhite = sameId(room.white_player_id, req.user.id);
    const isBlack = sameId(room.black_player_id, req.user.id);

    if (!isWhite && !isBlack) {
      await client.query("ROLLBACK");

      return res.status(403).json({
        error: "شما عضو این اتاق نیستید."
      });
    }

    if (isWhite && sameId(room.owner_id, req.user.id)) {
      await client.query(
        `UPDATE rooms
         SET status = 'closed',
             white_player_id = NULL,
             black_player_id = NULL
         WHERE id = $1`,
        [room.id]
      );
    } else {
      await client.query(
        `UPDATE rooms
         SET white_player_id = CASE
               WHEN white_player_id = $1 THEN NULL
               ELSE white_player_id
             END,
             black_player_id = CASE
               WHEN black_player_id = $1 THEN NULL
               ELSE black_player_id
             END
         WHERE id = $2`,
        [req.user.id, room.id]
      );
    }

    await client.query("COMMIT");

    return res.json({
      message: "از اتاق خارج شدید."
    });
  } catch (error) {
    if (client) {
      await client.query("ROLLBACK").catch(() => {});
    }

    next(error);
  } finally {
    if (client) {
      client.release();
    }
  }
});

module.exports = router;
