
"use strict";

const express = require("express");
const router = express.Router();

const {
  getBestMove,
  DIFFICULTY_LEVELS
} = require("../services/aiPlayer");

const {
  importPGN,
  getGameContext
} = require("../services/aiCoach");

const {
  askCoach
} = require("../services/aiChat");

const MAX_QUESTION_LENGTH = 2000;
const MAX_CHAT_HISTORY = 10;

// صف درخواست‌ها برای جلوگیری از تداخل نشست یک کاربر
const sessionQueues = new Map();

async function withSessionLock(sessionId, task) {
  const key = String(sessionId);
  const previous = sessionQueues.get(key) || Promise.resolve();

  let release;
  const current = new Promise((resolve) => {
    release = resolve;
  });

  sessionQueues.set(key, current);

  await previous.catch(() => {});

  try {
    return await task();
  } finally {
    release();

    if (sessionQueues.get(key) === current) {
      sessionQueues.delete(key);
    }
  }
}

// ذخیره مطمئن نشست
function saveSession(req) {
  return new Promise((resolve, reject) => {
    req.session.save((error) => {
      if (error) {
        reject(error);
      } else {
        resolve();
      }
    });
  });
}

// بررسی ورود کاربر
function requireLogin(req, res, next) {
  if (!req.session || !req.session.userId) {
    return res.status(401).json({
      success: false,
      message: "ابتدا وارد حساب کاربری خود شوید."
    });
  }

  next();
}

// دریافت حرکت هوش مصنوعی
router.post("/player/move", requireLogin, async (req, res) => {
  try {
    const { fen, difficulty } = req.body || {};

    if (
      typeof fen !== "string" ||
      !fen.trim() ||
      fen.length > 200
    ) {
      return res.status(400).json({
        success: false,
        message: "وضعیت صفحه شطرنج معتبر نیست."
      });
    }

    const selectedDifficulty = difficulty || "medium";

    if (!DIFFICULTY_LEVELS[selectedDifficulty]) {
      return res.status(400).json({
        success: false,
        message: "سطح سختی انتخاب‌شده معتبر نیست."
      });
    }

    const move = await getBestMove(
      fen.trim(),
      selectedDifficulty
    );

    return res.json({
      success: true,
      move
    });
  } catch (error) {
    console.error("AI player error:", error);

    return res.status(500).json({
      success: false,
      message: "محاسبه حرکت هوش مصنوعی ناموفق بود."
    });
  }
});

// واردکردن PGN برای مربی
router.post("/coach/import", requireLogin, async (req, res) => {
  try {
    const { pgn } = req.body || {};

    if (
      typeof pgn !== "string" ||
      !pgn.trim() ||
      pgn.length > 100000
    ) {
      return res.status(400).json({
        success: false,
        message: "فایل PGN خالی، نامعتبر یا بیش از حد طولانی است."
      });
    }

    const analysis = importPGN(pgn);
    const context = getGameContext(analysis);

    if (
      typeof context !== "string" ||
      !context.trim()
    ) {
      return res.status(400).json({
        success: false,
        message: "اطلاعات بازی برای تحلیل کافی نیست."
      });
    }

    await withSessionLock(req.sessionID, async () => {
      req.session.aiCoach = {
        context,
        history: [],
        importedAt: Date.now()
      };

      await saveSession(req);
    });

    return res.json({
      success: true,
      message:
        "بازی با موفقیت دریافت شد. حالا می‌توانید با مربی گفت‌وگو کنید.",
      analysis
    });
  } catch (error) {
    console.error("AI coach import error:", error);

    return res.status(400).json({
      success: false,
      message: "دریافت PGN ناموفق بود. لطفاً فایل را بررسی کنید."
    });
  }
});

// گفت‌وگو با مربی پس از واردکردن PGN
router.post("/coach/chat", requireLogin, async (req, res) => {
  const { question } = req.body || {};

  if (
    typeof question !== "string" ||
    !question.trim() ||
    question.length > MAX_QUESTION_LENGTH
  ) {
    return res.status(400).json({
      success: false,
      message: "سؤال معتبر نیست یا بیش از حد طولانی است."
    });
  }

  try {
    const answer = await withSessionLock(
      req.sessionID,
      async () => {
        const coachSession = req.session.aiCoach;

        if (
          !coachSession ||
          typeof coachSession.context !== "string" ||
          !coachSession.context.trim()
        ) {
          const error = new Error("PGN_REQUIRED");
          error.code = "PGN_REQUIRED";
          throw error;
        }

        const history = Array.isArray(coachSession.history)
          ? coachSession.history.slice(-MAX_CHAT_HISTORY)
          : [];

        const cleanQuestion = question.trim();

        const result = await askCoach({
          context: coachSession.context,
          question: cleanQuestion,
          history
        });

        if (
          typeof result !== "string" ||
          !result.trim()
        ) {
          throw new Error("EMPTY_AI_RESPONSE");
        }

        const updatedHistory = [
          ...history,
          {
            role: "user",
            content: cleanQuestion
          },
          {
            role: "assistant",
            content: result.trim()
          }
        ];

        req.session.aiCoach.history =
          updatedHistory.slice(-MAX_CHAT_HISTORY);

        await saveSession(req);

        return result.trim();
      }
    );

    return res.json({
      success: true,
      answer
    });
  } catch (error) {
    if (error.code === "PGN_REQUIRED") {
      return res.status(403).json({
        success: false,
        message: "ابتدا باید PGN بازی خود را وارد کنید."
      });
    }

    console.error("AI coach chat error:", error);

    return res.status(503).json({
      success: false,
      message: "ارتباط با مربی هوشمند ناموفق بود. لطفاً دوباره تلاش کنید."
    });
  }
});

// بررسی وضعیت مربی و واردشدن PGN
router.get("/coach/status", requireLogin, (req, res) => {
  const coachSession = req.session.aiCoach;

  const ready = Boolean(
    coachSession &&
    typeof coachSession.context === "string" &&
    coachSession.context.trim()
  );

  return res.json({
    success: true,
    ready
  });
});

module.exports = router;
