"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const { createToken, hashToken } = require("../src/services/token");

test("creates a cryptographically random 256-bit hex token", () => {
  const first = createToken();
  const second = createToken();

  assert.match(first, /^[a-f0-9]{64}$/);
  assert.notEqual(first, second);
});

test("hashes valid tokens consistently without returning the raw token", () => {
  const token = createToken();
  const firstHash = hashToken(token);

  assert.match(firstHash, /^[a-f0-9]{64}$/);
  assert.equal(firstHash, hashToken(token));
  assert.notEqual(firstHash, token);
});

test("rejects malformed tokens before hashing", () => {
  assert.throws(() => hashToken("not-a-token"), TypeError);
  assert.throws(() => hashToken(null), TypeError);
});
