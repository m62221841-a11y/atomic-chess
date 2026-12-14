const { pool } = require("../config/database");

const {
  createGame,
  loadGame,
  getGameState,
  getGameResult,
  playMove,
  getLegalMoves
} = require("../services/chess");

const drawOffers = new Map();

function getSocketUserId(socket) {
  return socket.request?.session?.userId || null;
}

function getGameRoom(code) {
  return `game:${code}`;
}

function normalizeCode(code) {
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

function getPlayerColor(room, userId) {
  if (String(room.white_player_id) === String(userId)) {
    return "white";
  }

  if (String(room.black_player_id) === String(userId)) {
    return "black";
  }

  return null;
}

async function getRoomAndPlayer(roomCode, userId, client = pool) {
  const result = await client.query(
    `SELECT *
     FROM rooms
     WHERE room_code = $1`,
    [roomCode]
  );

  const room = result.rows[0];

  if (!room) {
    throw new Error("اتاق پیدا نشد.");
  }

  const color = getPlayerColor(room, userId);

  if (!color) {
    throw new Error("شما بازیکن این اتاق نیستید.");
  }

  return { room, color };
}

async function getOrCreateGame(client, room) {
  const existing = await client.query(
    `SELECT *
     FROM games
     WHERE room_id = $1
       AND status = 'playing'
     ORDER BY started_at DESC
     LIMIT 1
     FOR UPDATE`,
    [room.id]
  );

  if (existing.rows[0]) {
    return existing.rows[0];
  }

  const chess = createGame();

  const created = await client.query(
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
      chess.fen(),
      chess.pgn(),
      chess.turn()
    ]
  );

  return created.rows[0];
}

function getOutcomeForResignation(color) {
  return color === "white" ? "black_win" : "white_win";
}

async function finishGame(roomId, result) {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const gameResult = await client.query(
      `SELECT id
       FROM games
       WHERE room_id = $1
         AND status = 'playing'
       ORDER BY started_at DESC
       LIMIT 1
       FOR UPDATE`,
      [roomId]
    );

    const game = gameResult.rows[0];

    if (!game) {
      throw new Error("بازی فعالی پیدا نشد.");
    }

    await client.query(
      `UPDATE games
       SET status = 'finished',
           result = $1,
           ended_at = NOW()
       WHERE id = $2`,
      [result, game.id]
    );

    await client.query(
      `UPDATE rooms
       SET status = 'finished'
       WHERE id = $1`,
      [roomId]
    );

    await client.query("COMMIT");

    return game.id;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

function registerGameSocket(io) {
  io.on("connection", (socket) => {
    const userId = getSocketUserId(socket);

    if (!userId) {
      socket.disconnect(true);
      return;
    }

    // ورود به صفحه بازی
    socket.on("game:join", async (payload = {}, callback) => {
      try {
        const roomCode = normalizeCode(payload.roomCode);

        const client = await pool.connect();

        let room;
        let gameRow;

        try {
          await client.query("BEGIN");

          const roomResult = await client.query(
            `SELECT *
             FROM rooms
             WHERE room_code = $1
             FOR UPDATE`,
            [roomCode]
          );

          room = roomResult.rows[0];

          if (!room) {
            throw new Error("اتاق پیدا نشد.");
          }

          const color = getPlayerColor(room, userId);

          if (!color) {
            throw new Error("شما عضو این اتاق نیستید.");
          }

          if (!room.white_player_id || !room.black_player_id) {
            throw new Error("هنوز هر دو بازیکن وارد اتاق نشده‌اند.");
          }

          if (["closed", "finished"].includes(room.status)) {
            throw new Error("این اتاق دیگر فعال نیست.");
          }

          gameRow = await getOrCreateGame(client, room);

          await client.query("COMMIT");

          room.playerColor = color;
        } catch (error) {
          await client.query("ROLLBACK");
          throw error;
        } finally {
          client.release();
        }

        const chess = loadGame(gameRow.fen);

        await socket.join(getGameRoom(roomCode));

        reply(callback, {
          success: true,
          roomCode,
          color: room.playerColor,
          game: getGameState(chess),
          pgn: gameRow.pgn
        });

        socket.to(getGameRoom(roomCode)).emit(
          "game:player-connected",
          {
            userId,
            color: room.playerColor
          }
        );
      } catch (error) {
        reply(callback, {
          success: false,
          message: error.message || "ورود به بازی انجام نشد."
        });
      }
    });

    // دریافت حرکت‌های مجاز
    socket.on("game:legal-moves", async (payload = {}, callback) => {
      try {
        const roomCode = normalizeCode(payload.roomCode);
        const { room, color } = await getRoomAndPlayer(
          roomCode,
          userId
        );

        const result = await pool.query(
          `SELECT fen
           FROM games
           WHERE room_id = $1
             AND status = 'playing'
           ORDER BY started_at DESC
           LIMIT 1`,
          [room.id]
        );

        if (!result.rows[0]) {
          throw new Error("بازی فعالی پیدا نشد.");
        }

        const chess = loadGame(result.rows[0].fen);

        if (
          (chess.turn() === "w" ? "white" : "black") !== color
        ) {
          throw new Error("الان نوبت شما نیست.");
        }

        reply(callback, {
          success: true,
          moves: getLegalMoves(chess, payload.square || null)
        });
      } catch (error) {
        reply(callback, {
          success: false,
          message: error.message
        });
      }
    });

    // ثبت حرکت
    socket.on("game:move", async (payload = {}, callback) => {
      const client = await pool.connect();
      let transactionStarted = false;

      try {
        const roomCode = normalizeCode(payload.roomCode);

        await client.query("BEGIN");
        transactionStarted = true;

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

        const color = getPlayerColor(room, userId);

        if (!color) {
          throw new Error("شما عضو این اتاق نیستید.");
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

        const currentTurn =
          chess.turn() === "w" ? "white" : "black";

        if (currentTurn !== color) {
          throw new Error("الان نوبت شما نیست.");
        }

        const moveResult = playMove(chess, {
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
            moveResult.move.san,
            moveResult.move.from,
            moveResult.move.to,
            moveResult.move.promotion || null,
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
               ended_at = CASE
                 WHEN $4 = 'finished' THEN NOW()
                 ELSE ended_at
               END
           WHERE id = $6`,
          [
            state.fen,
            state.pgn,
            chess.turn(),
            outcome.finished ? "finished" : "playing",
            outcome.finished ? outcome.result : null,
            gameRow.id
          ]
        );

        if (outcome.finished) {
          await client.query(
            `UPDATE rooms
             SET status = 'finished'
             WHERE id = $1`,
            [room.id]
          );
        }

        await client.query("COMMIT");
        transactionStarted = false;

        drawOffers.delete(roomCode);

        const update = {
          move: moveResult.move,
          game: state,
          outcome: outcome.finished ? outcome : null
        };

        io.to(getGameRoom(roomCode)).emit("game:updated", update);

        reply(callback, {
          success: true,
          ...update
        });
      } catch (error) {
        if (transactionStarted) {
          await client.query("ROLLBACK").catch(() => {});
        }

        reply(callback, {
          success: false,
          message: error.message || "ثبت حرکت انجام نشد."
        });
      } finally {
        client.release();
      }
    });

    // پیشنهاد مساوی
    socket.on("game:offer-draw", async (payload = {}, callback) => {
      try {
        const roomCode = normalizeCode(payload.roomCode);
        const { room, color } = await getRoomAndPlayer(
          roomCode,
          userId
        );

        if (room.status !== "playing") {
          throw new Error("این بازی در حال اجرا نیست.");
        }

        const currentOffer = drawOffers.get(roomCode);

        if (
          currentOffer &&
          Date.now() - currentOffer.createdAt < 60000
        ) {
          throw new Error("یک پیشنهاد مساوی در حال بررسی است.");
        }

        drawOffers.set(roomCode, {
          offeredBy: userId,
          color,
          createdAt: Date.now()
        });

        socket.to(getGameRoom(roomCode)).emit(
          "game:draw-offered",
          {
            userId,
            color
          }
        );

        reply(callback, { success: true });
      } catch (error) {
        reply(callback, {
          success: false,
          message: error.message
        });
      }
    });

    // پاسخ به پیشنهاد مساوی
    socket.on("game:respond-draw", async (payload = {}, callback) => {
      try {
        const roomCode = normalizeCode(payload.roomCode);
        const offer = drawOffers.get(roomCode);

        if (!offer) {
          throw new Error("پیشنهاد مساوی فعالی وجود ندارد.");
        }

        const { room } = await getRoomAndPlayer(
          roomCode,
          userId
        );

        if (String(offer.offeredBy) === String(userId)) {
          throw new Error("نمی‌توانید به پیشنهاد خودتان پاسخ دهید.");
        }

        if (payload.accept !== true) {
          drawOffers.delete(roomCode);

          io.to(getGameRoom(roomCode)).emit(
            "game:draw-declined",
            { userId }
          );

          reply(callback, {
            success: true,
            accepted: false
          });

          return;
        }

        await finishGame(room.id, "draw");

        drawOffers.delete(roomCode);

        io.to(getGameRoom(roomCode)).emit("game:finished", {
          result: "draw",
          reason: "agreement"
        });

        reply(callback, {
          success: true,
          accepted: true
        });
      } catch (error) {
        reply(callback, {
          success: false,
          message: error.message
        });
      }
    });

    // تسلیم شدن
    socket.on("game:resign", async (payload = {}, callback) => {
      try {
        const roomCode = normalizeCode(payload.roomCode);

        const { room, color } = await getRoomAndPlayer(
          roomCode,
          userId
        );

        const result = getOutcomeForResignation(color);

        await finishGame(room.id, result);

        drawOffers.delete(roomCode);

        io.to(getGameRoom(roomCode)).emit("game:finished", {
          result,
          reason: "resignation",
          resignedBy: userId
        });

        reply(callback, { success: true });
      } catch (error) {
        reply(callback, {
          success: false,
          message: error.message
        });
      }
    });

    // خروج بازیکن از اتصال
    socket.on("disconnect", () => {
      for (const roomName of socket.rooms) {
        if (roomName.startsWith("game:")) {
          socket.to(roomName).emit(
            "game:player-disconnected",
            { userId }
          );
        }
      }
    });
  });
}

module.exports = {
  registerGameSocket
};
