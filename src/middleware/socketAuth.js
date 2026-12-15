"use strict";

const { pool } = require("../config/database");

function getSessionUserId(socket) {
  return socket.request?.session?.userId || null;
}

async function findActiveUser(userId) {
  const result = await pool.query(
    `SELECT id, username, display_name, is_banned
     FROM users
     WHERE id = $1
     LIMIT 1`,
    [userId]
  );

  const user = result.rows[0];

  return user && !user.is_banned ? user : null;
}

/** Validate the session and account before accepting a Socket.IO connection. */
async function verifySocketHandshake(socket, next) {
  try {
    const userId = getSessionUserId(socket);

    if (!userId) {
      return next(new Error("Authentication required."));
    }

    const user = await findActiveUser(userId);

    if (!user) {
      return next(new Error("Account is unavailable."));
    }

    socket.data.user = user;
    return next();
  } catch (error) {
    return next(error);
  }
}

/**
 * Re-check account status for every incoming socket event. A ban or deleted
 * account therefore takes effect on existing connections as well.
 */
function installSocketPacketGuard(socket) {
  socket.use(async (_packet, next) => {
    try {
      const userId = getSessionUserId(socket);

      if (!userId) {
        socket.disconnect(true);
        return next(new Error("Authentication required."));
      }

      const user = await findActiveUser(userId);

      if (!user) {
        socket.disconnect(true);
        return next(new Error("Account is unavailable."));
      }

      socket.data.user = user;
      return next();
    } catch (error) {
      return next(error);
    }
  });
}

module.exports = {
  verifySocketHandshake,
  installSocketPacketGuard
};
