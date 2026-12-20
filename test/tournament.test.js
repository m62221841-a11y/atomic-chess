"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const {
  createRoundRobinSchedule,
  createKnockoutSchedule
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


test("balances White and Black assignments across the whole league", () => {
  for (let playerCount = 2; playerCount <= 12; playerCount++) {
    const ids = Array.from({ length: playerCount }, (_, index) => String(index + 1));
    const rounds = createRoundRobinSchedule(ids);
    const balance = new Map(ids.map((id) => [id, { white: 0, black: 0 }]));

    for (const round of rounds) {
      for (const match of round) {
        balance.get(match.whitePlayerId).white++;
        balance.get(match.blackPlayerId).black++;
      }
    }

    for (const player of balance.values()) {
      assert.ok(
        Math.abs(player.white - player.black) <= 1,
        `Expected color balance within one game for ${playerCount} players: ${JSON.stringify(player)}`
      );
    }
  }
});


test("creates a first knockout round for supported bracket sizes", () => {
  for (const count of [2, 4, 8]) {
    const ids = Array.from({ length: count }, (_, index) => String(index + 1));
    const rounds = createKnockoutSchedule(ids);
    assert.equal(rounds.length, 1);
    assert.equal(rounds[0].length, count / 2);
    const participants = rounds[0].flatMap((match) => [
      match.whitePlayerId,
      match.blackPlayerId
    ]);
    assert.deepEqual(participants.slice().sort(), ids.slice().sort());
  }
});

test("rejects unsupported knockout sizes and duplicate IDs", () => {
  assert.throws(() => createKnockoutSchedule(["1"]), RangeError);
  assert.throws(() => createKnockoutSchedule(["1", "2", "3"]), RangeError);
  assert.throws(() => createKnockoutSchedule(["1", "1"]), TypeError);
});
