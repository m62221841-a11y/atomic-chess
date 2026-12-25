
const { pool } = require("../config/database");

function getSiteAdminUsernames() {
  return new Set(
    String(process.env.SITE_ADMIN_USERNAMES || "")
      .split(",")
      .map((name) => name.trim().replace(/^@/, "").toLowerCase())
      .filter(Boolean)
  );
}

async function loadUser(req) {
  const userId = req.session?.userId;

  if (!userId) {
    return null;
  }

  const result = await pool.query(
    `SELECT
      id,
      username,
      display_name,
      email,
      avatar_url,
      rating,
      games_played,
      games_won,
      games_lost,
      games_drawn,
      experience_points,
      is_verified,
      is_banned,
      ban_reason,
      ban_expires_at,
      created_at
     FROM users
     WHERE id = $1
     LIMIT 1`,
    [userId]
  );

  const user = result.rows[0];

  if (!user) return null;

  if (user.is_banned && user.ban_expires_at &&
      new Date(user.ban_expires_at).getTime() <= Date.now()) {
    const expired = await pool.query(
      `UPDATE users
       SET is_banned = FALSE, ban_reason = NULL, ban_expires_at = NULL
       WHERE id = $1 AND is_banned = TRUE AND ban_expires_at <= NOW()
       RETURNING id`,
      [user.id]
    );
    if (expired.rowCount) {
      const reason = user.ban_reason || "پایان خودکار بن موقت";
      await pool.query(
        `INSERT INTO admin_ban_history
           (admin_user_id, target_user_id, action, reason, expires_at)
         VALUES (NULL, $1, 'expired', $2, $3)`,
        [user.id, reason, user.ban_expires_at]
      );
      await pool.query(
        `INSERT INTO admin_audit_log
           (admin_user_id, action, target_type, target_id, reason, details)
         VALUES (NULL, 'temporary_ban_expired', 'user', $1, $2, $3::jsonb)`,
        [String(user.id), reason, JSON.stringify({ expiresAt: user.ban_expires_at })]
      );
    }
    user.is_banned = false;
    user.ban_reason = null;
    user.ban_expires_at = null;
  }

  if (user.is_banned) {
    if (req.session) req.session.destroy(() => {});
    return null;
  }

  user.is_admin = getSiteAdminUsernames().has(
    String(user.username || "").toLowerCase()
  );

  return user;
}

async function requireAuth(req, res, next) {
  try {
    const user = await loadUser(req);

    if (!user) {
      return res.status(401).json({
        error: "برای دسترسی به این بخش ابتدا وارد حساب کاربری خود شوید."
      });
    }

    req.user = user;
    next();
  } catch (error) {
    next(error);
  }
}

async function requireAdmin(req, res, next) {
  try {
    const user = await loadUser(req);

    if (!user) {
      return res.status(401).json({
        error: "برای دسترسی به این بخش ابتدا وارد حساب کاربری خود شوید."
      });
    }

    if (!user.is_admin) {
      return res.status(403).json({
        error: "دسترسی مدیر سایت لازم است."
      });
    }

    req.user = user;
    return next();
  } catch (error) {
    return next(error);
  }
}

async function optionalAuth(req, res, next) {
  try {
    req.user = await loadUser(req);
    next();
  } catch (error) {
    next(error);
  }
}

module.exports = {
  requireAuth,
  requireAdmin,
  optionalAuth
};
