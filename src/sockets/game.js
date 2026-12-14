
const { pool } = require("../config/database");
const {
  createGame,
  loadGame,
  getGameState,
  playMove
} = require("../services/chess");

const drawOffers = new Map();

function getSocketUserId(socket) {
  return socket.request?.session?.userId || null;
}

function getGameRoom(code) {
  return `game:${code}`;
}

function getGameResult(game) {
  if (!game.isGameOver()) {
    return null;
  }

  if (game.isCheckmate()) {
    return {
      result: game.turn() === "w" ? "0-1" : "1-0",
      reason: "checkmate"
    };
  }

  return {
    result: "1/2-1/2",
    reason: game.isStalemate()
      ? "stalemate"
      : game.isThreefoldRepetition()
        ? "threefold_repetition"
        : game.isInsufficientMaterial()
          ? "insufficient_material"
          : "draw"
  };
}

async function getRoomAndPlayer(roomCode, userId) {
  const result = await pool.query(
    `SELECT *
     FROM rooms
     WHERE room_code = $1`,
    [roomCode]
  );

  const room = result.rows[0];

  if (!room) {
    throw new Error("اتاق پیدا نشد.");
  }

  const isWhite = String(room.white_player_id) === String(userId);
  const isBlack = String(room.black_player_id) === String(userId);

  if (!isWhite && !isBlack) {
    throw new Error("شما بازیکن این اتاق نیستید.");
  }

  return {
    room,
    color: isWhite ? "white" : "black"
  };
}

async function getOrCreateGame(room) {
  const existing = await pool.query(
    `SELECT *
     FROM games
     WHERE room_id = $1
       AND status = 'playing'
     ORDER BY started_at DESC
     LIMIT 1`,
    [room.id]
  );

  if (existing.rows[0]) {
    return existing.rows[0];
  }

  const chess = createGame();
  const state = getGameState(chess);

  const created = await pool.query(
    `INSERT INTO games (
       room_id,
       white_player_id,
       black_player_id,
       fen,
       pgn,
       turn,
       status,
       started_at
     )
     VALUES ($1, $2, $3, $4, $5, $6, 'playing', NOW())
     RETURNING *`,
    [
      room.id,
      room.white_player_id,
      room.black_player_id,
      state.fen,
      state.pgn,
      state.turn
    ]
  );

  return created.rows[0];
}

function registerGameSocket(io) {
  io.on("connection", (socket) => {
    const userId = getSocketUserId(socket);

    if (!userId) {
      socket.disconnect(true);
      return;
    }

    socket.on("game:join", async (payload = {}, callback = () => {}) => {
      try {
        const roomCode = String(payload.roomCode || "")
          .trim()
          .toUpperCase();

        if (!/^[A-F0-9]{8}$/.test(roomCode)) {
          throw new Error("کد اتاق معتبر نیست.");
        }

        const { room, color } = await getRoomAndPlayer(
          roomCode,
          userId
        );

        if (!room.white_player_id || !room.black_player_id) {
          throw new Error("هنوز هر دو بازیکن وارد اتاق نشده‌اند.");
        }

        if (room.status === "closed" || room.status === "finished") {
          throw new Error("این اتاق دیگر فعال نیست.");
        }

        const gameRow = await getOrCreateGame(room);
        const chess = loadGame(gameRow.fen);

        await socket.join(getGameRoom(roomCode));

        callback({
          success: true,
          color,
          roomCode,
          game: getGameState(chess),
          pgn: gameRow.pgn
        });

        socket.to(getGameRoom(roomCode)).emit("game:player-connected", {
          userId,
          color
        });
      } catch (error) {
        callback({
          success: false,
          message: error.message || "ورود به بازی انجام نشد."
        });
      }
    });

    socket.on("game:move", async (payload = {}, callback = () => {}) => {
      const client = await pool.connect();

      try {
        const roomCode = String(payload.roomCode || "")
          .trim()
          .toUpperCase();

        if (!/^[A-F0-9]{8}$/.test(roomCode)) {
          throw new Error("کد اتاق معتبر نیست.");
        }

        await client.query("BEGIN");

        const roomResult = await client.query(
          `SELECT *
           FROM rooms
           WHERE room_code = $1
           FOR UPDATE`,
          [roomCode]
        );

        const room = roomResult.rows[0];

        if (!room) {
          throw new Error("اتاق پیدا نشد.");
        }

        const isWhite = String(room.white_player_id) === String(userId);
        const isBlack = String(room.black_player_id) === String(userId);

        if (!isWhite && !isBlack) {
          throw new Error("شما بازیکن این اتاق نیستید.");
        }

        const gameResult = await client.query(
          `SELECT *
           FROM games
           WHERE room_id = $1
             AND status = 'playing'
           ORDER BY started_at DESC
           LIMIT 1
           FOR UPDATE`,
          [room.id]
        );

        const gameRow = gameResult.rows[0];

        if (!gameRow) {
          throw new Error("بازی فعالی پیدا نشد.");
        }

        const chess = loadGame(gameRow.fen);
        const expectedColor = chess.turn() === "w" ? "white" : "black";
        const playerColor = isWhite ? "white" : "black";

        if (playerColor !== expectedColor) {
          throw new Error("الان نوبت شما نیست.");
        }

        const move = playMove(chess, {
          from: payload.from,
          to: payload.to,
          promotion: payload.promotion
        });

        const state = getGameState(chess);
        const outcome = getGameResult(chess);

        const moveNumber = chess.history().length;

        await client.query(
          `INSERT INTO game_moves (
             game_id,
             move_number,
             player_id,
             san,
             from_square,
             to_square,
             promotion,
             fen_after
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [
            gameRow.id,
            moveNumber,
            userId,
            move.san,
            move.from,
            move.to,
            move.promotion || null,
            state.fen
          ]
        );

        await client.query(
          `UPDATE games
           SET fen = $1,
               pgn = $2,
               turn = $3,
               status = $4,
               result = $5,
               ended_at = CASE WHEN $4 = 'finished' THEN NOW() ELSE ended_at END
           WHERE id = $6`,
          [
            state.fen,
            state.pgn,
            state.turn,
            outcome ? "finished" : "playing",
            outcome?.result || null,
            gameRow.id
          ]
        );

        if (outcome) {
          await client.query(
            `UPDATE rooms
             SET status = 'finished'
             WHERE id = $1`,
            [room.id]
          );
        }

        await client.query("COMMIT");

        drawOffers.delete(roomCode);

        io.to(getGameRoom(roomCode)).emit("game:updated", {
          move,
          game: state,
          outcome
        });

        callback({
          success: true,
          move,
          game: state,
          outcome
        });
      } catch (error) {
        await client.query("ROLLBACK");

        callback({
          success: false,
          message: error.message || "ثبت حرکت انجام نشد."
        });
      } finally {
        client.release();
      }
    });

    socket.on("game:offer-draw", async (payload = {}, callback = () => {}) => {
      try {
        const roomCode = String(payload.roomCode || "")
          .trim()
          .toUpperCase();

        const { color } = await getRoomAndPlayer(roomCode, userId);

        if (drawOffers.has(roomCode)) {
          throw new Error("یک پیشنهاد مساوی در حال بررسی است.");
        }

        drawOffers.set(roomCode, {
          offeredBy: userId,
          color
        });

        socket.to(getGameRoom(roomCode)).emit("game:draw-offered", {
          userId,
          color
        });

        callback({ success: true });
      } catch (error) {
        callback({
          success: false,
          message: error.message
        });
      }
    });

    socket.on("game:respond-draw", async (payload = {}, callback = () => {}) => {
      try {
        const roomCode = String(payload.roomCode || "")
          .trim()
          .toUpperCase();

        const offer = drawOffers.get(roomCode);

        if (!offer) {
          throw new Error("پیشنهاد مساوی فعالی وجود ندارد.");
        }

        const { room, color } = await getRoomAndPlayer(roomCode, userId);

        if (String(offer.offeredBy) === String(userId)) {
          throw new Error("نمی‌توانید به پیشنهاد خودتان پاسخ دهید.");
        }

        if (payload.accept !== true) {
          drawOffers.delete(roomCode);

          io.to(getGameRoom(roomCode)).emit("game:draw-declined", {
            userId
          });

          callback({ success: true, accepted: false });
          return;
        }

        const result = await pool.query(
          `UPDATE games
           SET status = 'finished',
               result = '1/2-1/2',
               ended_at = NOW()
           WHERE room_id = $1
             AND status = 'playing'
           RETURNING id`,
          [room.id]
        );

        if (!result.rows[0]) {
          throw new Error("بازی فعالی برای مساوی کردن پیدا نشد.");
        }

        await pool.query(
          `UPDATE rooms
           SET status = 'finished'
           WHERE id = $1`,
          [room.id]
        );

        drawOffers.delete(roomCode);

        io.to(getGameRoom(roomCode)).emit("game:finished", {
          result: "1/2-1/2",
          reason: "agreement"
        });

        callback({ success: true, accepted: true });
      } catch (error) {
        callback({
          success: false,
          message: error.message
        });
      }
    });

    socket.on("game:resign", async (payload = {}, callback = () => {}) => {
      try {
        const roomCode = String(payload.roomCode || "")
          .trim()
          .toUpperCase();

        const { room, color } = await getRoomAndPlayer(roomCode, userId);

        const result = color === "white" ? "0-1" : "1-0";

        const updated = await pool.query(
          `UPDATE games
           SET status = 'finished',
               result = $1,
               ended_at = NOW()
           WHERE room_id = $2
             AND status = 'playing'
           RETURNING id`,
          [result, room.id]
        );

        if (!updated.rows[0]) {
          throw new Error("بازی فعالی برای تسلیم شدن پیدا نشد.");
        }

        await pool.query(
          `UPDATE rooms
           SET status = 'finished'
           WHERE id = $1`,
          [room.id]
        );

        drawOffers.delete(roomCode);

        io.to(getGameRoom(roomCode)).emit("game:finished", {
          result,
          reason: "resignation",
          resignedBy: userId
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
      socket.rooms.forEach((roomName) => {
        if (roomName.startsWith("game:")) {
          socket.to(roomName).emit("game:player-disconnected", {
            userId
          });
        }
      });
    });
  });
}

module.exports = {
  registerGameSocket
};
