
const { pool } = require("../config/database");

const MAX_MESSAGE_LENGTH = 500;
const HISTORY_LIMIT = 50;
const MESSAGE_COOLDOWN_MS = 800;

const lastMessageAt = new Map();

function getSocketUserId(socket) {
  return socket.request?.session?.userId || null;
}

function getChatRoom(code) {
  return `game:${code}`;
}

function normalizeRoomCode(code) {
  if (typeof code !== "string") return null;

  const normalized = code.trim().toUpperCase();

  return /^[A-F0-9]{8}$/.test(normalized)
    ? normalized
    : null;
}

async function getRoomAccess(roomCode, userId) {
  const result = await pool.query(
    `SELECT
       r.id,
       r.room_code,
       r.white_player_id,
       r.black_player_id,
       u.username,
       u.display_name
     FROM rooms r
     JOIN users u ON u.id = $2
     WHERE r.room_code = $1
       AND (
         r.white_player_id = $2
         OR r.black_player_id = $2
       )`,
    [roomCode, userId]
  );

  return result.rows[0] || null;
}

function formatMessage(row) {
  return {
    id: row.id,
    userId: row.user_id,
    username: row.username || "",
    displayName: row.display_name || row.username || "بازیکن",
    message: row.message,
    createdAt: row.created_at
  };
}

function registerChatSocket(io) {
  io.on("connection", (socket) => {
    const userId = getSocketUserId(socket);

    if (!userId) {
      socket.disconnect(true);
      return;
    }

    // دریافت تاریخچه چت
    socket.on("chat:history", async (payload = {}, callback = () => {}) => {
      try {
        const roomCode = normalizeRoomCode(payload.roomCode);

        if (!roomCode) {
          throw new Error("کد اتاق معتبر نیست.");
        }

        const room = await getRoomAccess(roomCode, userId);

        if (!room) {
          throw new Error("شما اجازه مشاهده چت این اتاق را ندارید.");
        }

        const result = await pool.query(
          `SELECT
             c.id,
             c.message,
             c.created_at,
             c.user_id,
             u.username,
             u.display_name
           FROM chat_messages c
           LEFT JOIN users u ON u.id = c.user_id
           WHERE c.room_id = $1
           ORDER BY c.created_at DESC
           LIMIT $2`,
          [room.id, HISTORY_LIMIT]
        );

        callback({
          success: true,
          messages: result.rows.reverse().map(formatMessage)
        });
      } catch (error) {
        callback({
          success: false,
          message: error.message || "دریافت پیام‌ها ناموفق بود."
        });
      }
    });

    // ارسال پیام جدید
    socket.on("chat:send", async (payload = {}, callback = () => {}) => {
      try {
        const roomCode = normalizeRoomCode(payload.roomCode);

        if (!roomCode) {
          throw new Error("کد اتاق معتبر نیست.");
        }

        if (typeof payload.message !== "string") {
          throw new Error("متن پیام معتبر نیست.");
        }

        const message = payload.message.trim();

        if (!message) {
          throw new Error("پیام نمی‌تواند خالی باشد.");
        }

        if (message.length > MAX_MESSAGE_LENGTH) {
          throw new Error(
            `پیام نباید بیشتر از ${MAX_MESSAGE_LENGTH} کاراکتر باشد.`
          );
        }

        const now = Date.now();
        const lastSent = lastMessageAt.get(String(userId)) || 0;

        if (now - lastSent < MESSAGE_COOLDOWN_MS) {
          throw new Error("کمی صبر کن و دوباره پیام بفرست.");
        }

        const room = await getRoomAccess(roomCode, userId);

        if (!room) {
          throw new Error("شما عضو این اتاق نیستید.");
        }

        const result = await pool.query(
          `INSERT INTO chat_messages (
             room_id,
             user_id,
             message
           )
           VALUES ($1, $2, $3)
           RETURNING id, message, created_at, user_id`,
          [room.id, userId, message]
        );

        lastMessageAt.set(String(userId), now);

        const newMessage = formatMessage({
          ...result.rows[0],
          username: room.username,
          display_name: room.display_name
        });

        // نام رویداد و ساختار پیام مطابق مرورگر
        io.to(getChatRoom(roomCode)).emit(
          "chat:message",
          newMessage
        );

        callback({
          success: true,
          message: newMessage
        });
      } catch (error) {
        callback({
          success: false,
          message: error.message || "ارسال پیام انجام نشد."
        });
      }
    });
  });
}

module.exports = {
  registerChatSocket
};
