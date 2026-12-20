
"use strict";

const express = require("express");
const bcrypt = require("bcryptjs");
const rateLimit = require("express-rate-limit");

const { pool } = require("../config/database");
const { requireAuth } = require("../middleware/auth");
const { createToken, hashToken } = require("../services/token");
const { isMailerConfigured, sendEmail } = require("../services/mailer");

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


function getPublicBaseUrl(req) {
  try {
    const configured = new URL(process.env.APP_URL || "http://localhost:3000");
    if (
      ["http:", "https:"].includes(configured.protocol) &&
      !["localhost", "127.0.0.1"].includes(configured.hostname)
    ) {
      return configured.origin;
    }
  } catch {
    // Fall back to the public request host below.
  }

  if (req?.get("host")) {
    return `${req.protocol}://${req.get("host")}`;
  }

  return "http://localhost:3000";
}

async function sendVerificationEmail(user, req) {
  if (!user?.id || !user?.email || !isMailerConfigured()) return false;

  const token = createToken();
  const tokenHash = hashToken(token);

  try {
    await pool.query(
      "DELETE FROM email_verification_tokens WHERE user_id = $1",
      [user.id]
    );

    await pool.query(
      `INSERT INTO email_verification_tokens (user_id, token_hash, expires_at)
       VALUES ($1, $2, NOW() + INTERVAL '24 hours')`,
      [user.id, tokenHash]
    );

    const link = `${getPublicBaseUrl(req)}/api/auth/verify-email?token=${encodeURIComponent(token)}`;

    await sendEmail({
      to: user.email,
      subject: "تأیید آدرس ایمیل Atomic Chess",
      text: `سلام ${user.display_name || user.username}،\nبرای تأیید ایمیل خود این پیوند را باز کنید:\n${link}\nاین پیوند تا ۲۴ ساعت معتبر است.`
    });

    return true;
  } catch (error) {
    await pool.query(
      "DELETE FROM email_verification_tokens WHERE user_id = $1",
      [user.id]
    ).catch(() => {});
    console.error("Verification email could not be sent:", error.message);
    return false;
  }
}

async function sendPasswordResetEmail(user, req) {
  if (!user?.id || !user?.email || !isMailerConfigured()) return false;

  const token = createToken();
  const tokenHash = hashToken(token);

  try {
    await pool.query(
      "DELETE FROM password_reset_tokens WHERE user_id = $1",
      [user.id]
    );

    await pool.query(
      `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)
       VALUES ($1, $2, NOW() + INTERVAL '1 hour')`,
      [user.id, tokenHash]
    );

    const link = `${getPublicBaseUrl(req)}/?reset=${encodeURIComponent(token)}`;

    await sendEmail({
      to: user.email,
      subject: "بازیابی رمز عبور Atomic Chess",
      text: `سلام ${user.display_name || user.username}،\nبرای انتخاب رمز عبور جدید این پیوند را باز کنید:\n${link}\nاین پیوند فقط تا یک ساعت معتبر است. اگر این درخواست را شما نفرستاده‌اید، این پیام را نادیده بگیرید.`
    });

    return true;
  } catch (error) {
    await pool.query(
      "DELETE FROM password_reset_tokens WHERE user_id = $1",
      [user.id]
    ).catch(() => {});
    console.error("Password reset email could not be sent:", error.message);
    return false;
  }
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
         is_verified,
         is_admin,
         created_at`,
      [username, displayName, email, passwordHash]
    );

    const user = result.rows[0];
    const verificationEmailSent = await sendVerificationEmail(user, req);

    await regenerateSession(req);

    req.session.userId = user.id;

    await saveSession(req);

    return res.status(201).json({
      message: verificationEmailSent
        ? "حساب ساخته شد و پیوند تأیید ایمیل ارسال شد."
        : "حساب کاربری با موفقیت ساخته شد.",
      verificationEmailSent,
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
         is_admin,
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


router.post("/resend-verification", requireAuth, authLimiter, async (req, res, next) => {
  try {
    if (!req.user.email) {
      return res.status(400).json({
        error: "برای تأیید حساب ابتدا باید یک آدرس ایمیل ثبت کنید."
      });
    }

    if (req.user.is_verified) {
      return res.json({ message: "ایمیل این حساب قبلاً تأیید شده است." });
    }

    if (!isMailerConfigured()) {
      return res.status(503).json({
        error: "ارسال ایمیل روی سرور پیکربندی نشده است."
      });
    }

    const sent = await sendVerificationEmail(req.user, req);

    if (!sent) {
      return res.status(503).json({
        error: "ارسال ایمیل انجام نشد. تنظیمات سرویس ایمیل را بررسی کنید."
      });
    }

    return res.json({ message: "پیوند تازه تأیید ایمیل ارسال شد." });
  } catch (error) {
    return next(error);
  }
});

router.get("/verify-email", async (req, res, next) => {
  const token = String(req.query.token || "");

  if (!/^[a-f0-9]{64}$/i.test(token)) {
    return res.redirect("/?verified=0");
  }

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const tokenResult = await client.query(
      `SELECT user_id
       FROM email_verification_tokens
       WHERE token_hash = $1 AND expires_at > NOW()
       FOR UPDATE`,
      [hashToken(token)]
    );

    const record = tokenResult.rows[0];

    if (!record) {
      await client.query("ROLLBACK");
      return res.redirect("/?verified=0");
    }

    await client.query(
      "UPDATE users SET is_verified = TRUE WHERE id = $1",
      [record.user_id]
    );

    await client.query(
      "DELETE FROM email_verification_tokens WHERE user_id = $1",
      [record.user_id]
    );

    await client.query("COMMIT");
    return res.redirect("/?verified=1");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    return next(error);
  } finally {
    client.release();
  }
});

// Always return the same message so callers cannot discover registered emails.
router.post("/forgot-password", authLimiter, async (req, res, next) => {
  try {
    const email = String(req.body?.email || "").trim().toLowerCase();

    if (!email || email.length > 255 || !emailPattern.test(email)) {
      return res.status(400).json({ error: "آدرس ایمیل معتبر نیست." });
    }

    if (isMailerConfigured()) {
      const result = await pool.query(
        `SELECT id, username, display_name, email
         FROM users
         WHERE LOWER(email) = LOWER($1)
         LIMIT 1`,
        [email]
      );

      if (result.rows[0]) {
        await sendPasswordResetEmail(result.rows[0], req);
      }
    }

    return res.json({
      message: "اگر حسابی با این ایمیل وجود داشته باشد، پیوند بازیابی برای آن ارسال می‌شود."
    });
  } catch (error) {
    return next(error);
  }
});

router.post("/reset-password", authLimiter, async (req, res, next) => {
  const token = String(req.body?.token || "");
  const password = String(req.body?.password || "");

  if (!/^[a-f0-9]{64}$/i.test(token)) {
    return res.status(400).json({ error: "پیوند بازیابی معتبر نیست یا منقضی شده است." });
  }

  if (
    password.length < 10 ||
    password.length > 128 ||
    Buffer.byteLength(password, "utf8") > 72
  ) {
    return res.status(400).json({
      error: "رمز عبور باید حداقل ۱۰ کاراکتر داشته باشد و محدودیت طول مجاز را رعایت کند."
    });
  }

  try {
    const passwordHash = await bcrypt.hash(password, 12);
    const client = await pool.connect();

    try {
      await client.query("BEGIN");

      const tokenResult = await client.query(
        `SELECT user_id
         FROM password_reset_tokens
         WHERE token_hash = $1 AND expires_at > NOW()
         FOR UPDATE`,
        [hashToken(token)]
      );

      const record = tokenResult.rows[0];

      if (!record) {
        await client.query("ROLLBACK");
        return res.status(400).json({
          error: "پیوند بازیابی معتبر نیست یا منقضی شده است."
        });
      }

      await client.query(
        "UPDATE users SET password_hash = $1 WHERE id = $2",
        [passwordHash, record.user_id]
      );

      await client.query(
        "DELETE FROM password_reset_tokens WHERE user_id = $1",
        [record.user_id]
      );

      await client.query("COMMIT");

      await pool.query(
        "DELETE FROM user_sessions WHERE sess->>'userId' = $1",
        [String(record.user_id)]
      ).catch((error) => {
        console.warn("Could not invalidate old sessions after password reset:", error.message);
      });

      return res.json({
        message: "رمز عبور با موفقیت تغییر کرد. اکنون با رمز جدید وارد شوید."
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

module.exports = router;
