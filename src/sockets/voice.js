
const { pool } = require("../config/database");

const voiceParticipants = new Map();

function getSocketUserId(socket) {
  return socket.request?.session?.userId || null;
}

function getVoiceRoom(code) {
  return `voice:${code}`;
}

function normalizeRoomCode(code) {
  if (typeof code !== "string") return null;

  const normalized = code.trim().toUpperCase();

  return /^[A-F0-9]{6,8}$/.test(normalized)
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

function getParticipants(roomCode) {
  return voiceParticipants.get(roomCode) || new Map();
}

function removeParticipant(roomCode, userId, socketId, io) {
  const participants = voiceParticipants.get(roomCode);
  if (!participants) return;

  const participant = participants.get(userId);

  if (!participant || participant.socketId !== socketId) {
    return;
  }

  participants.delete(userId);

  io.to(getVoiceRoom(roomCode)).emit("voice:participant-left", {
    userId
  });

  if (participants.size === 0) {
    voiceParticipants.delete(roomCode);
  }
}

function registerVoiceSocket(io) {
  io.on("connection", (socket) => {
    const userId = getSocketUserId(socket);

    if (!userId) {
      socket.disconnect(true);
      return;
    }

    // ورود به گفت‌وگوی صوتی
    socket.on("voice:join", async (payload = {}, callback = () => {}) => {
      try {
        const roomCode = normalizeRoomCode(payload.roomCode);

        if (!roomCode) {
          throw new Error("کد اتاق معتبر نیست.");
        }

        const room = await getRoomAccess(roomCode, userId);

        if (!room) {
          throw new Error("شما عضو این اتاق نیستید.");
        }

        const voiceRoom = getVoiceRoom(roomCode);
        let participants = voiceParticipants.get(roomCode);

        if (!participants) {
          participants = new Map();
          voiceParticipants.set(roomCode, participants);
        }

        const existing = participants.get(userId);

        if (existing && existing.socketId !== socket.id) {
          throw new Error("این حساب در حال حاضر به گفت‌وگوی صوتی متصل است.");
        }

        const others = Array.from(participants.values())
          .filter((item) => item.userId !== userId)
          .map((item) => ({
            userId: item.userId,
            socketId: item.socketId,
            username: item.username,
            displayName: item.displayName,
            muted: item.muted
          }));

        const participant = {
          userId,
          socketId: socket.id,
          username: room.username,
          displayName: room.display_name,
          muted: true
        };

        participants.set(userId, participant);

        await socket.join(voiceRoom);

        callback({
          success: true,
          participants: others
        });

        socket.to(voiceRoom).emit("voice:participant-joined", {
          userId,
          username: participant.username,
          displayName: participant.displayName,
          muted: true
        });
      } catch (error) {
        callback({
          success: false,
          message: error.message || "ورود به گفت‌وگوی صوتی ناموفق بود."
        });
      }
    });

    // تبادل اطلاعات WebRTC
    socket.on("voice:signal", (payload = {}, callback = () => {}) => {
      try {
        const roomCode = normalizeRoomCode(payload.roomCode);

        if (!roomCode) {
          throw new Error("کد اتاق معتبر نیست.");
        }

        const participants = getParticipants(roomCode);
        const sender = participants.get(userId);

        if (!sender || sender.socketId !== socket.id) {
          throw new Error("ابتدا وارد گفت‌وگوی صوتی شوید.");
        }

        // کلاینت فعلی شناسه مقصد را با target می‌فرستد
        const targetId = String(payload.target || "");

        if (!targetId) {
          throw new Error("بازیکن مقصد مشخص نشده است.");
        }

        const target = Array.from(participants.values()).find(
          (item) =>
            item.socketId === targetId ||
            String(item.userId) === targetId
        );

        if (!target) {
          throw new Error("بازیکن مقصد در گفت‌وگوی صوتی حضور ندارد.");
        }

        const signal = payload.signal;

        if (
          !signal ||
          typeof signal !== "object" ||
          Array.isArray(signal)
        ) {
          throw new Error("اطلاعات WebRTC معتبر نیست.");
        }

        // کلاینت از description و candidate استفاده می‌کند
        const validSignal =
          signal.description?.type === "offer" ||
          signal.description?.type === "answer" ||
          Boolean(signal.candidate);

        if (!validSignal) {
          throw new Error("نوع پیام WebRTC معتبر نیست.");
        }

        if (JSON.stringify(signal).length > 20000) {
          throw new Error("حجم اطلاعات اتصال بیش از حد مجاز است.");
        }

        // ساختار from مطابق انتظار کلاینت
        io.to(target.socketId).emit("voice:signal", {
          from: socket.id,
          signal
        });

        callback({ success: true });
      } catch (error) {
        callback({
          success: false,
          message: error.message || "ارسال اطلاعات اتصال ناموفق بود."
        });
      }
    });

    // روشن و خاموش کردن میکروفون
    socket.on("voice:mute", (payload = {}, callback = () => {}) => {
      try {
        const roomCode = normalizeRoomCode(payload.roomCode);

        if (!roomCode) {
          throw new Error("کد اتاق معتبر نیست.");
        }

        const participants = getParticipants(roomCode);
        const participant = participants.get(userId);

        if (!participant || participant.socketId !== socket.id) {
          throw new Error("ابتدا وارد گفت‌وگوی صوتی شوید.");
        }

        if (typeof payload.muted !== "boolean") {
          throw new Error("وضعیت میکروفون معتبر نیست.");
        }

        participant.muted = payload.muted;

        io.to(getVoiceRoom(roomCode)).emit("voice:mute-changed", {
          userId,
          muted: participant.muted
        });

        callback({
          success: true,
          muted: participant.muted
        });
      } catch (error) {
        callback({
          success: false,
          message: error.message
        });
      }
    });

    // خروج از گفت‌وگوی صوتی
    socket.on("voice:leave", async (payload = {}, callback = () => {}) => {
      try {
        let roomCode = normalizeRoomCode(payload.roomCode);

        // اگر کلاینت کد اتاق را نفرستاد، اتاق را پیدا می‌کنیم
        if (!roomCode) {
          for (const [code, participants] of voiceParticipants.entries()) {
            const participant = participants.get(userId);

            if (participant?.socketId === socket.id) {
              roomCode = code;
              break;
            }
          }
        }

        if (roomCode) {
          removeParticipant(roomCode, userId, socket.id, io);
          await socket.leave(getVoiceRoom(roomCode));
        }

        callback({ success: true });
      } catch (error) {
        callback({
          success: false,
          message: error.message || "خروج از گفت‌وگوی صوتی ناموفق بود."
        });
      }
    });

    // پاک‌سازی هنگام قطع اتصال
    socket.on("disconnect", () => {
      for (const [roomCode] of voiceParticipants.entries()) {
        removeParticipant(roomCode, userId, socket.id, io);
      }
    });
  });
}

module.exports = {
  registerVoiceSocket
};
