"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { purgeExpiredBotGameHistory } = require("../src/services/game-history-retention");

test("purges only personal bot-game history older than 30 days", async () => {
  const calls = [];
  const database = {
    async query(sql) {
      calls.push(sql);
      return { rowCount: 3 };
    }
  };

  const deleted = await purgeExpiredBotGameHistory(database);

  assert.equal(deleted, 3);
  assert.equal(calls.length, 1);
  assert.match(calls[0], /DELETE\s+FROM\s+bot_game_history/i);
  assert.match(calls[0], /created_at\s*<\s*NOW\(\)\s*-\s*INTERVAL\s+'30 days'/i);
  assert.doesNotMatch(calls[0], /DELETE\s+FROM\s+games\b/i);
  assert.doesNotMatch(calls[0], /tournament_matches|tournaments/i);
});

test("returns zero when no expired bot-game history exists", async () => {
  const database = { async query() { return { rowCount: 0 }; } };
  assert.equal(await purgeExpiredBotGameHistory(database), 0);
});

test("surfaces database errors so the server can log and retry on the next run", async () => {
  const database = {
    async query() { throw new Error("database unavailable"); }
  };
  await assert.rejects(
    purgeExpiredBotGameHistory(database),
    /database unavailable/
  );
});
