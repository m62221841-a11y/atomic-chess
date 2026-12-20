
const { pool } = require("../config/database");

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
      is_verified,
      is_banned,
      is_admin,
      created_at
     FROM users
     WHERE id = $1
     LIMIT 1`,
    [userId]
  );

  const user = result.rows[0];

  if (!user || user.is_banned) {
    if (req.session) {
      req.session.destroy(() => {});
    }

    return null;
  }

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
        error: "برای دسترسی ابتدا وارد حساب شوید."
      });
    }
    req.user = user;
    if (user.is_admin !== true) {
      return res.status(403).json({
        error: "دسترسی مدیر برای این حساب فعال نیست."
      });
    }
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
