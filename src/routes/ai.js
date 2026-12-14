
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

    if (!fen || typeof fen !== "string") {
      return res.status(400).json({
        success: false,
        message: "وضعیت صفحه شطرنج ارسال نشده است."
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
      message: error.message || "محاسبه حرکت هوش مصنوعی ناموفق بود."
    });
  }
});

// دریافت و اعتبارسنجی PGN برای مربی
router.post("/coach/import", requireLogin, (req, res) => {
  try {
    const { pgn } = req.body || {};

    const analysis = importPGN(pgn);
    const context = getGameContext(analysis);

    return res.json({
      success: true,
      message: "بازی با موفقیت دریافت شد. حالا می‌توانید وارد مرحله گفت‌وگو با مربی شوید.",
      analysis,
      context
    });
  } catch (error) {
    return res.status(400).json({
      success: false,
      message: error.message || "دریافت PGN ناموفق بود."
    });
  }
});

module.exports = router;
