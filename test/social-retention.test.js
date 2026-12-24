"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { purgeExpiredSocialContent } = require("../src/services/social-retention");

function fakePool({ failAt } = {}) {
  const calls = [];
  let queryCount = 0;
  let released = false;
  const client = {
    async query(sql) {
      calls.push(sql);
      queryCount += 1;
      if (queryCount === failAt) throw new Error("database unavailable");
      if (/^DELETE/i.test(sql.trim())) return { rowCount: queryCount - 1 };
      return { rowCount: 0 };
    },
    release() { released = true; }
  };
  return {
    calls,
    get released() { return released; },
    async connect() { return client; }
  };
}

test("purges old private messages, clan messages, chat images, and news atomically", async () => {
  const database = fakePool();
  const deleted = await purgeExpiredSocialContent(database);

  assert.deepEqual(deleted, {
    directMessages: 1,
    clubMessages: 2,
    chatImages: 3,
    newsPosts: 4
  });
  assert.equal(database.calls[0], "BEGIN");
  assert.match(database.calls[1], /DELETE FROM direct_messages/i);
  assert.match(database.calls[1], /created_at < NOW\(\) - INTERVAL '30 days'/i);
  assert.match(database.calls[2], /DELETE FROM club_messages/i);
  assert.match(database.calls[2], /created_at < NOW\(\) - INTERVAL '30 days'/i);
  assert.match(database.calls[3], /DELETE FROM chat_images/i);
  assert.match(database.calls[3], /NOT EXISTS/i);
  assert.match(database.calls[4], /DELETE FROM news_posts/i);
  assert.equal(database.calls[5], "COMMIT");
  assert.equal(database.released, true);
  assert.doesNotMatch(database.calls.join("\n"), /DELETE FROM games\b|friend_requests/i);
});

test("rolls back all retention deletes if any step fails", async () => {
  const database = fakePool({ failAt: 3 });
  await assert.rejects(purgeExpiredSocialContent(database), /database unavailable/);
  assert.equal(database.calls.at(-1), "ROLLBACK");
  assert.equal(database.released, true);
});

test("rejects inputs that are not PostgreSQL pools", async () => {
  await assert.rejects(
    purgeExpiredSocialContent({ query: async () => ({ rowCount: 0 }) }),
    /connect\(\) is required/
  );
});
