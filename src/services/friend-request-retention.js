"use strict";

// Remove every friend-request record one hour after creation, regardless of
// whether it is pending, accepted, or rejected. The actual friendship is stored
// separately and is never deleted. Matching alerts are removed for both users.
async function purgeExpiredFriendRequests(database) {
  const result = await database.query(
    `WITH expired AS (
       DELETE FROM friend_requests
       WHERE created_at <= NOW() - INTERVAL '1 hour'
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
