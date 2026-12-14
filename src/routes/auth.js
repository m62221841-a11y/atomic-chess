
"use strict";

const express = require("express");
const bcrypt = require("bcryptjs");
const rateLimit = require("express-rate-limit");

const { pool } = require("../config/database");
const { requireAuth } = require("../middleware/auth");

const router = express.Router();

const usernamePattern = /^[a-zA-Z0-9_]{3,30}$/;
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: {
    error: "تعداد تلاش‌ها زیاد است. ۱۵ دقیقه دیگر دوباره امتحان کنید."
  }
});

function saveSession(req) {
  return new Promise((resolve, reject) => {
    req.session.save((error) => {
      if (error) return reject(error);
      resolve();
    });
  });
}

function regenerateSession(req) {
  return new Promise((resolve, reject) => {
    req.session.regenerate((error) => {
      if (error) return reject(error);
      resolve();
    });
  });
}

function destroySession(req) {
  return new Promise((resolve, reject) => {
    req.session.destroy((error) => {
      if (error) return reject(error);
      resolve();
    });
  });
}

function publicUser(user) {
  const {
    password_hash,
    is_banned,
    ...safeUser
  } = user;

  return safeUser;
}

// REGISTER
router.post("/register", authLimiter, async (req, res, next) => {
  try {
    const username = String(req.body?.username || "").trim();
    const displayName = String(
      req.body?.displayName || username
    ).trim();

    const email =
      String(req.body?.email || "").trim().toLowerCase() || null;

    const password = String(req.body?.password || "");

    if (!usernamePattern.test(username)) {
      return res.status(400).json({
        error:
          "نام کاربری باید ۳ تا ۳۰ کاراکتر و شامل حروف انگلیسی، عدد یا زیرخط باشد."
      });
    }

    if (displayName.length < 2 || displayName.length > 50) {
      return res.status(400).json({
        error: "نام نمایشی باید بین ۲ تا ۵۰ کاراکتر باشد."
      });
    }

    if (
      password.length < 10 ||
      password.length > 128 ||
      Buffer.byteLength(password, "utf8") > 72
    ) {
      return res.status(400).json({
        error:
          "رمز عبور باید حداقل ۱۰ کاراکتر داشته باشد و محدودیت طول مجاز را رعایت کند."
      });
    }

    if (
      email &&
      (email.length > 255 || !emailPattern.test(email))
    ) {
      return res.status(400).json({
        error: "آدرس ایمیل معتبر نیست."
      });
    }

    const passwordHash = await bcrypt.hash(password, 12);

    const result = await pool.query(
      `INSERT INTO users (
         username,
         display_name,
         email,
         password_hash
       )
       VALUES ($1, $2, $3, $4)
       RETURNING
         id,
         username,
         display_name,
         email,
         rating,
         games_played,
         games_won,
         games_lost,
         games_drawn,
         created_at`,
      [username, displayName, email, passwordHash]
    );

    const user = result.rows[0];

    await regenerateSession(req);

    req.session.userId = user.id;

    await saveSession(req);

    return res.status(201).json({
      message: "حساب کاربری با موفقیت ساخته شد.",
      user
    });
  } catch (error) {
    if (error.code === "23505") {
      return res.status(409).json({
        error: "این نام کاربری یا ایمیل قبلاً ثبت شده است."
      });
    }

    return next(error);
  }
});

// LOGIN
router.post("/login", authLimiter, async (req, res, next) => {
  try {
    const identifier = String(
      req.body?.identifier || ""
    ).trim();

    const password = String(req.body?.password || "");

    if (
      !identifier ||
      !password ||
      identifier.length > 255 ||
      password.length > 128
    ) {
      return res.status(400).json({
        error: "نام کاربری یا ایمیل و رمز عبور را وارد کنید."
      });
    }

    const result = await pool.query(
      `SELECT
         id,
         username,
         display_name,
         email,
         password_hash,
         rating,
         games_played,
         games_won,
         games_lost,
         games_drawn,
         is_verified,
         is_banned,
         created_at
       FROM users
       WHERE LOWER(username) = LOWER($1)
          OR LOWER(email) = LOWER($1)
       LIMIT 1`,
      [identifier]
    );

    const user = result.rows[0];

    if (!user || user.is_banned) {
      return res.status(401).json({
        error: "اطلاعات ورود صحیح نیست."
      });
    }

    const passwordMatches = await bcrypt.compare(
      password,
      user.password_hash
    );

    if (!passwordMatches) {
      return res.status(401).json({
        error: "اطلاعات ورود صحیح نیست."
      });
    }

    await regenerateSession(req);

    req.session.userId = user.id;

    await saveSession(req);

    return res.json({
      message: "با موفقیت وارد حساب شدید.",
      user: publicUser(user)
    });
  } catch (error) {
    return next(error);
  }
});

// CURRENT USER
router.get("/me", requireAuth, (req, res) => {
  res.set("Cache-Control", "no-store");

  return res.json({
    user: req.user
  });
});

// LOGOUT
router.post("/logout", async (req, res, next) => {
  try {
    if (req.session) {
      await destroySession(req);
    }

    res.clearCookie("atomic.sid", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax"
    });

    return res.json({
      message: "با موفقیت از حساب خارج شدید."
    });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
