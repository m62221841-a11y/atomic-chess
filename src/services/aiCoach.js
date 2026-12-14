
"use strict";

const { Chess } = require("chess.js");

const MAX_PGN_LENGTH = 100000;
const MAX_CONTEXT_LENGTH = 14500;

function cleanHeader(value, fallback = "نامشخص") {
  if (typeof value !== "string" || !value.trim()) {
    return fallback;
  }

  return value
    .replace(/[\r\n\t]/g, " ")
    .trim()
    .slice(0, 100);
}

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
  } catch {
    throw new Error(
      "فرمت PGN معتبر نیست یا بازی قابل بازسازی نیست."
    );
  }

  const history = game.history({
    verbose: true
  });

  if (history.length === 0) {
    throw new Error(
      "PGN واردشده هیچ حرکت قابل تحلیلی ندارد."
    );
  }

  const headers = game.getHeaders();

  const moves = history.map((move, index) => ({
    number: Math.floor(index / 2) + 1,
    color: move.color === "w" ? "white" : "black",
    from: move.from,
    to: move.to,
    san: move.san,
    piece: move.piece,
    captured: move.captured || null,
    promotion: move.promotion || null
  }));

  return {
    headers: {
      white: cleanHeader(headers.White),
      black: cleanHeader(headers.Black),
      event: cleanHeader(headers.Event),
      date: cleanHeader(headers.Date),
      result: cleanHeader(headers.Result, "*")
    },

    moves,

    totalMoves: history.length,

    finalFen: game.fen(),

    finalPgn: game.pgn(),

    result: game.isCheckmate()
      ? "checkmate"
      : game.isDraw()
        ? "draw"
        : "unfinished",

    finalTurn: game.turn() === "w"
      ? "white"
      : "black"
  };
}

function getGameContext(analysis) {
  if (
    !analysis ||
    !Array.isArray(analysis.moves) ||
    analysis.moves.length === 0
  ) {
    throw new Error(
      "اطلاعات بازی برای تحلیل معتبر نیست."
    );
  }

  const moveGroups = [];

  for (let i = 0; i < analysis.moves.length; i += 2) {
    const whiteMove = analysis.moves[i];
    const blackMove = analysis.moves[i + 1];

    if (
      !whiteMove ||
      typeof whiteMove.san !== "string" ||
      !whiteMove.san.trim()
    ) {
      throw new Error("اطلاعات حرکت‌های بازی معتبر نیست.");
    }

    let moveText = `${Math.floor(i / 2) + 1}. ${whiteMove.san}`;

    if (
      blackMove &&
      typeof blackMove.san === "string" &&
      blackMove.san.trim()
    ) {
      moveText += ` ${blackMove.san}`;
    }

    moveGroups.push(moveText);
  }

  const movesText = moveGroups.join(" ");

  const context = [
    "اطلاعات بازی شطرنج:",
    `سفید: ${cleanHeader(analysis.headers?.white)}`,
    `سیاه: ${cleanHeader(analysis.headers?.black)}`,
    `نتیجه ثبت‌شده: ${cleanHeader(analysis.headers?.result, "*")}`,
    `تعداد نیم‌حرکت‌ها: ${analysis.totalMoves}`,
    "",
    "حرکت‌های بازی به ترتیب:",
    movesText,
    "",
    `FEN نهایی: ${analysis.finalFen || "نامشخص"}`
  ].join("\n");

  if (context.length > MAX_CONTEXT_LENGTH) {
    throw new Error(
      "این بازی برای تحلیل گفت‌وگویی بیش از حد طولانی است. لطفاً PGN کوتاه‌تری وارد کنید."
    );
  }

  return context;
}

module.exports = {
  importPGN,
  getGameContext
};
