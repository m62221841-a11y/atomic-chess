
"use strict";

const { Chess } = require("chess.js");

const MAX_PGN_LENGTH = 100000;

function importPGN(pgn) {
  if (typeof pgn !== "string" || !pgn.trim()) {
    throw new Error("لطفاً متن PGN بازی را وارد کنید.");
  }

  if (pgn.length > MAX_PGN_LENGTH) {
    throw new Error("حجم فایل PGN بیش از حد مجاز است.");
  }

  const game = new Chess();

  try {
    game.loadPgn(pgn, {
      strict: false
    });
  } catch (error) {
    throw new Error("فرمت PGN معتبر نیست یا بازی قابل بازسازی نیست.");
  }

  const history = game.history({
    verbose: true
  });

  if (history.length === 0) {
    throw new Error("PGN واردشده هیچ حرکت قابل تحلیلی ندارد.");
  }

  const headers = game.getHeaders();

  return {
    headers: {
      white: headers.White || "نامشخص",
      black: headers.Black || "نامشخص",
      event: headers.Event || "نامشخص",
      date: headers.Date || "نامشخص",
      result: headers.Result || "*"
    },

    moves: history.map((move, index) => ({
      number: Math.floor(index / 2) + 1,
      color: move.color === "w" ? "white" : "black",
      from: move.from,
      to: move.to,
      san: move.san,
      piece: move.piece,
      captured: move.captured || null,
      promotion: move.promotion || null
    })),

    totalMoves: history.length,
    finalFen: game.fen(),
    finalPgn: game.pgn(),
    result: game.isCheckmate()
      ? "checkmate"
      : game.isDraw()
        ? "draw"
        : "unfinished",

    finalTurn: game.turn() === "w" ? "white" : "black"
  };
}

function getGameContext(analysis) {
  if (!analysis || !Array.isArray(analysis.moves)) {
    throw new Error("اطلاعات بازی برای تحلیل معتبر نیست.");
  }

  const movesText = analysis.moves
    .map((move) => {
      return `${move.number}. ${move.color === "white" ? "سفید" : "سیاه"}: ${move.san}`;
    })
    .join("\n");

  return [
    "اطلاعات بازی شطرنج:",
    `سفید: ${analysis.headers.white}`,
    `سیاه: ${analysis.headers.black}`,
    `نتیجه: ${analysis.headers.result}`,
    `تعداد نیم‌حرکت‌ها: ${analysis.totalMoves}`,
    "",
    "حرکت‌های بازی:",
    movesText,
    "",
    `FEN نهایی: ${analysis.finalFen}`
  ].join("\n");
}

module.exports = {
  importPGN,
  getGameContext
};
