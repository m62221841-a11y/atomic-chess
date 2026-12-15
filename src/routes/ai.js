"use strict";

const express = require("express");
const router = express.Router();

const {
  getBestMove,
  DIFFICULTY_LEVELS
} = require("../services/aiPlayer");

function requireLogin(req, res, next) {
  if (!req.session || !req.session.userId) {
    return res.status(401).json({
      success: false,
      message: "ابتدا وارد حساب کاربری خود شوید."
    });
  }

  next();
}

// دریافت حرکت هوش مصنوعی مبتنی بر Stockfish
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

    const move = await getBestMove(fen.trim(), selectedDifficulty);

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

module.exports = router;
