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

  if (!user || user.is_banned) {
    return null;
  }

  return user;
}

/** Validate the session and account when the Socket.IO connection starts. */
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
 * Re-check account status for every incoming socket event. This means a
 * ban or deleted account takes effect on an already-open connection too.
 */
async function verifySocketPacket(_packet, next) {
  try {
    const userId = getSessionUserId(this);

    if (!userId) {
      this.disconnect(true);
      return next(new Error("Authentication required."));
    }

    const user = await findActiveUser(userId);

    if (!user) {
      this.disconnect(true);
      return next(new Error("Account is unavailable."));
    }

    this.data.user = user;
    return next();
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  verifySocketHandshake,
  verifySocketPacket
};
