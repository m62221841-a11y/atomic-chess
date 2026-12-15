"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const {
  createRoomCode,
  normalizeRoomCode
} = require("../src/services/room");

test("new room codes remain eight hexadecimal characters", () => {
  const code = createRoomCode();

  assert.match(code, /^[A-F0-9]{8}$/);
  assert.equal(normalizeRoomCode(code), code);
});

test("normalizes legacy six-character room codes", () => {
  assert.equal(normalizeRoomCode("9d3c6e"), "9D3C6E");
});

test("normalizes current eight-character room codes", () => {
  assert.equal(normalizeRoomCode("a1b2c3d4"), "A1B2C3D4");
});

test("rejects malformed room codes", () => {
  for (const code of ["", "12345", "1234567", "123456789", "GHIJKL", null]) {
    assert.equal(normalizeRoomCode(code), null);
  }
});
