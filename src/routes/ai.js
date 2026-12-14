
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
      fen,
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
router.post("/coach/import", requireLogin, (req, res) => {
  // با شروع واردکردن PGN جدید، بازی و تاریخچه قبلی حذف می‌شود.
  req.session.aiCoach = null;

  try {
    const { pgn } = req.body || {};

    const analysis = importPGN(pgn);
    const context = getGameContext(analysis);

    req.session.aiCoach = {
      context,
      history: [],
      importedAt: Date.now()
    };

    return res.json({
      success: true,
      message:
        "بازی با موفقیت دریافت شد. حالا می‌توانید با مربی گفت‌وگو کنید.",
      analysis
    });
  } catch (error) {
    return res.status(400).json({
      success: false,
      message:
        error.message || "دریافت PGN ناموفق بود."
    });
  }
});

// گفت‌وگو با مربی پس از واردکردن PGN
router.post("/coach/chat", requireLogin, async (req, res) => {
  try {
    const coachSession = req.session.aiCoach;

    if (
      !coachSession ||
      typeof coachSession.context !== "string" ||
      !coachSession.context.trim()
    ) {
      return res.status(403).json({
        success: false,
        message: "ابتدا باید PGN بازی خود را وارد کنید."
      });
    }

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

    const history = Array.isArray(coachSession.history)
      ? coachSession.history.slice(-MAX_CHAT_HISTORY)
      : [];

    const answer = await askCoach({
      context: coachSession.context,
      question: question.trim(),
      history
    });

    // فقط پس از دریافت پاسخ موفق، تاریخچه به‌روزرسانی می‌شود.
    const updatedHistory = [
      ...history,
      {
        role: "user",
        content: question.trim()
      },
      {
        role: "assistant",
        content: answer
      }
    ];

    req.session.aiCoach.history =
      updatedHistory.slice(-MAX_CHAT_HISTORY);

    return res.json({
      success: true,
      answer
    });
  } catch (error) {
    console.error("AI coach chat error:", error);

    return res.status(503).json({
      success: false,
      message:
        error.message || "ارتباط با مربی هوشمند ناموفق بود."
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
