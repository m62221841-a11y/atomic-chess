"use strict";

const express = require("express");
const { pool } = require("../config/database");
const { requireAdmin } = require("../middleware/auth");

const router = express.Router();
router.use(requireAdmin);

function parseId(value) {
  const id = String(value || "");
  return /^\d{1,18}$/.test(id) ? id : null;
}

router.get("/summary", async (req, res, next) => {
  try {
    const [users, reports, games, tournaments] = await Promise.all([
      pool.query("SELECT COUNT(*)::INTEGER AS total, COUNT(*) FILTER (WHERE is_banned = FALSE)::INTEGER AS active FROM users"),
      pool.query("SELECT COUNT(*)::INTEGER AS pending FROM user_reports WHERE status = 'pending'"),
      pool.query("SELECT COUNT(*)::INTEGER AS active FROM games WHERE status = 'playing'"),
      pool.query("SELECT COUNT(*)::INTEGER AS active FROM tournaments WHERE status = 'in_progress'")
    ]);
    return res.json({
      users: users.rows[0],
      reports: reports.rows[0],
      games: games.rows[0],
      tournaments: tournaments.rows[0]
    });
  } catch (error) {
    return next(error);
  }
});

router.get("/reports", async (req, res, next) => {
  const status = String(req.query.status || "pending");
  if (!["pending", "reviewing", "resolved", "rejected", "all"].includes(status)) {
    return res.status(400).json({ error: "وضعیت گزارش معتبر نیست." });
  }
  try {
    const result = await pool.query(
      \`SELECT
         r.id, r.reason, r.details, r.status, r.created_at,
         reporter.username AS reporter_username,
         target.id AS reported_user_id,
         target.username AS reported_username,
         target.is_banned AS reported_user_banned
       FROM user_reports r
       LEFT JOIN users reporter ON reporter.id = r.reporter_id
       LEFT JOIN users target ON target.id = r.reported_user_id
       WHERE ($1 = 'all' OR r.status = $1)
       ORDER BY
         CASE r.status WHEN 'pending' THEN 0 WHEN 'reviewing' THEN 1 ELSE 2 END,
         r.created_at DESC
       LIMIT 100\`,
      [status]
    );
    return res.json({ reports: result.rows });
  } catch (error) {
    return next(error);
  }
});

router.patch("/reports/:id", async (req, res, next) => {
  const id = parseId(req.params.id);
  const status = String(req.body?.status || "");
  if (!id || !["reviewing", "resolved", "rejected"].includes(status)) {
    return res.status(400).json({ error: "شناسه یا وضعیت گزارش معتبر نیست." });
  }
  try {
    const result = await pool.query(
      \`UPDATE user_reports
       SET status = $1
       WHERE id = $2
       RETURNING id, reporter_id\`,
      [status, id]
    );
    const report = result.rows[0];
    if (!report) return res.status(404).json({ error: "گزارش پیدا نشد." });
    if (report.reporter_id) {
      await pool.query(
        \`INSERT INTO notifications (user_id, type, title, body, link)
         VALUES ($1, 'report_status', 'وضعیت گزارش شما تغییر کرد', $2, '#notifications')\`,
        [report.reporter_id, \`گزارش شماره \${id}: \${status}\`]
      );
    }
    return res.json({ message: "وضعیت گزارش به‌روزرسانی شد." });
  } catch (error) {
    return next(error);
  }
});

router.patch("/users/:id/ban", async (req, res, next) => {
  const id = parseId(req.params.id);
  if (!id || typeof req.body?.banned !== "boolean") {
    return res.status(400).json({ error: "اطلاعات محدودسازی حساب معتبر نیست." });
  }
  if (String(id) === String(req.user.id)) {
    return res.status(400).json({ error: "مدیر نمی‌تواند حساب خودش را از این بخش محدود کند." });
  }
  try {
    const result = await pool.query(
      \`UPDATE users
       SET is_banned = $1
       WHERE id = $2 AND is_admin = FALSE
       RETURNING id, username, is_banned\`,
      [req.body.banned, id]
    );
    const user = result.rows[0];
    if (!user) return res.status(404).json({ error: "حساب کاربر پیدا نشد یا قابل تغییر نیست." });

    if (req.body.banned) {
      await pool.query(
        "DELETE FROM user_sessions WHERE sess->>'userId' = $1",
        [String(id)]
      );
      const io = req.app.get("io");
      if (io) io.in(\`user:\${id}\`).disconnectSockets(true);
    }
    return res.json({
      message: req.body.banned ? "حساب کاربر محدود شد." : "محدودیت حساب برداشته شد.",
      user
    });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
