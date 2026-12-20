"use strict";

const express = require("express");
const { pool } = require("../config/database");
const { requireAuth } = require("../middleware/auth");

const router = express.Router();
const USERNAME_PATTERN = /^[a-zA-Z0-9_]{3,30}$/;

router.use(requireAuth);

function parseId(value) {
  const id = String(value || "");
  return /^\d{1,18}$/.test(id) ? id : null;
}

async function notifyUser(queryable, userId, type, title, body = "", link = "#notifications") {
  await queryable.query(
    `INSERT INTO notifications (user_id, type, title, body, link)
     VALUES ($1, $2, $3, $4, $5)`,
    [userId, type, title, body, link]
  );
}

router.get("/notifications", async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT id, type, title, body, link, read_at, created_at
       FROM notifications
       WHERE user_id = $1
       ORDER BY created_at DESC, id DESC
       LIMIT 50`,
      [req.user.id]
    );
    const unread = await pool.query(
      "SELECT COUNT(*)::INTEGER AS count FROM notifications WHERE user_id = $1 AND read_at IS NULL",
      [req.user.id]
    );
    res.set("Cache-Control", "no-store");
    return res.json({
      notifications: result.rows,
      unreadCount: unread.rows[0].count
    });
  } catch (error) {
    return next(error);
  }
});

router.patch("/notifications/:id/read", async (req, res, next) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: "شناسه اعلان معتبر نیست." });
  try {
    await pool.query(
      "UPDATE notifications SET read_at = COALESCE(read_at, NOW()) WHERE id = $1 AND user_id = $2",
      [id, req.user.id]
    );
    return res.json({ success: true });
  } catch (error) {
    return next(error);
  }
});

router.post("/notifications/read-all", async (req, res, next) => {
  try {
    const result = await pool.query(
      "UPDATE notifications SET read_at = NOW() WHERE user_id = $1 AND read_at IS NULL",
      [req.user.id]
    );
    return res.json({ success: true, updated: result.rowCount });
  } catch (error) {
    return next(error);
  }
});

router.get("/friends", async (req, res, next) => {
  try {
    const [friends, incoming, outgoing] = await Promise.all([
      pool.query(
        `SELECT u.id, u.username, u.display_name, u.rating
         FROM friendships f
         JOIN users u ON u.id = CASE
           WHEN f.requester_id = $1 THEN f.addressee_id
           ELSE f.requester_id
         END
         WHERE f.status = 'accepted'
           AND (f.requester_id = $1 OR f.addressee_id = $1)
         ORDER BY u.display_name, u.username
         LIMIT 100`,
        [req.user.id]
      ),
      pool.query(
        `SELECT f.id, f.created_at, u.id AS user_id,
                u.username, u.display_name, u.rating
         FROM friendships f
         JOIN users u ON u.id = f.requester_id
         WHERE f.addressee_id = $1 AND f.status = 'pending'
         ORDER BY f.created_at DESC
         LIMIT 50`,
        [req.user.id]
      ),
      pool.query(
        `SELECT f.id, f.created_at, u.id AS user_id,
                u.username, u.display_name, u.rating
         FROM friendships f
         JOIN users u ON u.id = f.addressee_id
         WHERE f.requester_id = $1 AND f.status = 'pending'
         ORDER BY f.created_at DESC
         LIMIT 50`,
        [req.user.id]
      )
    ]);
    return res.json({
      friends: friends.rows,
      incomingRequests: incoming.rows,
      outgoingRequests: outgoing.rows
    });
  } catch (error) {
    return next(error);
  }
});

router.post("/friends/request", async (req, res, next) => {
  const username = String(req.body?.username || "").trim();
  if (!USERNAME_PATTERN.test(username)) {
    return res.status(400).json({ error: "نام کاربری معتبر نیست." });
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const targetResult = await client.query(
      "SELECT id, username, is_banned FROM users WHERE LOWER(username) = LOWER($1) LIMIT 1",
      [username]
    );
    const target = targetResult.rows[0];
    if (!target || target.is_banned) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "این بازیکن پیدا نشد." });
    }
    if (String(target.id) === String(req.user.id)) {
      await client.query("ROLLBACK");
      return res.status(400).json({ error: "نمی‌توانی خودت را به فهرست دوستان اضافه کنی." });
    }

    // Lock the unordered pair so reciprocal concurrent requests cannot
    // create two rows in opposite directions.
    await client.query(
      `SELECT pg_advisory_xact_lock(
         hashtextextended(
           LEAST($1::text, $2::text) || ':' || GREATEST($1::text, $2::text),
           0
         )
       )`,
      [req.user.id, target.id]
    );

    const existing = await client.query(
      `SELECT id, requester_id, addressee_id, status
       FROM friendships
       WHERE (requester_id = $1 AND addressee_id = $2)
          OR (requester_id = $2 AND addressee_id = $1)
       FOR UPDATE`,
      [req.user.id, target.id]
    );
    const relation = existing.rows[0];

    if (relation?.status === "accepted") {
      await client.query("ROLLBACK");
      return res.status(409).json({ error: "این بازیکن از قبل در فهرست دوستانت است." });
    }
    if (relation?.status === "blocked") {
      await client.query("ROLLBACK");
      return res.status(403).json({ error: "برای این ارتباط محدودیت ثبت شده است." });
    }

    if (relation && String(relation.requester_id) === String(target.id)) {
      await client.query(
        "UPDATE friendships SET status = 'accepted' WHERE id = $1",
        [relation.id]
      );
      await notifyUser(client, target.id, "friend_accepted", "درخواست دوستی پذیرفته شد", req.user.display_name || req.user.username, "#community");
      await client.query("COMMIT");
      return res.json({ message: "درخواست دوستی متقابل پذیرفته شد." });
    }

    if (relation) {
      await client.query("ROLLBACK");
      return res.status(409).json({ error: "درخواست دوستی قبلاً ارسال شده است." });
    }

    await client.query(
      "INSERT INTO friendships (requester_id, addressee_id, status) VALUES ($1, $2, 'pending')",
      [req.user.id, target.id]
    );
    await notifyUser(client, target.id, "friend_request", "درخواست دوستی جدید", req.user.display_name || req.user.username, "#community");
    await client.query("COMMIT");
    return res.status(201).json({ message: "درخواست دوستی ارسال شد." });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    if (error.code === "23505") {
      return res.status(409).json({ error: "درخواست دوستی تکراری است." });
    }
    return next(error);
  } finally {
    client.release();
  }
});

router.patch("/friends/:id/respond", async (req, res, next) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: "شناسه درخواست معتبر نیست." });
  const accept = req.body?.accept === true;
  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    const pending = await client.query(
      `SELECT requester_id
       FROM friendships
       WHERE id = $1 AND addressee_id = $2 AND status = 'pending'
       FOR UPDATE`,
      [id, req.user.id]
    );
    const request = pending.rows[0];
    if (!request) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "درخواست فعال پیدا نشد." });
    }

    if (accept) {
      await client.query(
        "UPDATE friendships SET status = 'accepted' WHERE id = $1",
        [id]
      );
      await notifyUser(client, request.requester_id, "friend_accepted", "درخواست دوستی پذیرفته شد", req.user.display_name || req.user.username, "#community");
    } else {
      await client.query("DELETE FROM friendships WHERE id = $1", [id]);
      await notifyUser(client, request.requester_id, "friend_declined", "درخواست دوستی پذیرفته نشد", "", "#community");
    }
    await client.query("COMMIT");

    if (accept) {
      return res.json({ message: "درخواست دوستی پذیرفته شد." });
    }
    return res.json({ message: "درخواست رد شد." });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    return next(error);
  } finally {
    client.release();
  }
});

router.post("/reports", async (req, res, next) => {
  const username = String(req.body?.username || "").trim();
  const reason = String(req.body?.reason || "").trim();
  const details = String(req.body?.details || "").trim();
  if (!USERNAME_PATTERN.test(username)) {
    return res.status(400).json({ error: "نام کاربری بازیکن معتبر نیست." });
  }
  if (reason.length < 3 || reason.length > 100 || details.length > 1000) {
    return res.status(400).json({ error: "موضوع گزارش باید ۳ تا ۱۰۰ و توضیحات حداکثر ۱۰۰۰ کاراکتر باشد." });
  }
  try {
    const target = await pool.query(
      "SELECT id FROM users WHERE LOWER(username) = LOWER($1) AND is_banned = FALSE LIMIT 1",
      [username]
    );
    if (!target.rows[0]) return res.status(404).json({ error: "بازیکن موردنظر پیدا نشد." });
    if (String(target.rows[0].id) === String(req.user.id)) {
      return res.status(400).json({ error: "نمی‌توانی خودت را گزارش کنی." });
    }

    const created = await pool.query(
      `INSERT INTO user_reports (reporter_id, reported_user_id, reason, details)
       VALUES ($1, $2, $3, $4)
       RETURNING id`,
      [req.user.id, target.rows[0].id, reason, details || null]
    );
    await pool.query(
      `INSERT INTO notifications (user_id, type, title, body, link)
       SELECT id, 'moderation_report', 'گزارش جدید برای بررسی', $1, '#admin'
       FROM users WHERE is_admin = TRUE AND is_banned = FALSE`,
      [`گزارش شماره ${created.rows[0].id}`]
    );
    return res.status(201).json({ message: "گزارش برای بررسی مدیران ثبت شد." });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
