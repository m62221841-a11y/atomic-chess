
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

function getParticipants(roomCode) {
  const participants = voiceParticipants.get(roomCode);

  if (!participants) return [];

  return Array.from(participants.values());
}

function registerVoiceSocket(io) {
  io.on("connection", (socket) => {
    const userId = getSocketUserId(socket);

    if (!userId) {
      socket.disconnect(true);
      return;
    }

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

        const participant = {
          userId,
          socketId: socket.id,
          username: room.username,
          displayName: room.display_name,
          muted: true
        };

        participants.set(userId, participant);

        await socket.join(voiceRoom);

        const others = getParticipants(roomCode).filter(
          (item) => item.userId !== userId
        );

        callback({
          success: true,
          participants: others.map((item) => ({
            userId: item.userId,
            username: item.username,
            displayName: item.displayName,
            muted: item.muted
          }))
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

    socket.on("voice:signal", async (payload = {}, callback = () => {}) => {
      try {
        const roomCode = normalizeRoomCode(payload.roomCode);
        const targetUserId = String(payload.targetUserId || "");

        if (!roomCode || !targetUserId) {
          throw new Error("اطلاعات اتصال معتبر نیست.");
        }

        const participants = voiceParticipants.get(roomCode);

        if (!participants || !participants.has(userId)) {
          throw new Error("ابتدا وارد گفت‌وگوی صوتی شوید.");
        }

        const target = participants.get(targetUserId);

        if (!target) {
          throw new Error("بازیکن مقصد در گفت‌وگوی صوتی حضور ندارد.");
        }

        if (
          !payload.signal ||
          typeof payload.signal !== "object" ||
          Array.isArray(payload.signal)
        ) {
          throw new Error("اطلاعات WebRTC معتبر نیست.");
        }

        const signal = payload.signal;

        const allowedTypes = ["offer", "answer", "candidate"];

        if (!allowedTypes.includes(signal.type)) {
          throw new Error("نوع پیام WebRTC مجاز نیست.");
        }

        const serialized = JSON.stringify(signal);

        if (serialized.length > 20000) {
          throw new Error("حجم پیام اتصال بیش از حد مجاز است.");
        }

        io.to(target.socketId).emit("voice:signal", {
          fromUserId: userId,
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

    socket.on("voice:mute", (payload = {}, callback = () => {}) => {
      try {
        const roomCode = normalizeRoomCode(payload.roomCode);

        if (!roomCode) {
          throw new Error("کد اتاق معتبر نیست.");
        }

        const participants = voiceParticipants.get(roomCode);
        const participant = participants?.get(userId);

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

    socket.on("voice:leave", async (payload = {}, callback = () => {}) => {
      try {
        const roomCode = normalizeRoomCode(payload.roomCode);

        if (!roomCode) {
          throw new Error("کد اتاق معتبر نیست.");
        }

        const participants = voiceParticipants.get(roomCode);
        const participant = participants?.get(userId);

        if (participant?.socketId === socket.id) {
          participants.delete(userId);

          if (participants.size === 0) {
            voiceParticipants.delete(roomCode);
          }
        }

        await socket.leave(getVoiceRoom(roomCode));

        io.to(getVoiceRoom(roomCode)).emit("voice:participant-left", {
          userId
        });

        callback({ success: true });
      } catch (error) {
        callback({
          success: false,
          message: error.message
        });
      }
    });

    socket.on("disconnect", () => {
      for (const [roomCode, participants] of voiceParticipants.entries()) {
        const participant = participants.get(userId);

        if (participant?.socketId !== socket.id) {
          continue;
        }

        participants.delete(userId);

        if (participants.size === 0) {
          voiceParticipants.delete(roomCode);
        }

        io.to(getVoiceRoom(roomCode)).emit("voice:participant-left", {
          userId
        });
      }
    });
  });
}

module.exports = {
  registerVoiceSocket
};
