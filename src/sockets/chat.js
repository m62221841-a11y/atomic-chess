
const { pool } = require("../config/database");

const MAX_MESSAGE_LENGTH = 500;
const HISTORY_LIMIT = 50;
const MESSAGE_COOLDOWN_MS = 800;
const RATE_LIMIT_CLEANUP_AGE = 10 * 60 * 1000;

const lastMessageAt = new Map();

// -----------------------------
// Helpers
// -----------------------------

function getSocketUserId(socket) {
  return socket.request?.session?.userId || null;
}

function getChatRoom(code) {
  return `game:${code}`;
}

function normalizeRoomCode(code) {
  if (typeof code !== "string") return null;

  const normalized = code.trim().toUpperCase();

  return /^[A-F0-9]{6,8}$/.test(normalized)
    ? normalized
    : null;
}

function sendAck(callback, data) {
  if (typeof callback === "function") {
    callback(data);
  }
}

function formatMessage(row) {
  return {
    id: row.id,
    userId: row.user_id,
    username: row.username || "",
    displayName:
      row.display_name || row.username || "بازیکن",
    message: row.message,
    createdAt: row.created_at
  };
}

// -----------------------------
// Room access
// -----------------------------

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

// -----------------------------
// Rate limit
// -----------------------------

function checkMessageCooldown(userId) {
  const key = String(userId);
  const now = Date.now();

  const lastSent = lastMessageAt.get(key) || 0;

  if (now - lastSent < MESSAGE_COOLDOWN_MS) {
    throw new Error("کمی صبر کن و دوباره پیام بفرست.");
  }

  // زمان را پیش از عملیات دیتابیس ثبت می‌کنیم
  // تا ارسال هم‌زمان چند پیام محدودیت را دور نزند.
  lastMessageAt.set(key, now);

  // پاک‌سازی ورودی‌های قدیمی برای جلوگیری از رشد بی‌نهایت Map
  if (lastMessageAt.size > 5000) {
    for (const [id, timestamp] of lastMessageAt) {
      if (now - timestamp > RATE_LIMIT_CLEANUP_AGE) {
        lastMessageAt.delete(id);
      }
    }
  }
}

// -----------------------------
// Chat socket
// -----------------------------

function registerChatSocket(io) {
  io.on("connection", (socket) => {
    const userId = getSocketUserId(socket);

    if (!userId) {
      socket.disconnect(true);
      return;
    }

    // -----------------------------
    // Chat history
    // -----------------------------

    socket.on("chat:history", async (payload = {}, callback) => {
      try {
        const roomCode = normalizeRoomCode(payload.roomCode);

        if (!roomCode) {
          throw new Error("کد اتاق معتبر نیست.");
        }

        const room = await getRoomAccess(roomCode, userId);

        if (!room) {
          throw new Error(
            "شما اجازه مشاهده چت این اتاق را ندارید."
          );
        }

        // Join only after participant access has been verified.
        await socket.join(getChatRoom(roomCode));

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

        sendAck(callback, {
          success: true,
          messages: result.rows
            .reverse()
            .map(formatMessage)
        });

      } catch (error) {
        sendAck(callback, {
          success: false,
          message:
            error.message || "دریافت پیام‌ها ناموفق بود."
        });
      }
    });

    // -----------------------------
    // Send message
    // -----------------------------

    socket.on("chat:send", async (payload = {}, callback) => {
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

        const room = await getRoomAccess(roomCode, userId);

        if (!room) {
          throw new Error("شما عضو این اتاق نیستید.");
        }

        // Ensure the sender receives live messages from this room.
        await socket.join(getChatRoom(roomCode));

        checkMessageCooldown(userId);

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

        const newMessage = formatMessage({
          ...result.rows[0],
          username: room.username,
          display_name: room.display_name
        });

        // ارسال پیام برای تمام اعضای متصل به اتاق
        io.to(getChatRoom(roomCode)).emit(
          "chat:message",
          newMessage
        );

        // پاسخ به فرستنده
        sendAck(callback, {
          success: true,
          message: newMessage
        });

      } catch (error) {
        sendAck(callback, {
          success: false,
          message:
            error.message || "ارسال پیام انجام نشد."
        });
      }
    });
  });
}

module.exports = {
  registerChatSocket
};
