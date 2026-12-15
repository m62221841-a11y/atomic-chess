"use strict";

function parseTimeControl(value) {
  const match = /^(\d{1,3})\+(\d{1,3})$/.exec(String(value || ""));
  if (!match) {
    return { baseMs: 600000, incrementMs: 0 };
  }

  return {
    baseMs: Number(match[1]) * 60000,
    incrementMs: Number(match[2]) * 1000
  };
}

function getClockSnapshot(game, now = Date.now()) {
  if (
    !game ||
    game.white_time_ms == null ||
    game.black_time_ms == null
  ) {
    return null;
  }

  const whiteMs = Number(game.white_time_ms);
  const blackMs = Number(game.black_time_ms);

  if (!Number.isFinite(whiteMs) || !Number.isFinite(blackMs)) {
    return null;
  }

  const turn = game.turn === "w" ? "white" : "black";
  const clock = {
    whiteMs: Math.max(0, whiteMs),
    blackMs: Math.max(0, blackMs),
    incrementMs: parseTimeControl(game.time_control).incrementMs,
    turn,
    running: game.status === "playing"
  };

  if (clock.running && game.last_move_at) {
    const lastMoveAt = new Date(game.last_move_at).getTime();

    if (Number.isFinite(lastMoveAt)) {
      const elapsed = Math.max(0, now - lastMoveAt);
      const key = turn === "white" ? "whiteMs" : "blackMs";
      clock[key] = Math.max(0, clock[key] - elapsed);
    }
  }

  return clock;
}

function getExpiredColor(clock) {
  if (!clock || !clock.running) return null;

  const remainingMs = clock.turn === "white"
    ? clock.whiteMs
    : clock.blackMs;

  return remainingMs <= 0 ? clock.turn : null;
}

module.exports = {
  parseTimeControl,
  getClockSnapshot,
  getExpiredColor
};
