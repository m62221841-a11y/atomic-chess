"use strict";

const express = require("express");
const crypto = require("crypto");
const { pool } = require("../config/database");
const { requireAuth, optionalAuth } = require("../middleware/auth");
const { purgeExpiredGameInvites } = require("../services/friend-request-retention");

const router = express.Router();
const USERNAME_RE = /^[a-zA-Z0-9_]{3,30}$/;

function parseId(value) {
  const id = String(value || "");
  return /^\d{1,18}$/.test(id) ? id : null;
}

function parseUpdatedAfter(value) {
  if (value === undefined || value === null || value === "") return null;
  const timestamp = Number(value);
  return Number.isSafeInteger(timestamp) && timestamp > 0
    ? new Date(timestamp)
    : null;
}

const CHAT_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const chatImageBody = express.raw({
  type: [...CHAT_IMAGE_TYPES],
  limit: "2mb"
});

function hasValidImageSignature(buffer, mimeType) {
  if (!Buffer.isBuffer(buffer)) return false;
  if (mimeType === "image/jpeg") {
    return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimeType === "image/png") {
    return buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  }
  if (mimeType === "image/webp") {
    return buffer.length >= 12 && buffer.toString("ascii", 0, 4) === "RIFF" &&
      buffer.toString("ascii", 8, 12) === "WEBP";
  }
  return false;
}

async function saveChatImage(req, res, next, conversationType) {
  const imageId = conversationType === "direct"
    ? parseId(req.params.id)
    : parseId(req.params.id);
  const mimeType = String(req.get("content-type") || "").split(";")[0].trim().toLowerCase();
  const buffer = req.body;
  if (!imageId || !CHAT_IMAGE_TYPES.has(mimeType) ||
      !hasValidImageSignature(buffer, mimeType) || buffer.length > 2 * 1024 * 1024) {
    return res.status(400).json({ error: "تصویر معتبر نیست؛ فقط JPG، PNG یا WebP تا ۲ مگابایت مجاز است." });
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    let insertImage;
    let insertMessage;
    if (conversationType === "direct") {
      const friendId = imageId;
      if (String(friendId) === String(req.user.id) ||
          !(await canUseFriendChat(req.user.id, friendId))) {
        await client.query("ROLLBACK");
        return res.status(403).json({ error: "ارسال تصویر فقط بین دوستان تأییدشده و بدون مسدودسازی فعال است." });
      }
      insertImage = await client.query(
        `INSERT INTO chat_images (conversation_type, sender_id, recipient_id, mime_type, image_data)
         VALUES ('direct', $1, $2, $3, $4) RETURNING id`,
        [req.user.id, friendId, mimeType, buffer]
      );
      insertMessage = await client.query(
        `INSERT INTO direct_messages (sender_id, recipient_id, content, attachment_id)
         VALUES ($1, $2, 'تصویر پیوست شد', $3)
         RETURNING id, sender_id, recipient_id, content, attachment_id, created_at`,
        [req.user.id, friendId, insertImage.rows[0].id]
      );
    } else {
      const clubId = imageId;
      const member = await client.query(
        "SELECT 1 FROM club_members WHERE club_id = $1 AND user_id = $2",
        [clubId, req.user.id]
      );
      if (!member.rows[0]) {
        await client.query("ROLLBACK");
        return res.status(403).json({ error: "فقط اعضای کلن می‌توانند تصویر بفرستند." });
      }
      insertImage = await client.query(
        `INSERT INTO chat_images (conversation_type, sender_id, club_id, mime_type, image_data)
         VALUES ('club', $1, $2, $3, $4) RETURNING id`,
        [req.user.id, clubId, mimeType, buffer]
      );
      insertMessage = await client.query(
        `INSERT INTO club_messages (club_id, user_id, content, attachment_id)
         VALUES ($1, $2, 'تصویر پیوست شد', $3)
         RETURNING id, content, attachment_id, created_at`,
        [clubId, req.user.id, insertImage.rows[0].id]
      );
    }
    await client.query("COMMIT");
    const row = insertMessage.rows[0];
    return res.status(201).json({
      message: conversationType === "direct"
        ? { ...row, username: req.user.username, display_name: req.user.display_name }
        : { ...row, user_id: req.user.id, username: req.user.username, display_name: req.user.display_name }
    });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    return next(error);
  } finally {
    client.release();
  }
}


async function notify(client, userId, type, title, body, data = {}) {
  await client.query(
    `INSERT INTO notifications (user_id, type, title, body, data)
     VALUES ($1, $2, $3, $4, $5::jsonb)`,
    [userId, type, title, body, JSON.stringify(data)]
  );
}

// Search accounts by exact/prefix username. Never exposes email or private data.
router.get("/players/search", requireAuth, async (req, res, next) => {
  try {
    const query = String(req.query.q || "").trim();
    if (query.length < 2 || query.length > 30) {
      return res.status(400).json({ error: "نام کاربری باید بین ۲ تا ۳۰ نویسه باشد." });
    }
    const result = await pool.query(
      `SELECT id, username, display_name, avatar_url, rating
       FROM users
       WHERE is_banned = FALSE AND id <> $1
         AND username ILIKE $2 ESCAPE '\\'
       ORDER BY CASE WHEN LOWER(username) = LOWER($3) THEN 0 ELSE 1 END,
                rating DESC
       LIMIT 12`,
      [req.user.id, query.replace(/[\\%_]/g, "\\$&") + "%", query]
    );
    return res.json({ users: result.rows });
  } catch (error) {
    return next(error);
  }
});

// Friend requests inbox and outgoing requests.
router.get("/friends/requests", requireAuth, async (req, res, next) => {
  try {
    await purgeExpiredGameInvites(pool);
    const result = await pool.query(
      `SELECT fr.id, fr.status, fr.created_at, fr.requester_id, fr.addressee_id,
              u.username, u.display_name, u.avatar_url, u.rating,
              CASE WHEN fr.addressee_id = $1 THEN 'incoming' ELSE 'outgoing' END AS direction
       FROM friend_requests fr
       JOIN users u ON u.id = CASE WHEN fr.addressee_id = $1 THEN fr.requester_id ELSE fr.addressee_id END
       WHERE fr.requester_id = $1 OR fr.addressee_id = $1
       ORDER BY fr.created_at DESC LIMIT 100`,
      [req.user.id]
    );
    return res.json({ requests: result.rows });
  } catch (error) {
    return next(error);
  }
});

// Private conversations are available only between accepted, unblocked friends.
async function canUseFriendChat(userId, friendId) {
  const result = await pool.query(
    `SELECT 1
     FROM friend_requests fr
     WHERE fr.status = 'accepted'
       AND ((fr.requester_id = $1 AND fr.addressee_id = $2)
         OR (fr.requester_id = $2 AND fr.addressee_id = $1))
       AND NOT EXISTS (
         SELECT 1 FROM user_blocks b
         WHERE (b.blocker_id = $1 AND b.blocked_id = $2)
            OR (b.blocker_id = $2 AND b.blocked_id = $1)
       )
     LIMIT 1`,
    [userId, friendId]
  );
  return Boolean(result.rows[0]);
}

router.get("/friends/chats", requireAuth, async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT u.id AS friend_id, u.username, u.display_name, u.avatar_url, u.rating,
              latest.content AS last_message, latest.created_at AS last_message_at
       FROM friend_requests fr
       JOIN users u ON u.id = CASE
         WHEN fr.requester_id = $1 THEN fr.addressee_id
         ELSE fr.requester_id
       END
       LEFT JOIN LATERAL (
         SELECT m.content, m.created_at
         FROM direct_messages m
         WHERE ((m.sender_id = $1 AND m.recipient_id = u.id)
            OR (m.sender_id = u.id AND m.recipient_id = $1))
           AND m.created_at >= NOW() - INTERVAL '30 days'
         ORDER BY m.id DESC
         LIMIT 1
       ) latest ON TRUE
       WHERE fr.status = 'accepted'
         AND (fr.requester_id = $1 OR fr.addressee_id = $1)
         AND NOT EXISTS (
           SELECT 1 FROM user_blocks b
           WHERE (b.blocker_id = $1 AND b.blocked_id = u.id)
              OR (b.blocker_id = u.id AND b.blocked_id = $1)
         )
       ORDER BY latest.created_at DESC NULLS LAST, u.display_name ASC
       LIMIT 100`,
      [req.user.id]
    );
    return res.json({ friends: result.rows });
  } catch (error) {
    return next(error);
  }
});

router.get("/friends/:id/messages", requireAuth, async (req, res, next) => {
  const friendId = parseId(req.params.id);
  const afterId = req.query.after ? parseId(req.query.after) : null;
  const updatedAfter = parseUpdatedAfter(req.query.updatedAfter);
  if (!friendId || String(friendId) === String(req.user.id) || (req.query.after && !afterId) ||
      (req.query.updatedAfter && !updatedAfter)) {
    return res.status(400).json({ error: "شناسه دوست یا پیام معتبر نیست." });
  }
  try {
    if (!(await canUseFriendChat(req.user.id, friendId))) {
      return res.status(403).json({ error: "گفت‌وگو فقط بین دوستان تأییدشده و بدون مسدودسازی فعال است." });
    }
    const result = afterId
      ? await pool.query(
          `SELECT m.id, m.sender_id, m.recipient_id, m.content, m.attachment_id, m.created_at, m.deleted_at,
                  u.username, u.display_name
           FROM direct_messages m JOIN users u ON u.id = m.sender_id
           WHERE ((m.sender_id = $1 AND m.recipient_id = $2)
               OR (m.sender_id = $2 AND m.recipient_id = $1))
             AND m.created_at >= NOW() - INTERVAL '30 days'
             AND (
               m.id > $3
               OR ($4::timestamptz IS NOT NULL AND m.deleted_at > $4::timestamptz)
             )
           ORDER BY m.id ASC LIMIT 120`,
          [req.user.id, friendId, afterId, updatedAfter]
        )
      : await pool.query(
          `SELECT * FROM (
             SELECT m.id, m.sender_id, m.recipient_id, m.content, m.attachment_id, m.created_at, m.deleted_at,
                    u.username, u.display_name
             FROM direct_messages m JOIN users u ON u.id = m.sender_id
             WHERE ((m.sender_id = $1 AND m.recipient_id = $2)
                OR (m.sender_id = $2 AND m.recipient_id = $1))
               AND m.created_at >= NOW() - INTERVAL '30 days'
             ORDER BY m.id DESC LIMIT 60
           ) recent ORDER BY id ASC`,
          [req.user.id, friendId]
        );
    return res.json({ messages: result.rows });
  } catch (error) {
    return next(error);
  }
});

router.delete("/friends/:id/messages/:messageId", requireAuth, async (req, res, next) => {
  const friendId = parseId(req.params.id);
  const messageId = parseId(req.params.messageId);
  if (!friendId || !messageId || String(friendId) === String(req.user.id)) {
    return res.status(400).json({ error: "شناسه دوست یا پیام معتبر نیست." });
  }
  try {
    if (!(await canUseFriendChat(req.user.id, friendId))) {
      return res.status(403).json({ error: "گفت‌وگو فقط بین دوستان تأییدشده و بدون مسدودسازی فعال است." });
    }
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const owned = await client.query(
        `SELECT attachment_id
         FROM direct_messages
         WHERE id = $1 AND sender_id = $2 AND recipient_id = $3 AND deleted_at IS NULL
         FOR UPDATE`,
        [messageId, req.user.id, friendId]
      );
      if (!owned.rows[0]) {
        await client.query("ROLLBACK");
        return res.status(404).json({ error: "پیام پیدا نشد یا قبلاً حذف شده است." });
      }
      const updated = await client.query(
        `UPDATE direct_messages
         SET content = 'پیام حذف شد', attachment_id = NULL, deleted_at = NOW()
         WHERE id = $1
         RETURNING id, sender_id, recipient_id, content, attachment_id, created_at, deleted_at`,
        [messageId]
      );
      if (owned.rows[0].attachment_id) {
        await client.query(
          "DELETE FROM chat_images WHERE id = $1 AND sender_id = $2",
          [owned.rows[0].attachment_id, req.user.id]
        );
      }
      await client.query("COMMIT");
      return res.json({
        message: { ...updated.rows[0], username: req.user.username, display_name: req.user.display_name }
      });
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  } catch (error) {
    return next(error);
  }
});

router.post("/friends/:id/messages", requireAuth, async (req, res, next) => {
  const friendId = parseId(req.params.id);
  const content = String(req.body?.content || "").trim();
  if (!friendId || String(friendId) === String(req.user.id)) {
    return res.status(400).json({ error: "شناسه دوست معتبر نیست." });
  }
  if (!content || content.length > 1000) {
    return res.status(400).json({ error: "پیام باید بین ۱ تا ۱۰۰۰ نویسه باشد." });
  }
  try {
    if (!(await canUseFriendChat(req.user.id, friendId))) {
      return res.status(403).json({ error: "فقط می‌توانی به دوست تأییدشده پیام بدهی." });
    }
    const result = await pool.query(
      `INSERT INTO direct_messages (sender_id, recipient_id, content)
       VALUES ($1, $2, $3)
       RETURNING id, sender_id, recipient_id, content, created_at`,
      [req.user.id, friendId, content]
    );
    return res.status(201).json({
      message: { ...result.rows[0], username: req.user.username, display_name: req.user.display_name }
    });
  } catch (error) {
    return next(error);
  }
});

router.post("/friends/requests", requireAuth, async (req, res, next) => {
  const username = String(req.body?.username || "").trim();
  if (!USERNAME_RE.test(username)) {
    return res.status(400).json({ error: "نام کاربری معتبر نیست." });
  }
  try {
    await purgeExpiredGameInvites(pool);
    const target = await pool.query(
      "SELECT id, username FROM users WHERE LOWER(username) = LOWER($1) AND is_banned = FALSE LIMIT 1",
      [username]
    );
    if (!target.rows[0]) return res.status(404).json({ error: "این بازیکن پیدا نشد." });
    if (String(target.rows[0].id) === String(req.user.id)) {
      return res.status(400).json({ error: "نمی‌توانی برای خودت درخواست بفرستی." });
    }
    const blocked = await pool.query(
      `SELECT 1 FROM user_blocks
       WHERE (blocker_id = $1 AND blocked_id = $2)
          OR (blocker_id = $2 AND blocked_id = $1)
       LIMIT 1`,
      [req.user.id, target.rows[0].id]
    );
    if (blocked.rowCount) return res.status(403).json({ error: "این ارتباط به‌دلیل تنظیمات مسدودسازی امکان‌پذیر نیست." });

    const existing = await pool.query(
      `SELECT id, status, requester_id FROM friend_requests
       WHERE (requester_id = $1 AND addressee_id = $2)
          OR (requester_id = $2 AND addressee_id = $1)
       LIMIT 1`,
      [req.user.id, target.rows[0].id]
    );
    if (existing.rows[0]) {
      return res.status(409).json({ error: "برای این بازیکن قبلاً درخواست ثبت شده یا دوستی وجود دارد." });
    }
    const created = await pool.query(
      `INSERT INTO friend_requests (requester_id, addressee_id)
       VALUES ($1, $2) RETURNING id, status, created_at`,
      [req.user.id, target.rows[0].id]
    );
    await pool.query(
      `INSERT INTO notifications (user_id, type, title, body, data)
       VALUES ($1, 'friend_request', 'درخواست دوستی جدید', $2, $3::jsonb)`,
      [target.rows[0].id, `${req.user.display_name} برایت درخواست دوستی فرستاد.`,
        JSON.stringify({ requestId: created.rows[0].id, fromUserId: req.user.id })]
    );
    return res.status(201).json({ message: "درخواست دوستی ارسال شد.", request: created.rows[0] });
  } catch (error) {
    return next(error);
  }
});

router.post("/friends/requests/:id/respond", requireAuth, async (req, res, next) => {
  const id = parseId(req.params.id);
  const action = String(req.body?.action || "");
  if (!id || !["accept", "reject"].includes(action)) {
    return res.status(400).json({ error: "درخواست یا عملیات معتبر نیست." });
  }
  const client = await pool.connect();
  try {
    await purgeExpiredGameInvites(pool);
    await client.query("BEGIN");
    const found = await client.query(
      "SELECT * FROM friend_requests WHERE id = $1 AND addressee_id = $2 AND status = 'pending' FOR UPDATE",
      [id, req.user.id]
    );
    const request = found.rows[0];
    if (!request || request.status !== "pending") {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "درخواست در انتظار پاسخی پیدا نشد." });
    }
    const status = action === "accept" ? "accepted" : "rejected";
    await client.query(
      "UPDATE friend_requests SET status = $1, updated_at = NOW() WHERE id = $2",
      [status, id]
    );
    await notify(client, request.requester_id, "friend_response",
      action === "accept" ? "درخواست دوستی پذیرفته شد" : "درخواست دوستی رد شد",
      action === "accept" ? `${req.user.display_name} درخواست دوستی‌ات را پذیرفت.` : `${req.user.display_name} درخواست دوستی‌ات را رد کرد.`,
      { requestId: Number(id) });
    await client.query("COMMIT");
    return res.json({ message: action === "accept" ? "درخواست پذیرفته شد." : "درخواست رد شد." });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    return next(error);
  } finally {
    client.release();
  }
});

// Public club directory.
router.get("/clubs", async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT c.id, c.name, c.slug, c.description, c.created_at,
              u.username AS owner_username, u.display_name AS owner_display_name,
              COUNT(cm.user_id)::INTEGER AS member_count
       FROM clubs c JOIN users u ON u.id = c.owner_id
       LEFT JOIN club_members cm ON cm.club_id = c.id
       WHERE c.visibility = 'public'
       GROUP BY c.id, u.username, u.display_name
       ORDER BY member_count DESC, c.created_at DESC LIMIT 50`
    );
    return res.json({ clubs: result.rows });
  } catch (error) {
    return next(error);
  }
});

router.post("/clubs", requireAuth, async (req, res, next) => {
  const name = String(req.body?.name || "").trim();
  const description = String(req.body?.description || "").trim();
  const visibility = req.body?.visibility === "private" ? "private" : "public";
  if (name.length < 3 || name.length > 40) {
    return res.status(400).json({ error: "نام کلن باید بین ۳ تا ۴۰ نویسه باشد." });
  }
  if (description.length > 300) {
    return res.status(400).json({ error: "توضیحات کلن بیش از حد طولانی است." });
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const slug = name.toLowerCase().replace(/[^a-z0-9\u0600-\u06FF]+/g, "-").replace(/^-|-$/g, "").slice(0, 38)
      + "-" + crypto.randomBytes(2).toString("hex");
    const created = await client.query(
      `INSERT INTO clubs (name, slug, description, owner_id, visibility)
       VALUES ($1, $2, $3, $4, $5) RETURNING id, name, slug, description, owner_id, visibility, created_at`,
      [name, slug, description, req.user.id, visibility]
    );
    await client.query(
      "INSERT INTO club_members (club_id, user_id, role) VALUES ($1, $2, 'owner')",
      [created.rows[0].id, req.user.id]
    );
    await client.query("COMMIT");
    return res.status(201).json({ message: "کلن ساخته شد.", club: created.rows[0] });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    if (error.code === "23505") return res.status(409).json({ error: "نام این کلن قبلاً ثبت شده است." });
    return next(error);
  } finally {
    client.release();
  }
});

router.get("/clubs/mine", requireAuth, async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT c.id, c.name, c.slug, c.description, c.visibility, cm.role,
              (SELECT COUNT(*)::INTEGER FROM club_members all_members WHERE all_members.club_id = c.id) AS member_count
       FROM club_members cm JOIN clubs c ON c.id = cm.club_id
       WHERE cm.user_id = $1 ORDER BY c.name`,
      [req.user.id]
    );
    return res.json({ clubs: result.rows });
  } catch (error) {
    return next(error);
  }
});

router.post("/clubs/:id/requests", requireAuth, async (req, res, next) => {
  const clubId = parseId(req.params.id);
  const message = String(req.body?.message || "").trim().slice(0, 300);
  if (!clubId) return res.status(400).json({ error: "شناسه کلن معتبر نیست." });
  try {
    const clubResult = await pool.query("SELECT id, name, owner_id, visibility FROM clubs WHERE id = $1", [clubId]);
    const club = clubResult.rows[0];
    if (!club) return res.status(404).json({ error: "کلن پیدا نشد." });
    if (String(club.owner_id) === String(req.user.id)) {
      return res.status(400).json({ error: "تو سازنده این کلن هستی." });
    }
    const member = await pool.query("SELECT 1 FROM club_members WHERE club_id = $1 AND user_id = $2", [clubId, req.user.id]);
    if (member.rows[0]) return res.status(409).json({ error: "عضو این کلن هستی." });
    const created = await pool.query(
      `INSERT INTO club_join_requests (club_id, user_id, message)
       VALUES ($1, $2, $3)
       ON CONFLICT (club_id, user_id) DO UPDATE
         SET message = EXCLUDED.message, status = 'pending', updated_at = NOW()
       RETURNING id, status, created_at`,
      [clubId, req.user.id, message]
    );
    await pool.query(
      `INSERT INTO notifications (user_id, type, title, body, data)
       VALUES ($1, 'club_join_request', 'درخواست عضویت کلن', $2, $3::jsonb)`,
      [club.owner_id, `${req.user.display_name} درخواست عضویت در کلن «${club.name}» را فرستاد.`,
        JSON.stringify({ clubId: Number(clubId), requestId: created.rows[0].id })]
    );
    return res.status(201).json({ message: "درخواست عضویت برای مدیر کلن ارسال شد.", request: created.rows[0] });
  } catch (error) {
    return next(error);
  }
});

router.get("/clubs/:id/requests", requireAuth, async (req, res, next) => {
  const clubId = parseId(req.params.id);
  if (!clubId) return res.status(400).json({ error: "شناسه کلن معتبر نیست." });
  try {
    const permission = await pool.query(
      "SELECT role FROM club_members WHERE club_id = $1 AND user_id = $2",
      [clubId, req.user.id]
    );
    if (!["owner", "admin"].includes(permission.rows[0]?.role)) {
      return res.status(403).json({ error: "فقط مدیران کلن می‌توانند درخواست‌ها را ببینند." });
    }
    const result = await pool.query(
      `SELECT r.id, r.message, r.created_at, u.id AS user_id, u.username, u.display_name, u.rating
       FROM club_join_requests r JOIN users u ON u.id = r.user_id
       WHERE r.club_id = $1 AND r.status = 'pending'
       ORDER BY r.created_at`,
      [clubId]
    );
    return res.json({ requests: result.rows });
  } catch (error) {
    return next(error);
  }
});

router.post("/clubs/:id/requests/:requestId/respond", requireAuth, async (req, res, next) => {
  const clubId = parseId(req.params.id);
  const requestId = parseId(req.params.requestId);
  const action = String(req.body?.action || "");
  if (!clubId || !requestId || !["accept", "reject"].includes(action)) {
    return res.status(400).json({ error: "درخواست یا عملیات معتبر نیست." });
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const permission = await client.query(
      "SELECT role FROM club_members WHERE club_id = $1 AND user_id = $2 FOR UPDATE",
      [clubId, req.user.id]
    );
    if (!["owner", "admin"].includes(permission.rows[0]?.role)) {
      await client.query("ROLLBACK");
      return res.status(403).json({ error: "اجازه مدیریت این کلن را نداری." });
    }
    const found = await client.query(
      "SELECT * FROM club_join_requests WHERE id = $1 AND club_id = $2 AND status = 'pending' FOR UPDATE",
      [requestId, clubId]
    );
    const joinRequest = found.rows[0];
    if (!joinRequest) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "درخواست در انتظار پاسخی پیدا نشد." });
    }
    const status = action === "accept" ? "accepted" : "rejected";
    await client.query(
      "UPDATE club_join_requests SET status = $1, updated_at = NOW() WHERE id = $2",
      [status, requestId]
    );
    if (action === "accept") {
      await client.query(
        "INSERT INTO club_members (club_id, user_id, role) VALUES ($1, $2, 'member') ON CONFLICT DO NOTHING",
        [clubId, joinRequest.user_id]
      );
    }
    await notify(client, joinRequest.user_id, "club_join_response",
      action === "accept" ? "درخواست کلن پذیرفته شد" : "درخواست کلن رد شد",
      action === "accept" ? "درخواست عضویتت پذیرفته شد." : "درخواست عضویتت رد شد.",
      { clubId: Number(clubId), requestId: Number(requestId) });
    await client.query("COMMIT");
    return res.json({ message: action === "accept" ? "عضو جدید اضافه شد." : "درخواست رد شد." });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    return next(error);
  } finally {
    client.release();
  }
});


 
// Clan member management. Owners control admin roles; admins can remove regular members.
router.get("/clubs/:id/members", requireAuth, async (req, res, next) => {
  const clubId = parseId(req.params.id);
  if (!clubId) return res.status(400).json({ error: "شناسه کلن معتبر نیست." });
  try {
    const permission = await pool.query(
      "SELECT role FROM club_members WHERE club_id=$1 AND user_id=$2",
      [clubId, req.user.id]
    );
    if (!["owner", "admin"].includes(permission.rows[0]?.role)) {
      return res.status(403).json({ error: "فقط مدیران کلن می‌توانند اعضا را مدیریت کنند." });
    }
    const result = await pool.query(
      `SELECT cm.user_id, cm.role, cm.joined_at, u.username, u.display_name, u.rating
       FROM club_members cm JOIN users u ON u.id=cm.user_id
       WHERE cm.club_id=$1 ORDER BY CASE cm.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END, cm.joined_at`,
      [clubId]
    );
    return res.json({ members: result.rows, actorRole: permission.rows[0].role });
  } catch (error) { return next(error); }
});

router.patch("/clubs/:id/members/:userId", requireAuth, async (req, res, next) => {
  const clubId = parseId(req.params.id);
  const userId = parseId(req.params.userId);
  const role = String(req.body?.role || "");
  if (!clubId || !userId || !["admin", "member"].includes(role)) {
    return res.status(400).json({ error: "اطلاعات تغییر نقش معتبر نیست." });
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const actor = await client.query(
      "SELECT role FROM club_members WHERE club_id=$1 AND user_id=$2 FOR UPDATE",
      [clubId, req.user.id]
    );
    const target = await client.query(
      "SELECT role FROM club_members WHERE club_id=$1 AND user_id=$2 FOR UPDATE",
      [clubId, userId]
    );
    if (!actor.rows[0] || actor.rows[0].role !== "owner") {
      await client.query("ROLLBACK");
      return res.status(403).json({ error: "فقط مالک کلن می‌تواند مدیر تعیین کند یا برکنار کند." });
    }
    if (!target.rows[0] || target.rows[0].role === "owner" || String(userId) === String(req.user.id)) {
      await client.query("ROLLBACK");
      return res.status(400).json({ error: "عضو انتخاب‌شده قابل تغییر نیست." });
    }
    await client.query("UPDATE club_members SET role=$1 WHERE club_id=$2 AND user_id=$3", [role, clubId, userId]);
    await client.query("COMMIT");
    return res.json({ message: role === "admin" ? "عضو به مدیر ارتقا یافت." : "دسترسی مدیریتی عضو برداشته شد.", role });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    return next(error);
  } finally { client.release(); }
});

router.delete("/clubs/:id/members/:userId", requireAuth, async (req, res, next) => {
  const clubId = parseId(req.params.id);
  const userId = parseId(req.params.userId);
  if (!clubId || !userId) return res.status(400).json({ error: "شناسه عضو یا کلن معتبر نیست." });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const actor = await client.query(
      "SELECT role FROM club_members WHERE club_id=$1 AND user_id=$2 FOR UPDATE",
      [clubId, req.user.id]
    );
    const target = await client.query(
      "SELECT role FROM club_members WHERE club_id=$1 AND user_id=$2 FOR UPDATE",
      [clubId, userId]
    );
    if (!actor.rows[0] || !["owner", "admin"].includes(actor.rows[0].role)) {
      await client.query("ROLLBACK");
      return res.status(403).json({ error: "اجازه مدیریت اعضای این کلن را نداری." });
    }
    if (!target.rows[0] || target.rows[0].role === "owner" || String(userId) === String(req.user.id)) {
      await client.query("ROLLBACK");
      return res.status(400).json({ error: "این عضو قابل اخراج نیست." });
    }
    if (actor.rows[0].role === "admin" && target.rows[0].role !== "member") {
      await client.query("ROLLBACK");
      return res.status(403).json({ error: "مدیر فقط می‌تواند اعضای عادی را اخراج کند." });
    }
    await client.query("DELETE FROM club_members WHERE club_id=$1 AND user_id=$2", [clubId, userId]);
    await client.query("UPDATE club_join_requests SET status='cancelled', updated_at=NOW() WHERE club_id=$1 AND user_id=$2 AND status='pending'", [clubId, userId]);
    await client.query("COMMIT");
    return res.json({ message: "عضو از کلن خارج شد." });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    return next(error);
  } finally { client.release(); }
});


// Clan chat history. Only current clan members can read messages.
router.get("/clubs/:id/messages", requireAuth, async (req, res, next) => {
  const clubId = parseId(req.params.id);
  const afterId = req.query.after ? parseId(req.query.after) : null;
  const updatedAfter = parseUpdatedAfter(req.query.updatedAfter);
  if (!clubId || (req.query.after && !afterId) || (req.query.updatedAfter && !updatedAfter)) {
    return res.status(400).json({ error: "شناسه کلن یا پیام معتبر نیست." });
  }
  try {
    const member = await pool.query(
      "SELECT 1 FROM club_members WHERE club_id = $1 AND user_id = $2",
      [clubId, req.user.id]
    );
    if (!member.rows[0]) {
      return res.status(403).json({ error: "فقط اعضای کلن می‌توانند چت آن را ببینند." });
    }
    let result;
    if (afterId) {
      result = await pool.query(
        `SELECT m.id, m.content, m.attachment_id, m.created_at, m.deleted_at, u.id AS user_id,
                u.username, u.display_name
         FROM club_messages m JOIN users u ON u.id = m.user_id
         WHERE m.club_id = $1
           AND m.created_at >= NOW() - INTERVAL '30 days'
           AND (
             m.id > $2
             OR ($3::timestamptz IS NOT NULL AND m.deleted_at > $3::timestamptz)
           )
         ORDER BY m.id ASC LIMIT 120`,
        [clubId, afterId, updatedAfter]
      );
    } else {
      result = await pool.query(
        `SELECT * FROM (
           SELECT m.id, m.content, m.attachment_id, m.created_at, m.deleted_at, u.id AS user_id,
                  u.username, u.display_name
           FROM club_messages m JOIN users u ON u.id = m.user_id
           WHERE m.club_id = $1
             AND m.created_at >= NOW() - INTERVAL '30 days'
           ORDER BY m.id DESC LIMIT 60
         ) recent ORDER BY id ASC`,
        [clubId]
      );
    }
    return res.json({ messages: result.rows });
  } catch (error) {
    return next(error);
  }
});

// Send a message to the clan chat.
router.delete("/clubs/:id/messages/:messageId", requireAuth, async (req, res, next) => {
  const clubId = parseId(req.params.id);
  const messageId = parseId(req.params.messageId);
  if (!clubId || !messageId) {
    return res.status(400).json({ error: "شناسه کلن یا پیام معتبر نیست." });
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const member = await client.query(
      "SELECT 1 FROM club_members WHERE club_id = $1 AND user_id = $2",
      [clubId, req.user.id]
    );
    if (!member.rows[0]) {
      await client.query("ROLLBACK");
      return res.status(403).json({ error: "فقط اعضای کلن می‌توانند پیام حذف کنند." });
    }
    const owned = await client.query(
      `SELECT attachment_id
       FROM club_messages
       WHERE id = $1 AND club_id = $2 AND user_id = $3 AND deleted_at IS NULL
       FOR UPDATE`,
      [messageId, clubId, req.user.id]
    );
    if (!owned.rows[0]) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "پیام پیدا نشد یا قبلاً حذف شده است." });
    }
    const updated = await client.query(
      `UPDATE club_messages
       SET content = 'پیام حذف شد', attachment_id = NULL, deleted_at = NOW()
       WHERE id = $1
       RETURNING id, content, attachment_id, created_at, deleted_at, user_id`,
      [messageId]
    );
    if (owned.rows[0].attachment_id) {
      await client.query(
        "DELETE FROM chat_images WHERE id = $1 AND sender_id = $2",
        [owned.rows[0].attachment_id, req.user.id]
      );
    }
    await client.query("COMMIT");
    return res.json({
      message: { ...updated.rows[0], username: req.user.username, display_name: req.user.display_name }
    });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    return next(error);
  } finally {
    client.release();
  }
});

router.post("/clubs/:id/messages", requireAuth, async (req, res, next) => {
  const clubId = parseId(req.params.id);
  const content = String(req.body?.content || "").trim();
  if (!clubId) return res.status(400).json({ error: "شناسه کلن معتبر نیست." });
  if (!content || content.length > 1000) {
    return res.status(400).json({ error: "پیام باید بین ۱ تا ۱۰۰۰ نویسه باشد." });
  }
  try {
    const member = await pool.query(
      "SELECT 1 FROM club_members WHERE club_id = $1 AND user_id = $2",
      [clubId, req.user.id]
    );
    if (!member.rows[0]) {
      return res.status(403).json({ error: "فقط اعضای کلن می‌توانند پیام بفرستند." });
    }
    const result = await pool.query(
      `INSERT INTO club_messages (club_id, user_id, content)
       VALUES ($1, $2, $3)
       RETURNING id, content, created_at`,
      [clubId, req.user.id, content]
    );
    return res.status(201).json({
      message: { ...result.rows[0], user_id: req.user.id,
        username: req.user.username, display_name: req.user.display_name }
    });
  } catch (error) {
    return next(error);
  }
});

router.post("/friends/:id/images", requireAuth, chatImageBody, (req, res, next) =>
  saveChatImage(req, res, next, "direct")
);

router.post("/clubs/:id/images", requireAuth, chatImageBody, (req, res, next) =>
  saveChatImage(req, res, next, "club")
);

// Images are served only after re-checking current conversation access.
router.get("/images/:id", requireAuth, async (req, res, next) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).end();
  try {
    const result = await pool.query(
      "SELECT conversation_type, sender_id, recipient_id, club_id, mime_type, image_data FROM chat_images WHERE id = $1 AND created_at >= NOW() - INTERVAL '30 days'",
      [id]
    );
    const image = result.rows[0];
    if (!image) return res.status(404).end();
    let allowed = false;
    if (image.conversation_type === "direct") {
      const otherUserId = String(image.sender_id) === String(req.user.id)
        ? image.recipient_id : image.sender_id;
      const isParticipant = String(image.sender_id) === String(req.user.id) ||
        String(image.recipient_id) === String(req.user.id);
      allowed = isParticipant && await canUseFriendChat(req.user.id, otherUserId);
    } else {
      const member = await pool.query(
        "SELECT 1 FROM club_members WHERE club_id = $1 AND user_id = $2",
        [image.club_id, req.user.id]
      );
      allowed = Boolean(member.rows[0]);
    }
    if (!allowed) return res.status(403).end();
    res.set({
      "Content-Type": image.mime_type,
      "Content-Length": String(image.image_data.length),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff"
    });
    return res.send(image.image_data);
  } catch (error) {
    return next(error);
  }
});

router.get("/notifications", requireAuth, async (req, res, next) => {
  try {
    await purgeExpiredGameInvites(pool);
    const result = await pool.query(
      `SELECT id, type, title, body, data, read_at, created_at
       FROM notifications WHERE user_id = $1
       ORDER BY created_at DESC LIMIT 60`,
      [req.user.id]
    );
    return res.json({ notifications: result.rows });
  } catch (error) {
    return next(error);
  }
});

router.post("/notifications/read", requireAuth, async (req, res, next) => {
  const ids = Array.isArray(req.body?.ids)
    ? req.body.ids.map(parseId).filter(Boolean).slice(0, 100)
    : [];
  try {
    if (ids.length) {
      await pool.query(
        "UPDATE notifications SET read_at = NOW() WHERE user_id = $1 AND id = ANY($2::bigint[])",
        [req.user.id, ids]
      );
    } else {
      await pool.query(
        "UPDATE notifications SET read_at = NOW() WHERE user_id = $1 AND read_at IS NULL",
        [req.user.id]
      );
    }
    return res.json({ message: "اعلان‌ها به‌روزرسانی شدند." });
  } catch (error) {
    return next(error);
  }
});

// Public clan standings use average member rating, excluding private clubs.
router.get("/clubs/leaderboard", async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT c.id, c.name, c.description,
              COUNT(cm.user_id)::INTEGER AS member_count,
              COALESCE(ROUND(AVG(u.rating)), 0)::INTEGER AS average_rating,
              COALESCE(SUM(u.games_won), 0)::BIGINT AS total_wins
       FROM clubs c
       JOIN club_members cm ON cm.club_id = c.id
       JOIN users u ON u.id = cm.user_id AND u.is_banned = FALSE
       WHERE c.visibility = 'public'
       GROUP BY c.id
       HAVING COUNT(cm.user_id) > 0
       ORDER BY average_rating DESC, total_wins DESC, member_count DESC
       LIMIT 30`
    );
    return res.json({ clubs: result.rows });
  } catch (error) {
    return next(error);
  }
});

// Follow, block and report controls for public player profiles.
router.get("/players/:username/status", requireAuth, async (req, res, next) => {
  const username = String(req.params.username || "").trim();
  if (!USERNAME_RE.test(username)) return res.status(400).json({ error: "نام کاربری معتبر نیست." });
  try {
    const target = await pool.query("SELECT id FROM users WHERE LOWER(username)=LOWER($1) AND is_banned=FALSE LIMIT 1", [username]);
    if (!target.rows[0]) return res.status(404).json({ error: "بازیکن پیدا نشد." });
    const targetId = target.rows[0].id;
    const [following, blocked, blockedByThem, counts] = await Promise.all([
      pool.query("SELECT 1 FROM user_follows WHERE follower_id=$1 AND followed_id=$2", [req.user.id, targetId]),
      pool.query("SELECT 1 FROM user_blocks WHERE blocker_id=$1 AND blocked_id=$2", [req.user.id, targetId]),
      pool.query("SELECT 1 FROM user_blocks WHERE blocker_id=$1 AND blocked_id=$2", [targetId, req.user.id]),
      pool.query(`SELECT
        (SELECT COUNT(*) FROM user_follows WHERE followed_id=$1)::INTEGER AS followers,
        (SELECT COUNT(*) FROM user_follows WHERE follower_id=$1)::INTEGER AS following`, [targetId])
    ]);
    return res.json({
      following: following.rowCount > 0,
      blocked: blocked.rowCount > 0,
      blockedByThem: blockedByThem.rowCount > 0,
      followers: counts.rows[0].followers,
      followingCount: counts.rows[0].following
    });
  } catch (error) {
    return next(error);
  }
});

router.post("/players/:username/follow", requireAuth, async (req, res, next) => {
  const username = String(req.params.username || "").trim();
  if (!USERNAME_RE.test(username)) return res.status(400).json({ error: "نام کاربری معتبر نیست." });
  try {
    const target = await pool.query("SELECT id FROM users WHERE LOWER(username)=LOWER($1) AND is_banned=FALSE LIMIT 1", [username]);
    if (!target.rows[0]) return res.status(404).json({ error: "بازیکن پیدا نشد." });
    const targetId = target.rows[0].id;
    if (String(targetId) === String(req.user.id)) return res.status(400).json({ error: "نمی‌توانی خودت را دنبال کنی." });
    const blocked = await pool.query(
      "SELECT 1 FROM user_blocks WHERE (blocker_id=$1 AND blocked_id=$2) OR (blocker_id=$2 AND blocked_id=$1)",
      [req.user.id, targetId]
    );
    if (blocked.rowCount) return res.status(403).json({ error: "به‌دلیل تنظیمات مسدودسازی امکان دنبال‌کردن وجود ندارد." });
    await pool.query("INSERT INTO user_follows (follower_id, followed_id) VALUES ($1,$2) ON CONFLICT DO NOTHING", [req.user.id, targetId]);
    return res.status(201).json({ following: true, message: "بازیکن دنبال شد." });
  } catch (error) {
    return next(error);
  }
});

router.delete("/players/:username/follow", requireAuth, async (req, res, next) => {
  const username = String(req.params.username || "").trim();
  if (!USERNAME_RE.test(username)) return res.status(400).json({ error: "نام کاربری معتبر نیست." });
  try {
    await pool.query(
      `DELETE FROM user_follows f USING users u
       WHERE f.followed_id=u.id AND f.follower_id=$1 AND LOWER(u.username)=LOWER($2)`,
      [req.user.id, username]
    );
    return res.json({ following: false, message: "دنبال‌کردن لغو شد." });
  } catch (error) {
    return next(error);
  }
});

router.post("/players/:username/block", requireAuth, async (req, res, next) => {
  const username = String(req.params.username || "").trim();
  if (!USERNAME_RE.test(username)) return res.status(400).json({ error: "نام کاربری معتبر نیست." });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const target = await client.query("SELECT id FROM users WHERE LOWER(username)=LOWER($1) AND is_banned=FALSE FOR UPDATE", [username]);
    if (!target.rows[0]) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "بازیکن پیدا نشد." });
    }
    const targetId = target.rows[0].id;
    if (String(targetId) === String(req.user.id)) {
      await client.query("ROLLBACK");
      return res.status(400).json({ error: "نمی‌توانی خودت را مسدود کنی." });
    }
    await client.query("INSERT INTO user_blocks (blocker_id, blocked_id) VALUES ($1,$2) ON CONFLICT DO NOTHING", [req.user.id, targetId]);
    await client.query(
      "DELETE FROM user_follows WHERE (follower_id=$1 AND followed_id=$2) OR (follower_id=$2 AND followed_id=$1)",
      [req.user.id, targetId]
    );
    await client.query(
      "DELETE FROM friend_requests WHERE (requester_id=$1 AND addressee_id=$2) OR (requester_id=$2 AND addressee_id=$1)",
      [req.user.id, targetId]
    );
    await client.query("COMMIT");
    return res.json({ blocked: true, message: "بازیکن مسدود شد." });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    return next(error);
  } finally {
    client.release();
  }
});

router.delete("/players/:username/block", requireAuth, async (req, res, next) => {
  const username = String(req.params.username || "").trim();
  if (!USERNAME_RE.test(username)) return res.status(400).json({ error: "نام کاربری معتبر نیست." });
  try {
    await pool.query(
      `DELETE FROM user_blocks b USING users u
       WHERE b.blocked_id=u.id AND b.blocker_id=$1 AND LOWER(u.username)=LOWER($2)`,
      [req.user.id, username]
    );
    return res.json({ blocked: false, message: "مسدودسازی برداشته شد." });
  } catch (error) {
    return next(error);
  }
});

router.post("/players/:username/report", requireAuth, async (req, res, next) => {
  const username = String(req.params.username || "").trim();
  const reason = String(req.body?.reason || "other");
  const details = String(req.body?.details || "").trim();
  const allowedReasons = new Set(["harassment", "cheating", "spam", "inappropriate", "other"]);
  if (!USERNAME_RE.test(username) || !allowedReasons.has(reason) || details.length > 500) {
    return res.status(400).json({ error: "اطلاعات گزارش معتبر نیست." });
  }
  try {
    const target = await pool.query("SELECT id FROM users WHERE LOWER(username)=LOWER($1) AND is_banned=FALSE LIMIT 1", [username]);
    if (!target.rows[0]) return res.status(404).json({ error: "بازیکن پیدا نشد." });
    if (String(target.rows[0].id) === String(req.user.id)) return res.status(400).json({ error: "نمی‌توانی خودت را گزارش کنی." });
    const recent = await pool.query(
      "SELECT 1 FROM user_reports WHERE reporter_id=$1 AND reported_id=$2 AND created_at > NOW() - INTERVAL '15 minutes' LIMIT 1",
      [req.user.id, target.rows[0].id]
    );
    if (recent.rowCount) return res.status(429).json({ error: "برای این بازیکن به‌تازگی گزارشی فرستاده‌ای." });
    await pool.query(
      "INSERT INTO user_reports (reporter_id, reported_id, reason, details) VALUES ($1,$2,$3,$4)",
      [req.user.id, target.rows[0].id, reason, details || null]
    );
    return res.status(201).json({ message: "گزارش ثبت شد و برای بررسی نگهداری می‌شود." });
  } catch (error) {
    return next(error);
  }
});


function isNewsEditor(user) {
  const allowed = String(process.env.NEWS_ADMIN_USERNAMES || "")
    .split(",").map(value => value.trim().toLowerCase()).filter(Boolean);
  return Boolean(user?.username && allowed.includes(String(user.username).toLowerCase()));
}

router.get("/news", optionalAuth, async (req, res, next) => {
  try {
    await pool.query("DELETE FROM news_posts WHERE created_at < NOW() - INTERVAL '30 days'");
    const result = await pool.query(
      `SELECT n.id, n.title, n.body, n.image_url, n.created_at, u.display_name AS author_name
       FROM news_posts n JOIN users u ON u.id = n.author_id
       WHERE n.created_at >= NOW() - INTERVAL '30 days'
       ORDER BY n.created_at DESC LIMIT 100`
    );
    return res.json({ posts: result.rows, canPublish: isNewsEditor(req.user) });
  } catch (error) { return next(error); }
});

router.post("/news", requireAuth, async (req, res, next) => {
  if (!isNewsEditor(req.user)) return res.status(403).json({ error: "اجازه انتشار خبر نداری." });
  const title = String(req.body?.title || "").trim();
  const body = String(req.body?.body || "").trim();
  if (title.length < 3 || title.length > 120 || body.length < 5 || body.length > 5000) {
    return res.status(400).json({ error: "عنوان یا متن خبر معتبر نیست." });
  }
  try {
    const result = await pool.query(
      `INSERT INTO news_posts (author_id, title, body)
       VALUES ($1, $2, $3)
       RETURNING id, title, body, created_at`,
      [req.user.id, title, body]
    );
    return res.status(201).json({ message: "خبر منتشر شد.", post: result.rows[0] });
  } catch (error) { return next(error); }
});


router.post("/clubs/:id/report", requireAuth, async (req, res, next) => {
  const clubId = parseId(req.params.id);
  const reason = String(req.body?.reason || "other").trim().slice(0, 100);
  const details = String(req.body?.details || "").trim().slice(0, 500);
  if (!clubId || reason.length < 2 || details.length < 5) {
    return res.status(400).json({ error: "کلن، دلیل و توضیحات گزارش را کامل وارد کن." });
  }
  try {
    const club = await pool.query("SELECT id FROM clubs WHERE id = $1", [clubId]);
    if (!club.rows[0]) return res.status(404).json({ error: "کلن پیدا نشد." });
    const recent = await pool.query(
      "SELECT 1 FROM club_reports WHERE reporter_id = $1 AND club_id = $2 AND created_at > NOW() - INTERVAL '15 minutes' LIMIT 1",
      [req.user.id, clubId]
    );
    if (recent.rowCount) return res.status(429).json({ error: "برای این کلن به‌تازگی گزارشی فرستاده‌ای." });
    const result = await pool.query(
      "INSERT INTO club_reports (reporter_id, club_id, reason, details) VALUES ($1, $2, $3, $4) RETURNING id, status, created_at",
      [req.user.id, clubId, reason, details]
    );
    return res.status(201).json({ report: result.rows[0], message: "گزارش کلن برای بررسی مدیران ثبت شد." });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
