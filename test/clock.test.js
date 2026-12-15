"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const {
  parseTimeControl,
  getClockSnapshot,
  getExpiredColor
} = require("../src/services/clock");

test("parses base time and increment", () => {
  assert.deepEqual(parseTimeControl("5+3"), {
    baseMs: 300000,
    incrementMs: 3000
  });
});

test("uses a safe default for malformed controls", () => {
  assert.deepEqual(parseTimeControl("invalid"), {
    baseMs: 600000,
    incrementMs: 0
  });
});

test("subtracts elapsed time from the side to move only", () => {
  const clock = getClockSnapshot({
    white_time_ms: 60000,
    black_time_ms: 45000,
    time_control: "1+2",
    turn: "b",
    status: "playing",
    last_move_at: new Date(10000).toISOString()
  }, 25000);

  assert.equal(clock.whiteMs, 60000);
  assert.equal(clock.blackMs, 30000);
  assert.equal(clock.turn, "black");
  assert.equal(clock.incrementMs, 2000);
});

test("does not run clocks for finished games", () => {
  const clock = getClockSnapshot({
    white_time_ms: 1000,
    black_time_ms: 1000,
    time_control: "1+0",
    turn: "w",
    status: "finished",
    last_move_at: new Date(0).toISOString()
  }, 100000);

  assert.equal(clock.whiteMs, 1000);
  assert.equal(clock.running, false);
  assert.equal(getExpiredColor(clock), null);
});

test("identifies the side whose clock has expired", () => {
  assert.equal(getExpiredColor({
    whiteMs: 0,
    blackMs: 2000,
    turn: "white",
    running: true
  }), "white");

  assert.equal(getExpiredColor({
    whiteMs: 2000,
    blackMs: 0,
    turn: "black",
    running: true
  }), "black");
});
