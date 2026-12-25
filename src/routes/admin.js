"use strict";

const express = require("express");
const { pool } = require("../config/database");
const { requireAdmin } = require("../middleware/auth");
const { completeTournamentMatch } = require("../sockets/game");

const router = express.Router();
router.use(requireAdmin);

function parseId(value) {
  const id = String(value || "");
  return /^\d{1,18}$/.test(id) ? id : null;
}

function escapeLike(value) {
  return String(value || "").replace(/[\\%_]/g, "\\$&");
}

function safeLimit(value, fallback = 50, maximum = 100) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? Math.min(parsed, maximum) : fallback;
}

function isHttpsUrl(value) {
  if (!value) return null;
  try {
    const url = new URL(String(value));
    return url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

function disconnectUserSockets(req, userId) {
  const io = req.app.get("io");
  if (!io?.sockets?.sockets) return;
  for (const socket of io.sockets.sockets.values()) {
    const connectedUserId = socket.request?.session?.userId;
    if (connectedUserId && String(connectedUserId) === String(userId)) {
      socket.disconnect(true);
    }
  }
}

async function audit(req, action, targetType = null, targetId = null, reason = null, details = {}, executor = pool) {
  await executor.query(
    `INSERT INTO admin_audit_log
       (admin_user_id, action, target_type, target_id, reason, details)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
    [req.user.id, action, targetType, targetId === null ? null : String(targetId),
      reason, JSON.stringify(details || {})]
  );
}

// Dashboard summary and recent site activity.
router.get("/overview", async (req, res, next) => {
  try {
    const [stats, registrations, games, actions] = await Promise.all([
      pool.query(
        `SELECT
           (SELECT COUNT(*)::INTEGER FROM users) AS users,
           (SELECT COUNT(*)::INTEGER FROM users WHERE is_banned = FALSE) AS allowed_users,
           (SELECT COUNT(DISTINCT player_id)::INTEGER FROM (
              SELECT white_player_id AS player_id FROM games
               WHERE created_at >= NOW() - INTERVAL '30 days'
              UNION
              SELECT black_player_id AS player_id FROM games
               WHERE created_at >= NOW() - INTERVAL '30 days'
            ) active_players WHERE player_id IS NOT NULL) AS active_players_30d,
           (SELECT COUNT(*)::INTEGER FROM games) AS games,
           (SELECT COUNT(*)::INTEGER FROM games WHERE status = 'playing') AS live_games,
           (SELECT COUNT(*)::INTEGER FROM tournaments) AS tournaments,
           (SELECT COUNT(*)::INTEGER FROM clubs) AS clubs,
           (SELECT COUNT(*)::INTEGER FROM user_reports WHERE COALESCE(admin_status, 'pending') = 'pending') AS pending_reports`
      ),
      pool.query(
        `SELECT id, username, display_name, created_at
         FROM users ORDER BY created_at DESC LIMIT 8`
      ),
      pool.query(
        `SELECT g.id, g.status, g.result, g.created_at,
                white.username AS white_username, black.username AS black_username
         FROM games g
         LEFT JOIN users white ON white.id = g.white_player_id
         LEFT JOIN users black ON black.id = g.black_player_id
         ORDER BY g.created_at DESC LIMIT 8`
      ),
      pool.query(
        `SELECT a.id, a.action, a.target_type, a.target_id, a.reason, a.created_at,
                u.username AS admin_username
         FROM admin_audit_log a
         LEFT JOIN users u ON u.id = a.admin_user_id
         ORDER BY a.created_at DESC LIMIT 12`
      )
    ]);
    return res.json({
      stats: stats.rows[0],
      recentRegistrations: registrations.rows,
      recentGames: games.rows,
      recentAdminActions: actions.rows
    });
  } catch (error) {
    return next(error);
  }
});

// Searchable user directory and profile/activity view.
router.get("/users", async (req, res, next) => {
  const q = String(req.query.q || "").trim().slice(0, 40);
  try {
    const result = await pool.query(
      `SELECT id, username, display_name, email, rating, games_played,
              games_won, is_verified, is_banned, ban_reason, ban_expires_at, created_at
       FROM users
       WHERE ($1 = '' OR username ILIKE $2 OR display_name ILIKE $2 OR email ILIKE $2)
       ORDER BY created_at DESC LIMIT $3`,
      [q, `%${escapeLike(q)}%`, safeLimit(req.query.limit, 50, 100)]
    );
    return res.json({ users: result.rows });
  } catch (error) {
    return next(error);
  }
});

router.get("/users/:id", async (req, res, next) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: "شناسه کاربر معتبر نیست." });
  try {
    const [user, games, ratings, bans] = await Promise.all([
      pool.query(
        `SELECT id, username, display_name, email, avatar_url, rating,
                games_played, games_won, games_lost, games_drawn, is_verified,
                is_banned, ban_reason, ban_expires_at, created_at
         FROM users WHERE id = $1 LIMIT 1`, [id]
      ),
      pool.query(
        `SELECT g.id, g.status, g.result, g.created_at,
                white.username AS white_username, black.username AS black_username
         FROM games g
         LEFT JOIN users white ON white.id = g.white_player_id
         LEFT JOIN users black ON black.id = g.black_player_id
         WHERE g.white_player_id = $1 OR g.black_player_id = $1
         ORDER BY g.created_at DESC LIMIT 20`, [id]
      ),
      pool.query(
        `SELECT old_rating, new_rating, created_at
         FROM rating_history WHERE user_id = $1
         ORDER BY created_at DESC LIMIT 20`, [id]
      ),
      pool.query(
        `SELECT h.action, h.reason, h.expires_at, h.created_at,
                a.username AS admin_username
         FROM admin_ban_history h
         LEFT JOIN users a ON a.id = h.admin_user_id
         WHERE h.target_user_id = $1
         ORDER BY h.created_at DESC LIMIT 30`, [id]
      )
    ]);
    if (!user.rows[0]) return res.status(404).json({ error: "کاربر پیدا نشد." });
    return res.json({ user: user.rows[0], games: games.rows, ratingHistory: ratings.rows, banHistory: bans.rows });
  } catch (error) {
    return next(error);
  }
});

router.delete("/users/:id", async (req, res, next) => {
  const id = parseId(req.params.id);
  const confirmUsername = String(req.body?.confirmUsername || "").trim();
  const reason = String(req.body?.reason || "حذف توسط مدیر سایت").trim().slice(0, 500);
  if (!id || !confirmUsername) {
    return res.status(400).json({ error: "برای حذف حساب، نام کاربری دقیق آن را تأیید کن." });
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const target = await client.query(
      "SELECT id, username FROM users WHERE id = $1 FOR UPDATE", [id]
    );
    if (!target.rows[0]) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "کاربر پیدا نشد." });
    }
    const username = target.rows[0].username;
    const adminNames = new Set(String(process.env.SITE_ADMIN_USERNAMES || "")
      .split(",").map(value => value.trim().replace(/^@/, "").toLowerCase()).filter(Boolean));
    if (String(target.rows[0].id) === String(req.user.id) ||
        adminNames.has(String(username).toLowerCase())) {
      await client.query("ROLLBACK");
      return res.status(403).json({ error: "حذف حساب مدیران یا حساب فعلی مجاز نیست." });
    }
    if (confirmUsername !== username) {
      await client.query("ROLLBACK");
      return res.status(400).json({ error: "نام کاربری تأییدشده با حساب انتخاب‌شده مطابقت ندارد." });
    }
    const [ownedClubs, ownedTournaments] = await Promise.all([
      client.query("SELECT name FROM clubs WHERE owner_id = $1 LIMIT 1", [id]),
      client.query("SELECT name FROM tournaments WHERE owner_id = $1 LIMIT 1", [id])
    ]);
    if (ownedClubs.rowCount || ownedTournaments.rowCount) {
      await client.query("ROLLBACK");
      return res.status(409).json({
        error: "این کاربر مالک کلن یا مسابقه است. ابتدا مالکیت را به حساب دیگری منتقل کن."
      });
    }
    const tournamentMatches = await client.query(
      "SELECT 1 FROM tournament_matches WHERE white_player_id = $1 OR black_player_id = $1 LIMIT 1",
      [id]
    );
    if (tournamentMatches.rowCount) {
      await client.query("ROLLBACK");
      return res.status(409).json({
        error: "این حساب سابقه مسابقه در جدول جام‌ها دارد. برای حفظ نتایج و جدول مسابقات، حذف مستقیم آن مجاز نیست؛ حساب را بن کن."
      });
    }
    await audit(req, "user_deleted", "user", id, reason, { username }, client);
    await client.query("DELETE FROM users WHERE id = $1", [id]);
    await client.query("COMMIT");
    disconnectUserSockets(req, id);
    return res.json({ message: "حساب کاربر حذف شد." });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    return next(error);
  } finally {
    client.release();
  }
});

// Temporary or permanent ban. Only non-admin accounts can be banned through this panel.
router.post("/users/:id/ban", async (req, res, next) => {
  const id = parseId(req.params.id);
  const reason = String(req.body?.reason || "").trim().slice(0, 500);
  const durationHours = req.body?.durationHours === null || req.body?.durationHours === "" ||
    req.body?.durationHours === undefined ? null : Number(req.body.durationHours);
  if (!id || reason.length < 3 || (durationHours !== null &&
      (!Number.isInteger(durationHours) || durationHours < 1 || durationHours > 8760))) {
    return res.status(400).json({ error: "دلیل یا مدت بن معتبر نیست. بن موقت باید بین ۱ تا ۸۷۶۰ ساعت باشد." });
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const target = await client.query("SELECT id, username FROM users WHERE id = $1 FOR UPDATE", [id]);
    if (!target.rows[0]) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "کاربر پیدا نشد." });
    }
    const adminNames = new Set(String(process.env.SITE_ADMIN_USERNAMES || "")
      .split(",").map(value => value.trim().replace(/^@/, "").toLowerCase()).filter(Boolean));
    if (adminNames.has(String(target.rows[0].username).toLowerCase()) ||
        String(target.rows[0].id) === String(req.user.id)) {
      await client.query("ROLLBACK");
      return res.status(403).json({ error: "حساب مدیران یا حساب فعلی قابل بن‌کردن نیست." });
    }
    const expiresAt = durationHours === null ? null : new Date(Date.now() + durationHours * 60 * 60 * 1000);
    await client.query(
      "UPDATE users SET is_banned = TRUE, ban_reason = $1, ban_expires_at = $2 WHERE id = $3",
      [reason, expiresAt, id]
    );
    await client.query(
      "INSERT INTO admin_ban_history (admin_user_id, target_user_id, action, reason, expires_at) VALUES ($1, $2, 'banned', $3, $4)",
      [req.user.id, id, reason, expiresAt]
    );
    await audit(req, "user_banned", "user", id, reason, { expiresAt, durationHours }, client);
    await client.query("COMMIT");
    disconnectUserSockets(req, id);
    return res.json({ message: durationHours === null ? "بن دائم ثبت شد." : "بن زمان‌دار ثبت شد.", expiresAt });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    return next(error);
  } finally {
    client.release();
  }
});

router.delete("/users/:id/ban", async (req, res, next) => {
  const id = parseId(req.params.id);
  const reason = String(req.body?.reason || "رفع بن توسط مدیر").trim().slice(0, 500);
  if (!id) return res.status(400).json({ error: "شناسه کاربر معتبر نیست." });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const updated = await client.query(
      "UPDATE users SET is_banned = FALSE, ban_reason = NULL, ban_expires_at = NULL WHERE id = $1 RETURNING id",
      [id]
    );
    if (!updated.rowCount) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "کاربر پیدا نشد." });
    }
    await client.query(
      "INSERT INTO admin_ban_history (admin_user_id, target_user_id, action, reason) VALUES ($1, $2, 'unbanned', $3)",
      [req.user.id, id, reason]
    );
    await audit(req, "user_unbanned", "user", id, reason, {}, client);
    await client.query("COMMIT");
    return res.json({ message: "بن کاربر برداشته شد." });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    return next(error);
  } finally {
    client.release();
  }
});

// User reports.
router.get("/reports", async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT r.id, r.reason, r.details, COALESCE(r.admin_status, 'pending') AS status, r.admin_review_note, r.created_at,
              reporter.username AS reporter_username,
              target.id AS reported_user_id, target.username AS reported_username
       FROM user_reports r
       LEFT JOIN users reporter ON reporter.id = r.reporter_id
       LEFT JOIN users target ON target.id = r.reported_id
       WHERE ($1 = 'all' OR COALESCE(r.admin_status, 'pending') = $1)
       ORDER BY CASE COALESCE(r.admin_status, 'pending') WHEN 'pending' THEN 0 WHEN 'reviewing' THEN 1 ELSE 2 END,
                r.created_at DESC
       LIMIT 100`,
      [String(req.query.status || "pending")]
    );
    return res.json({ reports: result.rows });
  } catch (error) {
    return next(error);
  }
});

router.patch("/reports/:id", async (req, res, next) => {
  const id = parseId(req.params.id);
  const status = String(req.body?.status || "");
  const reason = String(req.body?.reason || "").trim().slice(0, 500);
  if (!id || !["reviewing", "resolved", "rejected"].includes(status)) {
    return res.status(400).json({ error: "وضعیت گزارش معتبر نیست." });
  }
  try {
    const result = await pool.query(
      "UPDATE user_reports SET admin_status = $1, admin_review_note = $2 WHERE id = $3 RETURNING id, admin_status AS status",
      [status, reason, id]
    );
    if (!result.rowCount) return res.status(404).json({ error: "گزارش پیدا نشد." });
    await audit(req, "report_status_changed", "report", id, reason, { status });
    return res.json({ report: result.rows[0], message: "وضعیت گزارش ذخیره شد." });
  } catch (error) {
    return next(error);
  }
});

// News editor: HTTPS image links are stored as metadata; no untrusted HTML is rendered.
router.get("/news", async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT n.id, n.title, n.body, n.image_url, n.created_at,
              u.username AS author_username, u.display_name AS author_name
       FROM news_posts n LEFT JOIN users u ON u.id = n.author_id
       ORDER BY n.created_at DESC LIMIT 100`
    );
    return res.json({ posts: result.rows });
  } catch (error) {
    return next(error);
  }
});

router.post("/news", async (req, res, next) => {
  const title = String(req.body?.title || "").trim();
  const body = String(req.body?.body || "").trim();
  const imageUrlInput = String(req.body?.imageUrl || "").trim();
  const imageUrl = imageUrlInput ? isHttpsUrl(imageUrlInput) : null;
  if (title.length < 3 || title.length > 120 || body.length < 5 || body.length > 5000 ||
      (imageUrlInput && !imageUrl)) {
    return res.status(400).json({ error: "عنوان، متن یا پیوند تصویر معتبر نیست. تصویر باید HTTPS باشد." });
  }
  try {
    const result = await pool.query(
      `INSERT INTO news_posts (author_id, title, body, image_url)
       VALUES ($1, $2, $3, $4) RETURNING id, title, body, image_url, created_at`,
      [req.user.id, title, body, imageUrl]
    );
    await audit(req, "news_created", "news", result.rows[0].id, null, { title });
    return res.status(201).json({ post: result.rows[0], message: "خبر منتشر شد." });
  } catch (error) {
    return next(error);
  }
});

router.patch("/news/:id", async (req, res, next) => {
  const id = parseId(req.params.id);
  const title = String(req.body?.title || "").trim();
  const body = String(req.body?.body || "").trim();
  const imageUrlInput = String(req.body?.imageUrl || "").trim();
  const imageUrl = imageUrlInput ? isHttpsUrl(imageUrlInput) : null;
  if (!id || title.length < 3 || title.length > 120 || body.length < 5 ||
      body.length > 5000 || (imageUrlInput && !imageUrl)) {
    return res.status(400).json({ error: "اطلاعات ویرایش خبر معتبر نیست." });
  }
  try {
    const result = await pool.query(
      `UPDATE news_posts SET title = $1, body = $2, image_url = $3
       WHERE id = $4 RETURNING id, title, body, image_url, created_at`,
      [title, body, imageUrl, id]
    );
    if (!result.rowCount) return res.status(404).json({ error: "خبر پیدا نشد." });
    await audit(req, "news_updated", "news", id, null, { title });
    return res.json({ post: result.rows[0], message: "خبر ویرایش شد." });
  } catch (error) {
    return next(error);
  }
});

router.delete("/news/:id", async (req, res, next) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: "شناسه خبر معتبر نیست." });
  try {
    const result = await pool.query("DELETE FROM news_posts WHERE id = $1 RETURNING id, title", [id]);
    if (!result.rowCount) return res.status(404).json({ error: "خبر پیدا نشد." });
    await audit(req, "news_deleted", "news", id, null, { title: result.rows[0].title });
    return res.json({ message: "خبر حذف شد." });
  } catch (error) {
    return next(error);
  }
});

router.post("/announcements", async (req, res, next) => {
  const title = String(req.body?.title || "").trim();
  const body = String(req.body?.body || "").trim();
  if (title.length < 3 || title.length > 120 || body.length < 3 || body.length > 1000) {
    return res.status(400).json({ error: "عنوان یا متن اطلاعیه معتبر نیست." });
  }
  try {
    const result = await pool.query(
      `INSERT INTO notifications (user_id, type, title, body, data)
       SELECT id, 'site_announcement', $1, $2, '{}'::jsonb
       FROM users WHERE is_banned = FALSE`,
      [title, body]
    );
    await audit(req, "site_announcement_sent", "site", null, null, { title, recipientCount: result.rowCount });
    return res.json({ message: "اطلاعیه برای همه کاربران مجاز ارسال شد.", recipientCount: result.rowCount });
  } catch (error) {
    return next(error);
  }
});

// Clan directory and moderation.
router.get("/clubs", async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT c.id, c.name, c.slug, c.description, c.visibility, c.owner_id,
              owner.username AS owner_username,
              COUNT(cm.user_id)::INTEGER AS member_count, c.created_at
       FROM clubs c
       LEFT JOIN users owner ON owner.id = c.owner_id
       LEFT JOIN club_members cm ON cm.club_id = c.id
       GROUP BY c.id, owner.username
       ORDER BY c.created_at DESC LIMIT 100`
    );
    return res.json({ clubs: result.rows });
  } catch (error) {
    return next(error);
  }
});

router.get("/clubs/:id/members", async (req, res, next) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: "شناسه کلن معتبر نیست." });
  try {
    const result = await pool.query(
      `SELECT cm.user_id, cm.role, cm.joined_at, u.username, u.display_name, u.rating
       FROM club_members cm JOIN users u ON u.id = cm.user_id
       WHERE cm.club_id = $1
       ORDER BY CASE cm.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END, cm.joined_at`,
      [id]
    );
    return res.json({ members: result.rows });
  } catch (error) {
    return next(error);
  }
});

router.patch("/clubs/:id/leader", async (req, res, next) => {
  const id = parseId(req.params.id);
  const userId = parseId(req.body?.userId);
  if (!id || !userId) return res.status(400).json({ error: "کلن یا کاربر انتخاب‌شده معتبر نیست." });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const club = await client.query("SELECT id, name, owner_id FROM clubs WHERE id = $1 FOR UPDATE", [id]);
    if (!club.rows[0]) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "کلن پیدا نشد." });
    }
    const member = await client.query(
      "SELECT user_id FROM club_members WHERE club_id = $1 AND user_id = $2 FOR UPDATE",
      [id, userId]
    );
    if (!member.rows[0]) {
      await client.query("ROLLBACK");
      return res.status(400).json({ error: "رهبر جدید باید عضو همین کلن باشد." });
    }
    const oldOwnerId = club.rows[0].owner_id;
    await client.query("UPDATE club_members SET role = 'member' WHERE club_id = $1 AND user_id = $2", [id, oldOwnerId]);
    await client.query("UPDATE club_members SET role = 'owner' WHERE club_id = $1 AND user_id = $2", [id, userId]);
    await client.query("UPDATE clubs SET owner_id = $1 WHERE id = $2", [userId, id]);
    await client.query("COMMIT");
    await audit(req, "club_leader_changed", "club", id, null, { oldOwnerId, newOwnerId: userId });
    return res.json({ message: "رهبر کلن تغییر کرد." });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    return next(error);
  } finally {
    client.release();
  }
});

router.delete("/clubs/:id/members/:userId", async (req, res, next) => {
  const id = parseId(req.params.id);
  const userId = parseId(req.params.userId);
  const reason = String(req.body?.reason || "").trim().slice(0, 500);
  if (!id || !userId) return res.status(400).json({ error: "شناسه کلن یا عضو معتبر نیست." });
  try {
    const owner = await pool.query("SELECT owner_id FROM clubs WHERE id = $1", [id]);
    if (!owner.rows[0]) return res.status(404).json({ error: "کلن پیدا نشد." });
    if (String(owner.rows[0].owner_id) === String(userId)) {
      return res.status(409).json({ error: "برای حذف رهبر، ابتدا رهبر جدید تعیین کن." });
    }
    const result = await pool.query("DELETE FROM club_members WHERE club_id = $1 AND user_id = $2 RETURNING user_id", [id, userId]);
    if (!result.rowCount) return res.status(404).json({ error: "عضو در این کلن پیدا نشد." });
    await audit(req, "club_member_removed", "club", id, reason, { userId });
    return res.json({ message: "عضو از کلن حذف شد." });
  } catch (error) {
    return next(error);
  }
});

router.delete("/clubs/:id", async (req, res, next) => {
  const id = parseId(req.params.id);
  const confirmName = String(req.body?.confirmName || "").trim();
  if (!id) return res.status(400).json({ error: "شناسه کلن معتبر نیست." });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const club = await client.query("SELECT id, name FROM clubs WHERE id = $1 FOR UPDATE", [id]);
    if (!club.rows[0]) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "کلن پیدا نشد." });
    }
    if (confirmName !== club.rows[0].name) {
      await client.query("ROLLBACK");
      return res.status(400).json({ error: "برای تأیید حذف، نام دقیق کلن را وارد کن." });
    }
    await client.query("DELETE FROM club_messages WHERE club_id = $1", [id]);
    await client.query("DELETE FROM club_join_requests WHERE club_id = $1", [id]);
    await client.query("DELETE FROM club_members WHERE club_id = $1", [id]);
    await client.query("DELETE FROM clubs WHERE id = $1", [id]);
    await client.query("COMMIT");
    await audit(req, "club_deleted", "club", id, "تأیید با نام کلن", { name: club.rows[0].name });
    return res.json({ message: "کلن حذف شد." });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    return next(error);
  } finally {
    client.release();
  }
});

// Only @mannan may create the official Atomic Cup. All cups are free in this release.
router.post("/tournaments/atomic-cup", async (req, res, next) => {
  if (String(req.user.username || "").toLowerCase() !== "mannan") {
    return res.status(403).json({ error: "ساخت جام اتمیک فقط برای @mannan مجاز است." });
  }
  const name = String(req.body?.name || "جام اتمیک").trim().slice(0, 60) || "جام اتمیک";
  const description = String(req.body?.description || "").trim().slice(0, 300);
  const timeControl = String(req.body?.timeControl || "10+0");
  const maxPlayers = Number(req.body?.maxPlayers || 8);
  const format = String(req.body?.format || "round_robin");
  const scheduledAt = req.body?.scheduledAt ? new Date(req.body.scheduledAt) : null;
  const allowedTimes = new Set(["3+0", "3+2", "5+0", "5+3", "10+0", "10+5", "15+10", "30+0"]);
  if (!allowedTimes.has(timeControl) || !Number.isInteger(maxPlayers) || maxPlayers < 2 ||
      maxPlayers > 12 || !["round_robin", "single_elimination", "groups"].includes(format) ||
      (scheduledAt && (!Number.isFinite(scheduledAt.getTime()) || scheduledAt <= new Date() ||
        scheduledAt > new Date(Date.now() + 365 * 24 * 60 * 60 * 1000)))) {
    return res.status(400).json({ error: "زمان، ظرفیت، قالب یا تاریخ شروع جام معتبر نیست." });
  }
  try {
    const result = await pool.query(
      `INSERT INTO tournaments
        (name, description, owner_id, time_control, max_players, format,
         is_private, invite_code, demo_entry_amount, entry_amount, prize_amount,
         prize_description, payments_enabled, category, scheduled_at)
       VALUES ($1, $2, $3, $4, $5, $6, FALSE, NULL, 0, 0, 0, '', FALSE, 'competition', $7)
       RETURNING id, name, description, status, time_control, max_players,
                 format, category, scheduled_at, created_at`,
      [name, description || null, req.user.id, timeControl, maxPlayers, format, scheduledAt]
    );
    await pool.query(
      "INSERT INTO tournament_players (tournament_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING",
      [result.rows[0].id, req.user.id]
    );
    await audit(req, "atomic_cup_created", "tournament", result.rows[0].id, null,
      { name, maxPlayers, timeControl, scheduledAt });
    return res.status(201).json({ tournament: result.rows[0], message: "جام اتمیک ساخته شد." });
  } catch (error) {
    return next(error);
  }
});

router.get("/tournaments", async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT t.id, t.name, t.description, t.status, t.category, t.time_control,
              t.max_players, t.scheduled_at, t.created_at, t.owner_id,
              u.username AS owner_username,
              COUNT(tp.user_id)::INTEGER AS participant_count
       FROM tournaments t JOIN users u ON u.id = t.owner_id
       LEFT JOIN tournament_players tp ON tp.tournament_id = t.id
       GROUP BY t.id, u.username
       ORDER BY t.created_at DESC LIMIT 100`
    );
    return res.json({ tournaments: result.rows });
  } catch (error) {
    return next(error);
  }
});

router.patch("/tournaments/:id/status", async (req, res, next) => {
  const id = parseId(req.params.id);
  const action = String(req.body?.action || "");
  const reason = String(req.body?.reason || "").trim().slice(0, 500);
  if (!id || action !== "stop") {
    return res.status(400).json({ error: "عملیات جام معتبر نیست." });
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const tournament = await client.query(
      "SELECT id, name, status FROM tournaments WHERE id = $1 FOR UPDATE", [id]
    );
    if (!tournament.rows[0] || !["registration", "in_progress"].includes(tournament.rows[0].status)) {
      await client.query("ROLLBACK");
      return res.status(409).json({ error: "این جام پیدا نشد یا قابل توقف نیست." });
    }
    const matches = await client.query(
      "SELECT room_id FROM tournament_matches WHERE tournament_id = $1 AND status = 'pending' FOR UPDATE",
      [id]
    );
    const roomIds = matches.rows.map(row => row.room_id);
    if (roomIds.length) {
      await client.query(
        "UPDATE games SET status = 'finished', result = 'abandoned', ended_at = NOW() WHERE room_id = ANY($1::bigint[]) AND status = 'playing'",
        [roomIds]
      );
      await client.query(
        "UPDATE rooms SET status = 'finished' WHERE id = ANY($1::bigint[]) AND status IN ('waiting', 'playing')",
        [roomIds]
      );
      await client.query(
        "UPDATE tournament_matches SET status = 'finished', result = 'abandoned', winner_id = NULL, finished_at = NOW() WHERE tournament_id = $1 AND status = 'pending'",
        [id]
      );
    }
    await client.query(
      "UPDATE tournaments SET status = 'cancelled', completed_at = NOW() WHERE id = $1",
      [id]
    );
    await audit(req, "tournament_stopped", "tournament", id, reason || "توقف توسط مدیر", {
      name: tournament.rows[0].name, stoppedMatches: roomIds.length
    }, client);
    await client.query("COMMIT");
    return res.json({ message: "جام متوقف شد و مسابقات باز آن پایان یافتند." });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    return next(error);
  } finally {
    client.release();
  }
});

router.post("/tournaments/:id/players", async (req, res, next) => {
  const id = parseId(req.params.id);
  const username = String(req.body?.username || "").trim();
  if (!id || !/^[a-zA-Z0-9_]{3,30}$/.test(username)) {
    return res.status(400).json({ error: "شناسه جام یا نام کاربری معتبر نیست." });
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const tournament = await client.query("SELECT id, status, max_players FROM tournaments WHERE id = $1 FOR UPDATE", [id]);
    if (!tournament.rows[0] || tournament.rows[0].status !== "registration") {
      await client.query("ROLLBACK");
      return res.status(409).json({ error: "ثبت‌نام این جام باز نیست." });
    }
    const user = await client.query("SELECT id FROM users WHERE LOWER(username) = LOWER($1) AND is_banned = FALSE", [username]);
    if (!user.rows[0]) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "کاربر پیدا نشد یا بن است." });
    }
    const count = await client.query("SELECT COUNT(*)::INTEGER AS count FROM tournament_players WHERE tournament_id = $1", [id]);
    if (count.rows[0].count >= tournament.rows[0].max_players) {
      await client.query("ROLLBACK");
      return res.status(409).json({ error: "ظرفیت جام تکمیل است." });
    }
    await client.query("INSERT INTO tournament_players (tournament_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING", [id, user.rows[0].id]);
    await client.query("COMMIT");
    await audit(req, "tournament_player_added", "tournament", id, null, { userId: user.rows[0].id });
    return res.json({ message: "بازیکن به جام اضافه شد." });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    return next(error);
  } finally {
    client.release();
  }
});

router.delete("/tournaments/:id/players/:userId", async (req, res, next) => {
  const id = parseId(req.params.id);
  const userId = parseId(req.params.userId);
  if (!id || !userId) return res.status(400).json({ error: "شناسه معتبر نیست." });
  try {
    const tournament = await pool.query("SELECT status, owner_id FROM tournaments WHERE id = $1", [id]);
    if (!tournament.rows[0] || tournament.rows[0].status !== "registration") {
      return res.status(409).json({ error: "پس از شروع جام، فهرست شرکت‌کنندگان قابل تغییر نیست." });
    }
    if (String(tournament.rows[0].owner_id) === String(userId)) {
      return res.status(400).json({ error: "سازنده جام را نمی‌توان از شرکت‌کنندگان حذف کرد." });
    }
    const result = await pool.query("DELETE FROM tournament_players WHERE tournament_id = $1 AND user_id = $2 RETURNING user_id", [id, userId]);
    if (!result.rowCount) return res.status(404).json({ error: "شرکت‌کننده پیدا نشد." });
    await audit(req, "tournament_player_removed", "tournament", id, null, { userId });
    return res.json({ message: "شرکت‌کننده حذف شد." });
  } catch (error) {
    return next(error);
  }
});

router.patch("/tournaments/:id/matches/:matchId/result", async (req, res, next) => {
  const tournamentId = parseId(req.params.id);
  const matchId = parseId(req.params.matchId);
  const resultValue = String(req.body?.result || "");
  const reason = String(req.body?.reason || "").trim().slice(0, 500);
  if (!tournamentId || !matchId || !["white_win", "black_win", "draw"].includes(resultValue) || reason.length < 3) {
    return res.status(400).json({ error: "نتیجه یا دلیل اصلاح نتیجه معتبر نیست." });
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const matchResult = await client.query(
      "SELECT m.id, m.room_id, m.status, m.white_player_id, m.black_player_id, m.round_number, t.format " +
      "FROM tournament_matches m JOIN tournaments t ON t.id = m.tournament_id " +
      "WHERE m.id = $1 AND m.tournament_id = $2 FOR UPDATE OF m, t",
      [matchId, tournamentId]
    );
    const match = matchResult.rows[0];
    if (!match) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "مسابقه پیدا نشد." });
    }

    const winnerId = resultValue === "white_win" ? match.white_player_id
      : resultValue === "black_win" ? match.black_player_id : null;

    if (match.status === "finished") {
      if (match.format === "single_elimination") {
        const laterRound = await client.query(
          "SELECT 1 FROM tournament_matches WHERE tournament_id = $1 AND round_number > $2 LIMIT 1",
          [tournamentId, match.round_number]
        );
        if (laterRound.rowCount) {
          await client.query("ROLLBACK");
          return res.status(409).json({
            error: "این نتیجه در دور قبلی ثبت شده و دور بعدی ساخته شده است؛ برای جلوگیری از ناسازگاری جدول، اصلاح آن از این بخش مجاز نیست."
          });
        }
      }
      await client.query(
        "UPDATE tournament_matches SET result = $1, winner_id = $2, finished_at = NOW() WHERE id = $3",
        [resultValue, winnerId, matchId]
      );
      await client.query(
        "UPDATE games SET result = $1 WHERE room_id = $2 AND status = 'finished'",
        [resultValue, match.room_id]
      );
    } else {
      await client.query(
        "UPDATE games SET status = 'finished', result = $1, ended_at = NOW() WHERE room_id = $2 AND status = 'playing'",
        [resultValue, match.room_id]
      );
      await client.query(
        "UPDATE rooms SET status = 'finished' WHERE id = $1 AND status IN ('waiting', 'playing')",
        [match.room_id]
      );
      await completeTournamentMatch(client, match.room_id, resultValue);
    }

    await audit(req, "tournament_result_changed", "tournament", tournamentId, reason,
      { matchId, result: resultValue, previousStatus: match.status }, client);
    await client.query("COMMIT");
    return res.json({ message: "نتیجه مسابقه ذخیره شد.", result: resultValue });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    return next(error);
  } finally {
    client.release();
  }
});

router.get("/rankings/players", async (req, res, next) => {
  const key = String(req.query.key || "global");
  if (!["global", "seasonal"].includes(key)) {
    return res.status(400).json({ error: "بخش رتبه‌بندی معتبر نیست." });
  }
  try {
    if (key === "global") {
      const result = await pool.query(
        `SELECT u.id, u.username, u.display_name, u.rating,
                u.games_played, u.games_won, u.games_lost, u.games_drawn
         FROM users u
         WHERE u.is_banned = FALSE
           AND NOT EXISTS (
             SELECT 1 FROM ranking_exclusions x
             WHERE x.ranking_key = 'global' AND x.user_id = u.id
           )
         ORDER BY u.rating DESC, u.games_won DESC, u.username
         LIMIT 100`
      );
      return res.json({ key, players: result.rows });
    }

    const now = new Date();
    const seasonKey = String(now.getUTCFullYear()) + "-Q" +
      String(Math.floor(now.getUTCMonth() / 3) + 1);
    const result = await pool.query(
      `WITH player_results AS (
         SELECT tm.white_player_id AS user_id,
                CASE WHEN tm.result = 'white_win' THEN 'win'
                     WHEN tm.result = 'draw' THEN 'draw' ELSE 'loss' END AS outcome
         FROM tournament_matches tm
         JOIN tournaments t ON t.id = tm.tournament_id
         WHERE t.category = 'league' AND t.season_key = $1 AND tm.status = 'finished'
         UNION ALL
         SELECT tm.black_player_id AS user_id,
                CASE WHEN tm.result = 'black_win' THEN 'win'
                     WHEN tm.result = 'draw' THEN 'draw' ELSE 'loss' END AS outcome
         FROM tournament_matches tm
         JOIN tournaments t ON t.id = tm.tournament_id
         WHERE t.category = 'league' AND t.season_key = $1 AND tm.status = 'finished'
       )
       SELECT u.id, u.username, u.display_name, u.rating,
              COUNT(*)::INTEGER AS played,
              SUM(CASE WHEN p.outcome = 'win' THEN 3 WHEN p.outcome = 'draw' THEN 1 ELSE 0 END)::INTEGER AS points,
              SUM(CASE WHEN p.outcome = 'win' THEN 1 ELSE 0 END)::INTEGER AS wins,
              SUM(CASE WHEN p.outcome = 'draw' THEN 1 ELSE 0 END)::INTEGER AS draws
       FROM player_results p
       JOIN users u ON u.id = p.user_id AND u.is_banned = FALSE
       WHERE NOT EXISTS (
         SELECT 1 FROM ranking_exclusions x
         WHERE x.ranking_key = 'seasonal' AND x.user_id = u.id
       )
       GROUP BY u.id
       ORDER BY points DESC, wins DESC, rating DESC, u.username
       LIMIT 100`,
      [seasonKey]
    );
    return res.json({ key, seasonKey, players: result.rows });
  } catch (error) {
    return next(error);
  }
});

// Ranking changes are retained even after a player is restored.
router.get("/rankings/history", async (req, res, next) => {
  const key = String(req.query.key || "global");
  if (!["global", "seasonal"].includes(key)) {
    return res.status(400).json({ error: "بخش رتبه‌بندی معتبر نیست." });
  }
  try {
    const result = await pool.query(
      `SELECT a.action, a.target_id, a.reason, a.details, a.created_at,
              u.username AS admin_username
       FROM admin_audit_log a
       LEFT JOIN users u ON u.id = a.admin_user_id
       WHERE a.target_type = 'ranking' AND a.target_id = $1
         AND a.action IN ('ranking_player_excluded', 'ranking_player_restored')
       ORDER BY a.created_at DESC LIMIT 100`, [key]
    );
    return res.json({ history: result.rows });
  } catch (error) {
    return next(error);
  }
});

// Ranking exclusions are scoped per leaderboard; removing from one does not affect the others.
router.get("/rankings/exclusions", async (req, res, next) => {
  const key = String(req.query.key || "global");
  if (!["global", "seasonal"].includes(key)) return res.status(400).json({ error: "بخش رتبه‌بندی معتبر نیست." });
  try {
    const result = await pool.query(
      `SELECT x.ranking_key, x.user_id, x.reason, x.created_at, u.username, u.display_name,
              a.username AS admin_username
       FROM ranking_exclusions x
       JOIN users u ON u.id = x.user_id
       LEFT JOIN users a ON a.id = x.created_by
       WHERE x.ranking_key = $1 ORDER BY x.created_at DESC`, [key]
    );
    return res.json({ exclusions: result.rows });
  } catch (error) {
    return next(error);
  }
});

router.post("/rankings/exclusions", async (req, res, next) => {
  const key = String(req.body?.rankingKey || "");
  let userId = parseId(req.body?.userId);
  const username = String(req.body?.username || "").trim();
  const reason = String(req.body?.reason || "").trim().slice(0, 500);
  if (!["global", "seasonal"].includes(key) || (!userId && !/^[a-zA-Z0-9_]{3,30}$/.test(username)) || reason.length < 3) {
    return res.status(400).json({ error: "بخش، بازیکن یا دلیل حذف معتبر نیست." });
  }
  try {
    if (!userId && username) {
      const found = await pool.query("SELECT id FROM users WHERE LOWER(username) = LOWER($1) LIMIT 1", [username]);
      userId = found.rows[0]?.id ? String(found.rows[0].id) : null;
    }
    if (!userId) return res.status(404).json({ error: "بازیکن پیدا نشد." });
    const result = await pool.query(
      `INSERT INTO ranking_exclusions (ranking_key, user_id, reason, created_by)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (ranking_key, user_id) DO UPDATE
         SET reason = EXCLUDED.reason, created_by = EXCLUDED.created_by, created_at = NOW()
       RETURNING ranking_key, user_id, reason, created_at`,
      [key, userId, reason, req.user.id]
    );
    await audit(req, "ranking_player_excluded", "ranking", key, reason, { userId });
    return res.json({ exclusion: result.rows[0], message: "بازیکن فقط از این بخش رتبه‌بندی حذف شد." });
  } catch (error) {
    return next(error);
  }
});

router.delete("/rankings/exclusions/:key/:userId", async (req, res, next) => {
  const key = String(req.params.key || "");
  const userId = parseId(req.params.userId);
  if (!["global", "seasonal"].includes(key) || !userId) {
    return res.status(400).json({ error: "بخش یا شناسه بازیکن معتبر نیست." });
  }
  try {
    const result = await pool.query(
      "DELETE FROM ranking_exclusions WHERE ranking_key = $1 AND user_id = $2 RETURNING user_id",
      [key, userId]
    );
    if (!result.rowCount) return res.status(404).json({ error: "حذف این بازیکن از رتبه‌بندی ثبت نشده بود." });
    await audit(req, "ranking_player_restored", "ranking", key, null, { userId });
    return res.json({ message: "بازیکن به همان بخش رتبه‌بندی بازگردانده شد." });
  } catch (error) {
    return next(error);
  }
});

router.get("/audit", async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT a.id, a.action, a.target_type, a.target_id, a.reason, a.details, a.created_at,
              u.username AS admin_username
       FROM admin_audit_log a LEFT JOIN users u ON u.id = a.admin_user_id
       ORDER BY a.created_at DESC LIMIT $1`,
      [safeLimit(req.query.limit, 100, 200)]
    );
    return res.json({ actions: result.rows });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
