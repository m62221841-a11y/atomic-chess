import test from "node:test";
import assert from "node:assert/strict";
import { createBotTurnGuard } from "../public/js/bot-turn-guard.mjs";

test("a position can only be scheduled and started once", () => {
  const guard = createBotTurnGuard();
  const ticket = guard.schedule("position-a");

  assert.ok(ticket);
  assert.equal(guard.schedule("position-a"), null);
  assert.equal(guard.begin(ticket), true);
  assert.equal(guard.begin(ticket), false);
  assert.equal(guard.isCurrent(ticket), true);
  assert.equal(guard.complete(ticket), true);
  assert.equal(guard.schedule("position-a"), null);
});

test("a failed bot turn may be retried without allowing overlap", () => {
  const guard = createBotTurnGuard();
  const first = guard.schedule("position-a");
  assert.equal(guard.begin(first), true);
  assert.equal(guard.schedule("position-b"), null);
  assert.equal(guard.fail(first), true);

  const retry = guard.schedule("position-a");
  assert.ok(retry);
  assert.equal(guard.begin(retry), true);
  assert.equal(guard.complete(retry), true);
});

test("a newer position invalidates an older pending callback", () => {
  const guard = createBotTurnGuard();
  const stale = guard.schedule("position-a");
  const current = guard.schedule("position-b");

  assert.ok(stale);
  assert.ok(current);
  assert.equal(guard.begin(stale), false);
  assert.equal(guard.begin(current), true);
  assert.equal(guard.complete(current), true);
});

test("cancel invalidates stale callbacks and permits the same position in a new game", () => {
  const guard = createBotTurnGuard();
  const stale = guard.schedule("initial-position");
  guard.cancel();

  assert.equal(guard.begin(stale), false);
  const nextGame = guard.schedule("initial-position");
  assert.ok(nextGame);
  assert.equal(guard.begin(nextGame), true);
  assert.equal(guard.complete(nextGame), true);
});
