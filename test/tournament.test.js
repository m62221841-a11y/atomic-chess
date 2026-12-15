"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const {
  createRoundRobinSchedule
} = require("../src/services/tournament");

test("creates every pairing exactly once for an even field", () => {
  const ids = ["11", "22", "33", "44", "55", "66"];
  const rounds = createRoundRobinSchedule(ids);
  const pairs = rounds.flatMap((round) =>
    round.map((match) => [match.whitePlayerId, match.blackPlayerId].sort().join(":"))
  );

  assert.equal(rounds.length, ids.length - 1);
  assert.equal(pairs.length, (ids.length * (ids.length - 1)) / 2);
  assert.equal(new Set(pairs).size, pairs.length);
  assert.ok(rounds.every((round) => round.length === ids.length / 2));
});

test("supports an odd number of players with one bye each round", () => {
  const ids = ["1", "2", "3", "4", "5"];
  const rounds = createRoundRobinSchedule(ids);
  const pairs = rounds.flatMap((round) =>
    round.map((match) => [match.whitePlayerId, match.blackPlayerId].sort().join(":"))
  );

  assert.equal(rounds.length, ids.length);
  assert.equal(pairs.length, (ids.length * (ids.length - 1)) / 2);
  assert.equal(new Set(pairs).size, pairs.length);
  assert.ok(rounds.every((round) => round.length === 2));
});

test("rejects duplicate or empty player IDs", () => {
  assert.throws(() => createRoundRobinSchedule(["1", "1"]), TypeError);
  assert.throws(() => createRoundRobinSchedule(["1", ""]), TypeError);
});

test("returns no rounds when fewer than two players are registered", () => {
  assert.deepEqual(createRoundRobinSchedule([]), []);
  assert.deepEqual(createRoundRobinSchedule(["1"]), []);
});
