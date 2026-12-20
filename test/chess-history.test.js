"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const {
  createGame,
  loadGame,
  playMove,
  getGameResult
} = require("../src/services/chess");

test("restores repetition history from PGN when loading a saved game", () => {
  const game = createGame();
  const moves = [
    ["g1", "f3"], ["g8", "f6"],
    ["f3", "g1"], ["f6", "g8"],
    ["g1", "f3"], ["g8", "f6"],
    ["f3", "g1"], ["f6", "g8"]
  ];

  for (const [from, to] of moves) {
    playMove(game, { from, to });
  }

  const restored = loadGame(game.fen(), game.pgn());
  const result = getGameResult(restored);

  assert.equal(restored.fen(), game.fen());
  assert.equal(restored.history().length, 8);
  assert.deepEqual(result, {
    finished: true,
    result: "draw",
    reason: "threefold_repetition",
    winner: null
  });
});

test("loads legacy saved games that have no PGN using FEN", () => {
  const game = createGame();
  playMove(game, { from: "e2", to: "e4" });

  const restored = loadGame(game.fen());

  assert.equal(restored.fen(), game.fen());
  assert.equal(restored.history().length, 0);
});


test("undoes the last move after restoring a saved PGN", () => {
  const game = createGame();
  playMove(game, { from: "e2", to: "e4" });
  const afterFirstMove = game.fen();
  playMove(game, { from: "e7", to: "e5" });

  const restored = loadGame(game.fen(), game.pgn());
  const undone = restored.undo();

  assert.ok(undone);
  assert.equal(restored.fen(), afterFirstMove);
  assert.equal(restored.turn(), "b");
  assert.equal(restored.history().length, 1);
});
