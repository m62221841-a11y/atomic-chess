
const { pool } = require("../config/database");

const MAX_MESSAGE_LENGTH = 500;
const MAX_HISTORY = 100;

function normalizeRoomCode(code) {
  const value = String(code || "").trim().toUpperCase();

  if (!/^[A-F0-9]{8}$/.test(value)) {
    throw new Error("کد اتاق معتبر نیست.");
  }

  return value;
}

function reply(callback, data) {
  if (typeof callback === "function") {
    callback(data);
  }
}

async function getPlayerRoom(roomCode, userId) {
  const result = await pool.query(
    `SELECT id, room_code
     FROM rooms
     WHERE room_code = $1
       AND (
         white_player_id = $2
         OR black_player_id = $2
       )
     LIMIT 1`,
    [roomCode, userId]
  );

  if (!result.rows[0]) {
    throw new Error("شما عضو این اتاق نیستید.");
  }

  return result.rows[0];
}

function formatMessage(row) {
  return {
    id: String(row.id),
    userId: row.user_id ? String(row.user_id) : null,
    username: row.username || "بازیکن",
    displayName: row.display_name || row.username || "بازیکن",
    message: row.message,
    createdAt: row.created_at
  };
}

function registerChatSocket(io) {
  io.on("connection", (socket) => {
    const userId = socket.request?.session?.userId;

    if (!userId) {
      return;
    }

    // دریافت تاریخچه چت
    socket.on("chat:history", async (payload = {}, callback) => {
      try {
        const roomCode = normalizeRoomCode(payload.roomCode);
        const room = await getPlayerRoom(roomCode, userId);

        const result = await pool.query(
          `SELECT
             cm.id,
             cm.user_id,
             cm.message,
             cm.created_at,
             u.username,
             u.display_name
           FROM chat_messages cm
           LEFT JOIN users u ON u.id = cm.user_id
           WHERE cm.room_id = $1
           ORDER BY cm.created_at DESC, cm.id DESC
           LIMIT $2`,
          [room.id, MAX_HISTORY]
        );

        const messages = result.rows
          .reverse()
          .map(formatMessage);

        reply(callback, {
          success: true,
          messages
        });
      } catch (error) {
        reply(callback, {
          success: false,
          message: error.message || "دریافت پیام‌ها ناموفق بود."
        });
      }
    });

    // ارسال پیام جدید
    socket.on("chat:send", async (payload = {}, callback) => {
      try {
        const roomCode = normalizeRoomCode(payload.roomCode);
        const message = String(payload.message || "").trim();

        if (!message) {
          throw new Error("متن پیام خالی است.");
        }

        if (message.length > MAX_MESSAGE_LENGTH) {
          throw new Error("پیام نباید بیشتر از ۵۰۰ کاراکتر باشد.");
        }

        const room = await getPlayerRoom(roomCode, userId);

        const result = await pool.query(
          `INSERT INTO chat_messages (
             room_id,
             user_id,
             message
           )
           VALUES ($1, $2, $3)
           RETURNING id, user_id, message, created_at`,
          [room.id, userId, message]
        );

        const userResult = await pool.query(
          `SELECT username, display_name
           FROM users
           WHERE id = $1`,
          [userId]
        );

        const user = userResult.rows[0] || {};

        const savedMessage = formatMessage({
          ...result.rows[0],
          username: user.username,
          display_name: user.display_name
        });

        // پیام برای بازیکن دیگر ارسال می‌شود
        socket.to(`game:${roomCode}`).emit(
          "chat:message",
          savedMessage
        );

        reply(callback, {
          success: true,
          message: savedMessage
        });
      } catch (error) {
        reply(callback, {
          success: false,
          message: error.message || "ارسال پیام ناموفق بود."
        });
      }
    });
  });
}

module.exports = {
  registerChatSocket
};
