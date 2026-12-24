"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { purgeExpiredFriendRequests } = require("../src/services/friend-request-retention");

test("purges all friend request statuses older than one hour and their matching alerts", async () => {
  let queryText = "";
  const database = {
    async query(sql) {
      queryText = sql;
      return { rows: [{ deleted_count: 2 }] };
    }
  };

  assert.equal(await purgeExpiredFriendRequests(database), 2);
  assert.match(queryText, /DELETE FROM friend_requests/i);
  assert.match(queryText, /INTERVAL '1 hour'/i);
  assert.doesNotMatch(queryText, /status\s*=\s*'pending'/i);
  assert.match(queryText, /DELETE FROM notifications/i);
  assert.match(queryText, /data->>'requestId'/i);
  assert.doesNotMatch(queryText, /DELETE FROM friendships/i);
});

test("returns zero when no expired requests exist", async () => {
  const database = { async query() { return { rows: [{ deleted_count: 0 }] }; } };
  assert.equal(await purgeExpiredFriendRequests(database), 0);
});

test("surfaces database errors for logging and retry", async () => {
  const database = { async query() { throw new Error("database unavailable"); } };
  await assert.rejects(purgeExpiredFriendRequests(database), /database unavailable/);
});
