
"use strict";

const { Chess } = require("chess.js");
const createStockfish = require("stockfish");

const DIFFICULTY_LEVELS = {
  easy: {
    skill: 2,
    depth: 5
  },
  medium: {
    skill: 7,
    depth: 9
  },
  hard: {
    skill: 13,
    depth: 13
  },
  expert: {
    skill: 20,
    depth: 17
  }
};

const ENGINE_TIMEOUT = 30000;

function getBestMove(fen, difficulty = "medium") {
  return new Promise((resolve, reject) => {
    let engine = null;
    let finished = false;
    let started = false;
    let timeout = null;

    const level = DIFFICULTY_LEVELS[difficulty];

    function finish(error, result) {
      if (finished) return;

      finished = true;

      if (timeout) {
        clearTimeout(timeout);
      }

      if (engine) {
        try {
          engine.terminate();
        } catch (shutdownError) {
          console.error(
            "Stockfish shutdown error:",
            shutdownError.message
          );
        }
      }

      if (error) {
        reject(error);
      } else {
        resolve(result);
      }
    }

    try {
      if (typeof fen !== "string" || !fen.trim()) {
        throw new Error("وضعیت صفحه شطرنج معتبر نیست.");
      }

      if (!level) {
        throw new Error("سطح سختی انتخاب‌شده معتبر نیست.");
      }

      const game = new Chess(fen);

      if (game.isGameOver()) {
        throw new Error("بازی به پایان رسیده است.");
      }

      timeout = setTimeout(() => {
        finish(
          new Error("زمان محاسبه حرکت هوش مصنوعی تمام شد.")
        );
      }, ENGINE_TIMEOUT);

      engine = createStockfish("lite-single", (line) => {
        if (finished || typeof line !== "string") {
          return;
        }

        const output = line.trim();

        if (output === "uciok") {
          engine.processCommand(
            `setoption name Skill Level value ${level.skill}`
          );

          engine.processCommand("isready");
          return;
        }

        if (output === "readyok" && !started) {
          started = true;

          engine.processCommand(`position fen ${fen}`);
          engine.processCommand(`go depth ${level.depth}`);
          return;
        }

        const match = output.match(/^bestmove\s+(\S+)/);

        if (!match) return;

        const bestMove = match[1];

        if (bestMove === "(none)") {
          finish(
            new Error("موتور نتوانست حرکت معتبری پیدا کند.")
          );
          return;
        }

        try {
          const validationGame = new Chess(fen);

          const move = validationGame.move({
            from: bestMove.slice(0, 2),
            to: bestMove.slice(2, 4),
            promotion: bestMove[4] || "q"
          });

          if (!move) {
            finish(
              new Error("حرکت پیشنهادی موتور معتبر نیست.")
            );
            return;
          }

          finish(null, {
            from: move.from,
            to: move.to,
            promotion: move.promotion || null,
            san: move.san,
            difficulty
          });
        } catch (error) {
          finish(error);
        }
      });

      engine.processCommand("uci");
    } catch (error) {
      finish(error);
    }
  });
}

module.exports = {
  getBestMove,
  DIFFICULTY_LEVELS
};
