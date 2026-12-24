"use strict";

// Remove only expired game-invitation notifications. Friend requests and
// accepted friendships are intentionally permanent and are never touched.
async function purgeExpiredGameInvites(database) {
  const result = await database.query(
    `DELETE FROM notifications
     WHERE type = 'game_invite'
       AND created_at <= NOW() - INTERVAL '1 hour'`
  );
  return Number(result.rowCount || 0);
}

module.exports = { purgeExpiredGameInvites };
