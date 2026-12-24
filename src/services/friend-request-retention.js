"use strict";

// Remove only unanswered friend requests after one hour. The matching
// notification is removed in the same SQL statement so neither participant
// keeps a stale request alert.
async function purgeExpiredFriendRequests(database) {
  const result = await database.query(
    `WITH expired AS (
       DELETE FROM friend_requests
       WHERE status = 'pending'
         AND created_at <= NOW() - INTERVAL '1 hour'
       RETURNING id
     ),
     deleted_notifications AS (
       DELETE FROM notifications n
       USING expired e
       WHERE n.type = 'friend_request'
         AND n.data->>'requestId' = e.id::text
       RETURNING n.id
     )
     SELECT COUNT(*)::INTEGER AS deleted_count
     FROM expired`
  );
  return Number(result.rows?.[0]?.deleted_count || 0);
}

module.exports = { purgeExpiredFriendRequests };
