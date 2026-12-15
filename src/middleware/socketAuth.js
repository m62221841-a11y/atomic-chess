"use strict";

const { pool } = require("../config/database");

function getSessionUserId(socket) {
  return socket.request?.session?.userId || null;
}

function readStoredSession(sessionStore, sessionId) {
  return new Promise((resolve, reject) => {
    sessionStore.get(sessionId, (error, sessionData) => {
      if (error) return reject(error);
      resolve(sessionData || null);
    });
  });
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
 * Re-check the persisted session and account for every incoming socket event.
 * Logout/session regeneration and account bans now invalidate existing sockets.
 */
function installSocketPacketGuard(socket, sessionStore) {
  socket.use(async (_packet, next) => {
    try {
      const sessionId = socket.request?.sessionID;
      const userId = getSessionUserId(socket);

      if (!sessionId || !userId) {
        socket.disconnect(true);
        return next(new Error("Authentication required."));
      }

      const storedSession = await readStoredSession(
        sessionStore,
        sessionId
      );

      if (
        !storedSession ||
        String(storedSession.userId) !== String(userId)
      ) {
        socket.disconnect(true);
        return next(new Error("Session is no longer valid."));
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
