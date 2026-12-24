"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { purgeExpiredGameInvites } = require("../src/services/friend-request-retention");

test("purges only game invitation notifications older than one hour", async () => {
  let queryText = "";
  const database = {
    async query(sql) {
      queryText = sql;
      return { rowCount: 2 };
    }
  };

  assert.equal(await purgeExpiredGameInvites(database), 2);
  assert.match(queryText, /DELETE FROM notifications/i);
  assert.match(queryText, /type = 'game_invite'/i);
  assert.match(queryText, /INTERVAL '1 hour'/i);
  assert.doesNotMatch(queryText, /DELETE FROM friend_requests/i);
  assert.doesNotMatch(queryText, /friend_request'/i);
});

test("returns zero when no expired game invitations exist", async () => {
  const database = { async query() { return { rowCount: 0 }; } };
  assert.equal(await purgeExpiredGameInvites(database), 0);
});

test("surfaces database errors for logging and retry", async () => {
  const database = { async query() { throw new Error("database unavailable"); } };
  await assert.rejects(purgeExpiredGameInvites(database), /database unavailable/);
});
