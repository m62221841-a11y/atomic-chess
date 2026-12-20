
const { Chess } = require("chess.js");

function createGame() {
  return new Chess();
}

function loadGame(fen, pgn = null) {
  if (!fen || typeof fen !== "string") {
    throw new Error("وضعیت بازی معتبر نیست.");
  }

  // A FEN stores the current position, not the repetition history.
  // Replay saved PGN so threefold-repetition draws remain detectable.
  if (typeof pgn === "string" && pgn.trim()) {
    try {
      const game = new Chess();
      game.loadPgn(pgn);
      if (game.fen() === fen) return game;
    } catch {
      // Fall back for legacy rows with unavailable or invalid PGN.
    }
  }

  try {
    return new Chess(fen);
  } catch {
    throw new Error("FEN نامعتبر است.");
  }
}

function getGameResult(game) {
  if (!game.isGameOver()) {
    return {
      finished: false,
      result: null,
      reason: null,
      winner: null
    };
  }

  if (game.isCheckmate()) {
    const winner = game.turn() === "w" ? "black" : "white";

    return {
      finished: true,
      result: winner === "white" ? "white_win" : "black_win",
      reason: "checkmate",
      winner
    };
  }

  if (game.isStalemate()) {
    return {
      finished: true,
      result: "draw",
      reason: "stalemate",
      winner: null
    };
  }

  if (game.isThreefoldRepetition()) {
    return {
      finished: true,
      result: "draw",
      reason: "threefold_repetition",
      winner: null
    };
  }

  if (game.isInsufficientMaterial()) {
    return {
      finished: true,
      result: "draw",
      reason: "insufficient_material",
      winner: null
    };
  }

  if (game.isDraw()) {
    return {
      finished: true,
      result: "draw",
      reason: "draw",
      winner: null
    };
  }

  return {
    finished: true,
    result: "draw",
    reason: "draw",
    winner: null
  };
}

// تاریخچه کامل با جزئیات هر حرکت
function getMoveHistory(game) {
  return game.history({ verbose: true }).map((move, index) => ({
    number: Math.floor(index / 2) + 1,
    color: move.color === "w" ? "white" : "black",
    from: move.from,
    to: move.to,
    san: move.san,
    piece: move.piece,
    captured: move.captured || null,
    promotion: move.promotion || null,
    flags: move.flags
  }));
}

function getGameState(game) {
  const history = getMoveHistory(game);

  return {
    fen: game.fen(),
    pgn: game.pgn(),
    turn: game.turn() === "w" ? "white" : "black",
    history,
    moveCount: history.length,
    isCheck: game.isCheck(),
    isCheckmate: game.isCheckmate(),
    isStalemate: game.isStalemate(),
    isDraw: game.isDraw(),
    gameOver: game.isGameOver(),
    result: getGameResult(game)
  };
}

function getLegalMoves(game, square = null) {
  try {
    const options = square
      ? game.moves({ square, verbose: true })
      : game.moves({ verbose: true });

    return options.map((move) => ({
      color: move.color,
      from: move.from,
      to: move.to,
      piece: move.piece,
      captured: move.captured || null,
      promotion: move.promotion || null,
      san: move.san,
      flags: move.flags
    }));
  } catch {
    throw new Error("خانه انتخاب‌شده معتبر نیست.");
  }
}

function playMove(game, moveData) {
  if (!moveData || typeof moveData !== "object") {
    throw new Error("اطلاعات حرکت معتبر نیست.");
  }

  if (game.isGameOver()) {
    throw new Error("این مسابقه به پایان رسیده است.");
  }

  const from = String(moveData.from || "").toLowerCase();
  const to = String(moveData.to || "").toLowerCase();

  const promotion = moveData.promotion
    ? String(moveData.promotion).toLowerCase()
    : undefined;

  if (
    !/^[a-h][1-8]$/.test(from) ||
    !/^[a-h][1-8]$/.test(to)
  ) {
    throw new Error("خانه شروع یا پایان حرکت معتبر نیست.");
  }

  if (
    promotion &&
    !["q", "r", "b", "n"].includes(promotion)
  ) {
    throw new Error("نوع ترفیع سرباز معتبر نیست.");
  }

  try {
    const move = game.move({
      from,
      to,
      ...(promotion ? { promotion } : {})
    });

    return {
      move: {
        color: move.color === "w" ? "white" : "black",
        from: move.from,
        to: move.to,
        piece: move.piece,
        captured: move.captured || null,
        promotion: move.promotion || null,
        san: move.san,
        flags: move.flags
      },
      state: getGameState(game)
    };
  } catch {
    throw new Error(
      "این حرکت طبق قوانین شطرنج استاندارد مجاز نیست."
    );
  }
}

function exportPGN(game) {
  return game.pgn();
}

module.exports = {
  createGame,
  loadGame,
  getGameState,
  getGameResult,
  getLegalMoves,
  playMove,
  exportPGN,
  getMoveHistory
};
