const { pool } = require("../config/database");

const MAX_SIGNAL_SIZE = 12000;

function normalizeRoomCode(code) {
  const value = String(code || "").trim().toUpperCase();

  if (!/^[A-F0-9]{8}$/.test(value)) {
    throw new Error("کد اتاق معتبر نیست.");
  }

  return value;
}

function voiceRoom(code) {
  return `voice:${code}`;
}

function reply(callback, data) {
  if (typeof callback === "function") {
    callback(data);
  }
}

async function isRoomPlayer(roomCode, userId) {
  const result = await pool.query(
    `SELECT id
     FROM rooms
     WHERE room_code = $1
       AND (
         white_player_id = $2
         OR black_player_id = $2
       )
       AND status NOT IN ('closed', 'finished')`,
    [roomCode, userId]
  );

  return result.rows.length > 0;
}

function registerVoiceSocket(io) {
  const participants = new Map();

  function removeParticipant(socketId) {
    const participant = participants.get(socketId);

    if (!participant) return;

    participants.delete(socketId);

    const roomParticipants =
      participants.get(participant.roomCode);

    io.to(voiceRoom(participant.roomCode)).emit(
      "voice:participant-left",
      {
        userId: participant.userId
      }
    );
  }

  io.on("connection", (socket) => {
    const userId = socket.request?.session?.userId;

    if (!userId) {
      return;
    }

    // ورود به گفت‌وگوی صوتی
    socket.on("voice:join", async (payload = {}, callback) => {
      try {
        const roomCode = normalizeRoomCode(payload.roomCode);

        const allowed = await isRoomPlayer(roomCode, userId);

        if (!allowed) {
          throw new Error("شما اجازه ورود به گفت‌وگوی صوتی این اتاق را ندارید.");
        }

        // اگر قبلاً در اتاق دیگری بوده، ابتدا خارج شود
        removeParticipant(socket.id);

        const roomName = voiceRoom(roomCode);

        const existingParticipants = Array.from(
          participants.entries()
        )
          .filter(([id, item]) => {
            return (
              id !== socket.id &&
              item.roomCode === roomCode
            );
          })
          .map(([id, item]) => ({
            socketId: id,
            userId: item.userId,
            muted: item.muted
          }));

        participants.set(socket.id, {
          userId,
          roomCode,
          muted: false
        });

        await socket.join(roomName);

        socket.to(roomName).emit("voice:participant-joined", {
          socketId: socket.id,
          userId,
          muted: false
        });

        reply(callback, {
          success: true,
          participants: existingParticipants
        });
      } catch (error) {
        reply(callback, {
          success: false,
          message: error.message || "ورود به گفت‌وگوی صوتی انجام نشد."
        });
      }
    });

    // ارسال سیگنال WebRTC
    socket.on("voice:signal", (payload = {}, callback) => {
      try {
        const participant = participants.get(socket.id);

        if (!participant) {
          throw new Error("ابتدا وارد گفت‌وگوی صوتی شو.");
        }

        const target = String(payload.target || "");
        const signal = payload.signal;

        if (!target || target === socket.id) {
          throw new Error("گیرنده سیگنال معتبر نیست.");
        }

        if (!signal || typeof signal !== "object") {
          throw new Error("سیگنال معتبر نیست.");
        }

        const signalText = JSON.stringify(signal);

        if (signalText.length > MAX_SIGNAL_SIZE) {
          throw new Error("حجم سیگنال بیش از حد مجاز است.");
        }

        const targetParticipant = participants.get(target);

        if (
          !targetParticipant ||
          targetParticipant.roomCode !== participant.roomCode
        ) {
          throw new Error("بازیکن مقصد در این گفت‌وگو حضور ندارد.");
        }

        io.to(target).emit("voice:signal", {
          from: socket.id,
          userId,
          signal
        });

        reply(callback, { success: true });
      } catch (error) {
        reply(callback, {
          success: false,
          message: error.message
        });
      }
    });

    // تغییر وضعیت میکروفون
    socket.on("voice:mute", (payload = {}, callback) => {
      try {
        const participant = participants.get(socket.id);

        if (!participant) {
          throw new Error("ابتدا وارد گفت‌وگوی صوتی شو.");
        }

        const muted = payload.muted === true;

        participant.muted = muted;

        io.to(voiceRoom(participant.roomCode)).emit(
          "voice:mute-changed",
          {
            userId,
            muted
          }
        );

        reply(callback, {
          success: true,
          muted
        });
      } catch (error) {
        reply(callback, {
          success: false,
          message: error.message
        });
      }
    });

    // خروج از گفت‌وگوی صوتی
    socket.on("voice:leave", (callback) => {
      const participant = participants.get(socket.id);

      if (participant) {
        socket.leave(voiceRoom(participant.roomCode));
        removeParticipant(socket.id);
      }

      reply(callback, { success: true });
    });

    // قطع اتصال
    socket.on("disconnect", () => {
      removeParticipant(socket.id);
    });
  });
}

module.exports = {
  registerVoiceSocket
};
