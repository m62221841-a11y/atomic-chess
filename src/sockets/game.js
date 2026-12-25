
"use strict";

const { pool } = require("../config/database");
const crypto = require("crypto");

const {
  createGame,
  loadGame,
  getGameState,
  getGameResult,
  playMove,
  getLegalMoves
} = require("../services/chess");

const {
  parseTimeControl,
  getClockSnapshot,
  getExpiredColor
} = require("../services/clock");

const drawOffers = new Map();
const takebackOffers = new Map();
const rematchOffers = new Map();
const ELO_K_FACTOR = 32;

// -----------------------------
// Helpers
// -----------------------------

function getSocketUserId(socket) {
  return socket.request?.session?.userId || null;
}

function getGameRoom(code) {
  return `game:${code}`;
}

function normalizeCode(code) {
  const value = String(code || "").trim().toUpperCase();

  if (!/^[A-F0-9]{6,8}$/.test(value)) {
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
    const current = existing.rows[0];
    if (current.white_time_ms == null || current.black_time_ms == null) {
      const control = room.time_control || current.time_control || "10+0";
      const baseMs = parseTimeControl(control).baseMs;
      const updated = await client.query(
        `UPDATE games
         SET time_control = $1,
             white_time_ms = COALESCE(white_time_ms, $2),
             black_time_ms = COALESCE(black_time_ms, $2),
             last_move_at = COALESCE(last_move_at, started_at, NOW())
         WHERE id = $3
         RETURNING *`,
        [control, baseMs, current.id]
      );
      return updated.rows[0];
    }
    return current;
  }

  const chess = createGame();

  const created = await client.query(
    `INSERT INTO games (
       room_id, white_player_id, black_player_id, fen, pgn, turn, status,
       time_control, white_time_ms, black_time_ms, last_move_at, started_at
     )
     VALUES ($1, $2, $3, $4, $5, $6, 'playing', $7, $8, $8, NOW(), NOW())
     RETURNING *`,
    [
      room.id,
      room.white_player_id,
      room.black_player_id,
      chess.fen(),
      chess.pgn(),
      chess.turn(),
      room.time_control || "10+0",
      parseTimeControl(room.time_control).baseMs
    ]
  );

  return created.rows[0];
}

function getOutcomeForResignation(color) {
  return color === "white" ? "black_win" : "white_win";
}

// -----------------------------
// Elo rating
// -----------------------------

function getExpectedScore(playerRating, opponentRating) {
  return 1 / (
    1 + Math.pow(10, (opponentRating - playerRating) / 400)
  );
}

function getResultScores(result) {
  if (result === "white_win" || result === "1-0") {
    return { white: 1, black: 0 };
  }

  if (result === "black_win" || result === "0-1") {
    return { white: 0, black: 1 };
  }

  if (
    result === "draw" ||
    result === "1/2-1/2"
  ) {
    return { white: 0.5, black: 0.5 };
  }

  throw new Error("نتیجه بازی برای محاسبه امتیاز معتبر نیست.");
}

async function updatePlayerRatings(client, game, result) {
  const whiteId = game.white_player_id;
  const blackId = game.black_player_id;

  if (!whiteId || !blackId) {
    return null;
  }

  const scores = getResultScores(result);

  const usersResult = await client.query(
    `SELECT id, rating
     FROM users
     WHERE id = ANY($1::bigint[])
     ORDER BY id
     FOR UPDATE`,
    [[whiteId, blackId]]
  );

  const users = new Map(
    usersResult.rows.map((user) => [
      String(user.id),
      user
    ])
  );

  const white = users.get(String(whiteId));
  const black = users.get(String(blackId));

  if (!white || !black) {
    throw new Error("اطلاعات یکی از بازیکنان برای ثبت نتیجه پیدا نشد.");
  }

  const whiteOldRating = Number(white.rating);
  const blackOldRating = Number(black.rating);

  const whiteExpected = getExpectedScore(
    whiteOldRating,
    blackOldRating
  );

  const blackExpected = getExpectedScore(
    blackOldRating,
    whiteOldRating
  );

  const whiteNewRating = Math.round(
    whiteOldRating +
    ELO_K_FACTOR * (scores.white - whiteExpected)
  );

  const blackNewRating = Math.round(
    blackOldRating +
    ELO_K_FACTOR * (scores.black - blackExpected)
  );

  const updates = [
    {
      id: whiteId,
      oldRating: whiteOldRating,
      newRating: whiteNewRating,
      won: scores.white === 1 ? 1 : 0,
      lost: scores.white === 0 ? 1 : 0,
      drawn: scores.white === 0.5 ? 1 : 0
    },
    {
      id: blackId,
      oldRating: blackOldRating,
      newRating: blackNewRating,
      won: scores.black === 1 ? 1 : 0,
      lost: scores.black === 0 ? 1 : 0,
      drawn: scores.black === 0.5 ? 1 : 0
    }
  ];

  for (const player of updates) {
    await client.query(
      `UPDATE users
       SET rating = $1,
           games_played = games_played + 1,
           games_won = games_won + $2,
           games_lost = games_lost + $3,
           games_drawn = games_drawn + $4
       WHERE id = $5`,
      [
        player.newRating,
        player.won,
        player.lost,
        player.drawn,
        player.id
      ]
    );

    await client.query(
      `INSERT INTO rating_history (
         user_id,
         game_id,
         old_rating,
         new_rating
       )
       VALUES ($1, $2, $3, $4)`,
      [
        player.id,
        game.id,
        player.oldRating,
        player.newRating
      ]
    );
  }

  return {
    white: {
      oldRating: whiteOldRating,
      newRating: whiteNewRating
    },
    black: {
      oldRating: blackOldRating,
      newRating: blackNewRating
    }
  };
}


async function completeTournamentMatch(client, roomId, result) {
  const matchResult = await client.query(
    "SELECT tournament_id, round_number, white_player_id, black_player_id FROM tournament_matches WHERE room_id = $1 FOR UPDATE",
    [roomId]
  );
  const match = matchResult.rows[0];
  if (!match) return;

  const winnerId = result === "white_win" ? match.white_player_id
    : result === "black_win" ? match.black_player_id : null;

  const updated = await client.query(
    "UPDATE tournament_matches SET status='finished', result=$1, winner_id=$2, finished_at=NOW() WHERE room_id=$3 AND status='pending'",
    [result, winnerId, roomId]
  );
  if (!updated.rowCount) return;

  const tournamentResult = await client.query(
    "SELECT id, owner_id, time_control, format FROM tournaments WHERE id=$1 FOR UPDATE",
    [match.tournament_id]
  );
  const tournament = tournamentResult.rows[0];
  if (!tournament) return;

  if (tournament.format === "single_elimination") {
    if (!winnerId) {
      const roomCode = crypto.randomBytes(4).toString("hex").toUpperCase();
      const room = await client.query(
        "INSERT INTO rooms(room_code,owner_id,white_player_id,black_player_id,status,visibility,time_control) VALUES($1,$2,$3,$4,'playing','private',$5) RETURNING id",
        [roomCode,tournament.owner_id,match.white_player_id,match.black_player_id,tournament.time_control]
      );
      await client.query(
        "INSERT INTO tournament_matches(tournament_id,round_number,room_id,white_player_id,black_player_id) VALUES($1,$2,$3,$4,$5)",
        [match.tournament_id,match.round_number,room.rows[0].id,match.white_player_id,match.black_player_id]
      );
      return;
    }

    const pendingRound = await client.query(
      "SELECT COUNT(*)::int AS count FROM tournament_matches WHERE tournament_id=$1 AND round_number=$2 AND status<>'finished'",
      [match.tournament_id,match.round_number]
    );
    if (pendingRound.rows[0].count > 0) return;

    const winners = await client.query(
      "SELECT winner_id AS user_id FROM tournament_matches WHERE tournament_id=$1 AND round_number=$2 AND winner_id IS NOT NULL ORDER BY id",
      [match.tournament_id,match.round_number]
    );
    const byes = await client.query(
      "SELECT user_id FROM tournament_bye_advancements WHERE tournament_id=$1 AND round_number=$2 ORDER BY id",
      [match.tournament_id,match.round_number]
    );
    const advancing = [...winners.rows, ...byes.rows].map(row => String(row.user_id));
    if (advancing.length <= 1) {
      const pendingBots = await client.query(
        "SELECT COUNT(*)::int AS count FROM tournament_bot_matches WHERE tournament_id=$1 AND status<>'finished'",
        [match.tournament_id]
      );
      if (pendingBots.rows[0].count === 0) {
        await client.query("UPDATE tournaments SET status='completed',completed_at=NOW() WHERE id=$1 AND status='in_progress'",[match.tournament_id]);
      }
      return;
    }

    const nextRound = Number(match.round_number) + 1;
    if (advancing.length % 2 === 1) {
      const byeUser = advancing.pop();
      await client.query(
        "INSERT INTO tournament_bye_advancements(tournament_id,round_number,user_id) VALUES($1,$2,$3) ON CONFLICT DO NOTHING",
        [match.tournament_id,nextRound,byeUser]
      );
    }
    for (let i=0;i<advancing.length;i+=2) {
      const roomCode = crypto.randomBytes(4).toString("hex").toUpperCase();
      const room = await client.query(
        "INSERT INTO rooms(room_code,owner_id,white_player_id,black_player_id,status,visibility,time_control) VALUES($1,$2,$3,$4,'playing','private',$5) RETURNING id",
        [roomCode,tournament.owner_id,advancing[i],advancing[i+1],tournament.time_control]
      );
      await client.query(
        "INSERT INTO tournament_matches(tournament_id,round_number,room_id,white_player_id,black_player_id) VALUES($1,$2,$3,$4,$5)",
        [match.tournament_id,nextRound,room.rows[0].id,advancing[i],advancing[i+1]]
      );
    }
    return;
  }

  const remaining = await client.query(
    "SELECT (SELECT COUNT(*) FROM tournament_matches WHERE tournament_id=$1 AND status<>'finished')::int + (SELECT COUNT(*) FROM tournament_bot_matches WHERE tournament_id=$1 AND status<>'finished')::int AS count",
    [match.tournament_id]
  );
  if (remaining.rows[0].count === 0) {
    await client.query("UPDATE tournaments SET status='completed',completed_at=NOW() WHERE id=$1 AND status='in_progress'",[match.tournament_id]);
  }
}

// -----------------------------
// Finish game inside transaction
// -----------------------------

async function awardOnlineGameExperience(client, game, result) {
  const whiteId = game.white_player_id;
  const blackId = game.black_player_id;
  if (!whiteId || !blackId) return null;
  const awards = [
    { id: whiteId, amount: 20 + (result === "white_win" ? 10 : 0) },
    { id: blackId, amount: 20 + (result === "black_win" ? 10 : 0) }
  ];
  const applied = {};
  for (const award of awards) {
    const inserted = await client.query(
      `INSERT INTO user_experience_events (user_id, source_type, source_id, amount)
       VALUES ($1, 'online_game', $2, $3)
       ON CONFLICT (user_id, source_type, source_id) DO NOTHING
       RETURNING amount`,
      [award.id, game.id, award.amount]
    );
    if (inserted.rowCount) {
      await client.query("UPDATE users SET experience_points = experience_points + $1 WHERE id = $2", [award.amount, award.id]);
      applied[String(award.id)] = award.amount;
    } else {
      applied[String(award.id)] = 0;
    }
  }
  return { white: applied[String(whiteId)] || 0, black: applied[String(blackId)] || 0 };
}

async function completeGame(
  client,
  game,
  roomId,
  result,
  finalState = null
) {
  const updated = await client.query(
    `UPDATE games
     SET status = 'finished',
         result = $1,
         ended_at = NOW(),
         fen = COALESCE($2, fen),
         pgn = COALESCE($3, pgn),
         turn = COALESCE($4, turn)
     WHERE id = $5
       AND status = 'playing'`,
    [
      result,
      finalState?.fen || null,
      finalState?.pgn ?? null,
      finalState?.turn === "white"
        ? "w"
        : finalState?.turn === "black"
          ? "b"
          : null,
      game.id
    ]
  );

  if (updated.rowCount === 0) {
    return null;
  }

  await client.query(
    `UPDATE rooms
     SET status = 'finished'
     WHERE id = $1`,
    [roomId]
  );

  await completeTournamentMatch(client, roomId, result);

  const ratings = await updatePlayerRatings(client, game, result);
  const experience = await awardOnlineGameExperience(client, game, result);
  if (ratings && experience) ratings.experience = experience;
  return ratings;
}

// -----------------------------
// Finish game
// -----------------------------

async function finishGame(roomId, result) {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const roomResult = await client.query(
      `SELECT *
       FROM rooms
       WHERE id = $1
       FOR UPDATE`,
      [roomId]
    );

    const room = roomResult.rows[0];

    if (!room) {
      throw new Error("اتاق پیدا نشد.");
    }

    const gameResult = await client.query(
      `SELECT *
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

    const chess = loadGame(game.fen, game.pgn);
    const finalState = getGameState(chess);

    const ratings = await completeGame(
      client,
      game,
      roomId,
      result,
      finalState
    );

    await client.query("COMMIT");

    return {
      gameId: game.id,
      ratings
    };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

// Periodically finalize games whose active player's clock has expired.
// Candidate selection is only an optimization; the clock is rechecked under
// row locks in a transaction before any result or rating is written.
async function checkExpiredGames(io) {
  const candidates = await pool.query(
    `SELECT g.id, g.room_id, r.room_code
     FROM games g
     JOIN rooms r ON r.id = g.room_id
     WHERE g.status = 'playing'
       AND r.status = 'playing'
       AND g.last_move_at IS NOT NULL
       AND g.white_time_ms IS NOT NULL
       AND g.black_time_ms IS NOT NULL
       AND (
         (g.turn = 'w' AND
          g.white_time_ms <= EXTRACT(EPOCH FROM (NOW() - g.last_move_at)) * 1000)
         OR
         (g.turn = 'b' AND
          g.black_time_ms <= EXTRACT(EPOCH FROM (NOW() - g.last_move_at)) * 1000)
       )
     ORDER BY g.last_move_at
     LIMIT 50`
  );

  for (const candidate of candidates.rows) {
    const client = await pool.connect();
    let finished = null;

    try {
      await client.query("BEGIN");

      const roomResult = await client.query(
        `SELECT * FROM rooms WHERE id = $1 FOR UPDATE`,
        [candidate.room_id]
      );
      const room = roomResult.rows[0];

      if (!room || room.status !== "playing") {
        await client.query("ROLLBACK");
        continue;
      }

      const gameResult = await client.query(
        `SELECT * FROM games
         WHERE id = $1 AND room_id = $2 AND status = 'playing'
         FOR UPDATE`,
        [candidate.id, candidate.room_id]
      );
      const game = gameResult.rows[0];

      if (!game) {
        await client.query("ROLLBACK");
        continue;
      }

      const expiredColor = getExpiredColor(getClockSnapshot(game));
      if (!expiredColor) {
        await client.query("ROLLBACK");
        continue;
      }

      const result = expiredColor === "white" ? "black_win" : "white_win";
      const ratings = await completeGame(client, game, room.id, result);

      await client.query("COMMIT");
      finished = {
        result,
        reason: "timeout",
        expiredColor,
        ratings
      };
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      console.error("Automatic chess clock check failed:", error.message);
    } finally {
      client.release();
    }

    if (finished) {
      drawOffers.delete(candidate.room_code);
      io.to(getGameRoom(candidate.room_code)).emit("game:finished", finished);
    }
  }
}

// -----------------------------
// Register game socket
// -----------------------------

function registerGameSocket(io) {
  io.on("connection", (socket) => {
    const userId = getSocketUserId(socket);

    if (!userId) {
      socket.disconnect(true);
      return;
    }

    // -----------------------------
    socket.data.userId = String(userId);

    // -----------------------------
    // Opponent-approved rematch
    // -----------------------------
    socket.on("game:request-rematch", async (payload = {}, callback) => {
      try {
        const roomCode = normalizeCode(payload.roomCode);
        if (socket.data?.isSpectator) throw new Error("تماشاگر نمی‌تواند درخواست بازی مجدد بدهد.");
        const { room, color } = await getRoomAndPlayer(roomCode, userId);
        if (room.status !== "finished") throw new Error("بازی هنوز به پایان نرسیده است.");
        const finishedGame = await pool.query(
          "SELECT id FROM games WHERE room_id=$1 AND status='finished' ORDER BY ended_at DESC NULLS LAST LIMIT 1",
          [room.id]
        );
        if (!finishedGame.rows[0]) throw new Error("نتیجهٔ بازی قبلی پیدا نشد.");
        const opponentId = color === "white" ? room.black_player_id : room.white_player_id;
        const sockets = await io.in(getGameRoom(roomCode)).fetchSockets();
        const opponentSockets = sockets.filter(item =>
          !item.data?.isSpectator && String(item.data?.userId) === String(opponentId)
        );
        if (!opponentSockets.length) throw new Error("حریف اکنون در اتاق حاضر نیست.");
        const existing = rematchOffers.get(roomCode);
        if (existing && Date.now() - existing.createdAt < 120000) {
          throw new Error("یک درخواست بازی مجدد در حال بررسی است.");
        }
        const offer = {
          requesterId: String(userId),
          opponentId: String(opponentId),
          whitePlayerId: room.white_player_id,
          blackPlayerId: room.black_player_id,
          ownerId: room.owner_id || userId,
          timeControl: room.time_control || "10+0",
          createdAt: Date.now()
        };
        rematchOffers.set(roomCode, offer);
        opponentSockets.forEach(item => item.emit("game:rematch-offered", {
          roomCode, fromUserId: String(userId)
        }));
        reply(callback, { success: true });
      } catch (error) {
        reply(callback, { success: false, message: error.message || "درخواست بازی مجدد ارسال نشد." });
      }
    });

    socket.on("game:respond-rematch", async (payload = {}, callback) => {
      let roomCode;
      try {
        roomCode = normalizeCode(payload.roomCode);
        const offer = rematchOffers.get(roomCode);
        if (!offer || Date.now() - offer.createdAt >= 120000) {
          rematchOffers.delete(roomCode);
          throw new Error("درخواست بازی مجدد منقضی شده است.");
        }
        if (String(userId) !== offer.opponentId) {
          throw new Error("فقط حریف می‌تواند به این درخواست پاسخ دهد.");
        }
        if (offer.processing) throw new Error("درخواست بازی مجدد در حال پردازش است.");
        offer.processing = true;
        if (payload.accept !== true) {
          rematchOffers.delete(roomCode);
          const oldSockets = await io.in(getGameRoom(roomCode)).fetchSockets();
          oldSockets.filter(item => String(item.data?.userId) === offer.requesterId)
            .forEach(item => item.emit("game:rematch-declined", {}));
          reply(callback, { success: true, accepted: false });
          return;
        }

        let newRoom = null;
        for (let attempt = 0; attempt < 4; attempt++) {
          const newCode = crypto.randomBytes(4).toString("hex").toUpperCase();
          try {
            const created = await pool.query(
              `INSERT INTO rooms
                 (room_code, owner_id, white_player_id, black_player_id, status, visibility, time_control)
               VALUES ($1, $2, $3, $4, 'playing', 'private', $5)
               RETURNING room_code`,
              [newCode, offer.ownerId, offer.whitePlayerId, offer.blackPlayerId, offer.timeControl]
            );
            newRoom = created.rows[0];
            break;
          } catch (error) {
            if (error.code !== "23505") throw error;
          }
        }
        if (!newRoom) throw new Error("ساخت اتاق جدید ممکن نشد.");
        rematchOffers.delete(roomCode);

        const oldSockets = await io.in(getGameRoom(roomCode)).fetchSockets();
        oldSockets.filter(item =>
          [offer.requesterId, offer.opponentId].includes(String(item.data?.userId))
        ).forEach(item => item.emit("game:rematch-ready", { roomCode: newRoom.room_code }));
        reply(callback, { success: true, accepted: true, roomCode: newRoom.room_code });
      } catch (error) {
        if (roomCode) {
          const pending = rematchOffers.get(roomCode);
          if (pending) pending.processing = false;
        }
        reply(callback, { success: false, message: error.message || "پاسخ به درخواست بازی مجدد ناموفق بود." });
      }
    });

    // Join game
    // -----------------------------

    socket.on("game:watch", async (payload = {}, callback) => {
      try {
        const roomCode = normalizeCode(payload.roomCode);
        const roomResult = await pool.query("SELECT * FROM rooms WHERE room_code = $1", [roomCode]);
        const room = roomResult.rows[0];
        if (!room) throw new Error("اتاق پیدا نشد.");
        if (room.visibility !== "public" && !getPlayerColor(room, userId)) {
          throw new Error("تماشای این مسابقه فقط با دعوت خصوصی امکان‌پذیر است.");
        }
        const gameResult = await pool.query("SELECT * FROM games WHERE room_id = $1 AND status = 'playing' ORDER BY started_at DESC LIMIT 1", [room.id]);
        const gameRow = gameResult.rows[0];
        if (!gameRow) throw new Error("این مسابقه هنوز شروع نشده است.");
        const chess = loadGame(gameRow.fen, gameRow.pgn);
        const gameState = getGameState(chess);
        gameState.clock = getClockSnapshot(gameRow);
        await socket.join(getGameRoom(roomCode));
        socket.data.isSpectator = true;
        reply(callback, { success: true, roomCode, color: "spectator", spectator: true, game: gameState, pgn: gameRow.pgn });
        const spectators = (await io.in(getGameRoom(roomCode)).fetchSockets()).filter(item => item.data?.isSpectator).length;
        io.to(getGameRoom(roomCode)).emit("game:spectators", { count: spectators });
      } catch (error) { reply(callback, { success: false, message: error.message || "تماشای مسابقه ممکن نیست." }); }
    });
    socket.on("game:join", async (payload = {}, callback) => {
      let client;

      try {
        const roomCode = normalizeCode(payload.roomCode);

        client = await pool.connect();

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

          // A new game's clock starts only after both assigned players have
          // an authenticated Socket.IO connection in this room. This avoids
          // starting tournament match clocks while one player is still away.
          const activeGameResult = await client.query(
            `SELECT id
             FROM games
             WHERE room_id = $1
               AND status = 'playing'
             ORDER BY started_at DESC
             LIMIT 1
             FOR UPDATE`,
            [room.id]
          );

          if (!activeGameResult.rows[0]) {
            const gameRoom = getGameRoom(roomCode);
            await socket.join(gameRoom);

            const connectedSockets = await io.in(gameRoom).fetchSockets();
            const connectedUserIds = new Set(
              connectedSockets
                .map((connectedSocket) => connectedSocket.data?.userId)
                .filter(Boolean)
                .map(String)
            );

            const bothPlayersConnected =
              connectedUserIds.has(String(room.white_player_id)) &&
              connectedUserIds.has(String(room.black_player_id));

            if (!bothPlayersConnected) {
              await client.query("COMMIT");
              reply(callback, {
                success: false,
                message: "هنوز هر دو بازیکن وارد صفحه بازی نشده‌اند."
              });
              return;
            }
          }

          gameRow = await getOrCreateGame(client, room);

          await client.query("COMMIT");
          room.playerColor = color;
        } catch (error) {
          await client.query("ROLLBACK").catch(() => {});
          throw error;
        }

        const chess = loadGame(gameRow.fen, gameRow.pgn);
        const initialState = getGameState(chess);
        initialState.clock = getClockSnapshot(gameRow);

        await socket.join(getGameRoom(roomCode));

        reply(callback, {
          success: true,
          roomCode,
          color: room.playerColor,
          game: initialState,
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
      } finally {
        client?.release();
      }
    });

    // -----------------------------
    // Legal moves
    // -----------------------------

    socket.on("game:legal-moves", async (payload = {}, callback) => {
      try {
        const roomCode = normalizeCode(payload.roomCode);

        const { room, color } = await getRoomAndPlayer(
          roomCode,
          userId
        );

        if (room.status !== "playing") {
          throw new Error("این بازی در حال اجرا نیست.");
        }

        const result = await pool.query(
          `SELECT fen, pgn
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

        const chess = loadGame(result.rows[0].fen, result.rows[0].pgn);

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

    // -----------------------------
    // Play move
    // -----------------------------

    socket.on("game:move", async (payload = {}, callback) => {
      let client;
      let transactionStarted = false;

      try {
        const roomCode = normalizeCode(payload.roomCode);

        client = await pool.connect();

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

        if (room.status !== "playing") {
          throw new Error("این بازی در حال اجرا نیست.");
        }

        const pendingTakeback = takebackOffers.get(roomCode);
        if (pendingTakeback && Date.now() - pendingTakeback.createdAt < 30000) {
          throw new Error("تا مشخص شدن پاسخ درخواست برگشت حرکت، حرکت جدید انجام نمی‌شود.");
        }
        if (pendingTakeback) takebackOffers.delete(roomCode);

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

        const chess = loadGame(gameRow.fen, gameRow.pgn);

        const currentTurn =
          chess.turn() === "w" ? "white" : "black";

        if (currentTurn !== color) {
          throw new Error("الان نوبت شما نیست.");
        }

        const clockBeforeMove = getClockSnapshot(gameRow);
        if (clockBeforeMove) {
          const remainingMs = color === "white"
            ? clockBeforeMove.whiteMs
            : clockBeforeMove.blackMs;

          if (remainingMs <= 0) {
            const timeoutResult = color === "white" ? "black_win" : "white_win";
            const ratings = await completeGame(client, gameRow, room.id, timeoutResult);
            await client.query("COMMIT");
            transactionStarted = false;
            const finished = { result: timeoutResult, reason: "timeout", ratings };
            io.to(getGameRoom(roomCode)).emit("game:finished", finished);
            reply(callback, { success: false, message: "زمان شما تمام شد.", outcome: finished });
            return;
          }
        }

        const previousFen = chess.fen();
        const moveResult = playMove(chess, {
          from: payload.from,
          to: payload.to,
          promotion: payload.promotion
        });

        const gameState = getGameState(chess);
        const outcome = getGameResult(chess);
        const moveNumber = chess.history().length;

        if (clockBeforeMove) {
          const whiteMs = color === "white"
            ? clockBeforeMove.whiteMs + clockBeforeMove.incrementMs
            : clockBeforeMove.whiteMs;
          const blackMs = color === "black"
            ? clockBeforeMove.blackMs + clockBeforeMove.incrementMs
            : clockBeforeMove.blackMs;

          gameState.clock = {
            whiteMs,
            blackMs,
            incrementMs: clockBeforeMove.incrementMs,
            turn: chess.turn() === "w" ? "white" : "black",
            running: !outcome.finished
          };

          await client.query(
            `UPDATE games
             SET white_time_ms = $1,
                 black_time_ms = $2,
                 last_move_at = NOW()
             WHERE id = $3`,
            [whiteMs, blackMs, gameRow.id]
          );
        }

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
            gameState.fen
          ]
        );

        let ratings = null;

        if (outcome.finished) {
          ratings = await completeGame(
            client,
            gameRow,
            room.id,
            outcome.result,
            gameState
          );
        } else {
          await client.query(
            `UPDATE games
             SET fen = $1,
                 pgn = $2,
                 turn = $3
             WHERE id = $4
               AND status = 'playing'`,
            [
              gameState.fen,
              gameState.pgn,
              chess.turn(),
              gameRow.id
            ]
          );
        }

        await client.query("COMMIT");
        transactionStarted = false;

        drawOffers.delete(roomCode);
        takebackOffers.delete(roomCode);

        const update = {
          move: moveResult.move,
          previousFen,
          game: gameState,
          outcome: outcome.finished ? outcome : null,
          ratings
        };

        io.to(getGameRoom(roomCode)).emit(
          "game:updated",
          update
        );

        reply(callback, {
          success: true,
          ...update
        });
      } catch (error) {
        if (transactionStarted && client) {
          await client.query("ROLLBACK").catch(() => {});
        }

        reply(callback, {
          success: false,
          message: error.message || "ثبت حرکت انجام نشد."
        });
      } finally {
        client?.release();
      }
    });

    // -----------------------------
    // Request / respond to a takeback
    // -----------------------------
    socket.on("game:request-takeback", async (payload = {}, callback) => {
      try {
        const roomCode = normalizeCode(payload.roomCode);
        const { room, color } = await getRoomAndPlayer(roomCode, userId);
        if (room.status !== "playing") throw new Error("این بازی در حال اجرا نیست.");

        const existing = takebackOffers.get(roomCode);
        if (existing && Date.now() - existing.createdAt < 30000) {
          throw new Error("یک درخواست برگشت حرکت در حال بررسی است.");
        }
        takebackOffers.delete(roomCode);

        const active = await pool.query(
          "SELECT * FROM games WHERE room_id=$1 AND status='playing' ORDER BY started_at DESC LIMIT 1",
          [room.id]
        );
        const row = active.rows[0];
        if (!row) throw new Error("بازی فعالی پیدا نشد.");

        const chess = loadGame(row.fen, row.pgn);
        const history = chess.history({ verbose: true });
        if (!history.length) throw new Error("هنوز حرکتی وجود ندارد که برگردانده شود.");
        const lastMover = history[history.length - 1].color === "w" ? "white" : "black";
        if (lastMover === color) throw new Error("درخواست برگشت حرکت حریف را فقط پس از حرکت او می‌توانی بفرستی.");

        takebackOffers.set(roomCode, { requestedBy: String(userId), requestedColor: color, createdAt: Date.now() });
        socket.to(getGameRoom(roomCode)).emit("game:takeback-offered", { userId, color });
        reply(callback, { success: true });
      } catch (error) {
        reply(callback, { success: false, message: error.message || "ارسال درخواست برگشت حرکت ناموفق بود." });
      }
    });

    socket.on("game:respond-takeback", async (payload = {}, callback) => {
      let client;
      try {
        const roomCode = normalizeCode(payload.roomCode);
        const offer = takebackOffers.get(roomCode);
        if (!offer || Date.now() - offer.createdAt >= 30000) {
          takebackOffers.delete(roomCode);
          throw new Error("درخواست برگشت حرکت منقضی شده است.");
        }
        const { room, color } = await getRoomAndPlayer(roomCode, userId);
        if (String(offer.requestedBy) === String(userId)) throw new Error("نمی‌توانی به درخواست خودت پاسخ بدهی.");
        if (payload.accept !== true) {
          takebackOffers.delete(roomCode);
          io.to(getGameRoom(roomCode)).emit("game:takeback-declined", { userId });
          reply(callback, { success: true, accepted: false });
          return;
        }

        client = await pool.connect();
        await client.query("BEGIN");
        const lockedRoomResult = await client.query("SELECT * FROM rooms WHERE id=$1 FOR UPDATE", [room.id]);
        const lockedRoom = lockedRoomResult.rows[0];
        if (!lockedRoom || lockedRoom.status !== "playing") throw new Error("این بازی دیگر فعال نیست.");

        const gameResult = await client.query(
          "SELECT * FROM games WHERE room_id=$1 AND status='playing' ORDER BY started_at DESC LIMIT 1 FOR UPDATE",
          [room.id]
        );
        const gameRow = gameResult.rows[0];
        if (!gameRow) throw new Error("بازی فعالی پیدا نشد.");

        const chess = loadGame(gameRow.fen, gameRow.pgn);
        const history = chess.history({ verbose: true });
        if (!history.length) throw new Error("حرکتی برای برگشت وجود ندارد.");
        const lastMove = history[history.length - 1];
        const lastMover = lastMove.color === "w" ? "white" : "black";
        if (lastMover !== color) throw new Error("فقط بازیکنی که آخرین حرکت را انجام داده می‌تواند درخواست برگشت را تأیید کند.");

        const clock = getClockSnapshot(gameRow);
        if (clock && getExpiredColor(clock)) throw new Error("زمان یکی از بازیکنان تمام شده است.");
        const undone = chess.undo();
        if (!undone) throw new Error("برگرداندن حرکت ممکن نشد.");

        let whiteMs = clock?.whiteMs ?? gameRow.white_time_ms;
        let blackMs = clock?.blackMs ?? gameRow.black_time_ms;
        if (clock) {
          if (lastMove.color === "w") whiteMs = Math.max(0, whiteMs - clock.incrementMs);
          else blackMs = Math.max(0, blackMs - clock.incrementMs);
        }
        const state = getGameState(chess);
        if (clock) {
          state.clock = {
            whiteMs, blackMs, incrementMs: clock.incrementMs,
            turn: chess.turn() === "w" ? "white" : "black",
            running: true
          };
        }

        await client.query(
          "DELETE FROM game_moves WHERE game_id=$1 AND move_number=(SELECT MAX(move_number) FROM game_moves WHERE game_id=$1)",
          [gameRow.id]
        );
        await client.query(
          "UPDATE games SET fen=$1, pgn=$2, turn=$3, white_time_ms=$4, black_time_ms=$5, last_move_at=NOW() WHERE id=$6",
          [state.fen, state.pgn, chess.turn(), whiteMs, blackMs, gameRow.id]
        );
        await client.query("COMMIT");
        takebackOffers.delete(roomCode);

        const update = { game: state, takeback: true };
        io.to(getGameRoom(roomCode)).emit("game:updated", update);
        io.to(getGameRoom(roomCode)).emit("game:takeback-accepted", { userId });
        reply(callback, { success: true, accepted: true, ...update });
      } catch (error) {
        if (client) await client.query("ROLLBACK").catch(() => {});
        reply(callback, { success: false, message: error.message || "برگرداندن حرکت ناموفق بود." });
      } finally {
        client?.release();
      }
    });

    // -----------------------------
    // Offer draw
    // -----------------------------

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

    // -----------------------------
    // Respond to draw
    // -----------------------------

    socket.on("game:respond-draw", async (payload = {}, callback) => {
      try {
        const roomCode = normalizeCode(payload.roomCode);
        const offer = drawOffers.get(roomCode);

        if (!offer) {
          throw new Error("پیشنهاد مساوی فعالی وجود ندارد.");
        }

        await getRoomAndPlayer(roomCode, userId);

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

        const { room } = await getRoomAndPlayer(
          roomCode,
          userId
        );

        const finishResult = await finishGame(
          room.id,
          "draw"
        );

        drawOffers.delete(roomCode);

        io.to(getGameRoom(roomCode)).emit(
          "game:finished",
          {
            result: "draw",
            reason: "agreement",
            ratings: finishResult.ratings
          }
        );

        reply(callback, {
          success: true,
          accepted: true,
          ratings: finishResult.ratings
        });
      } catch (error) {
        reply(callback, {
          success: false,
          message: error.message
        });
      }
    });

    // -----------------------------
    // Resign
    // -----------------------------

    socket.on("game:resign", async (payload = {}, callback) => {
      try {
        const roomCode = normalizeCode(payload.roomCode);

        const { room, color } = await getRoomAndPlayer(
          roomCode,
          userId
        );

        if (room.status !== "playing") {
          throw new Error("این بازی در حال اجرا نیست.");
        }

        takebackOffers.delete(roomCode);

        const result = getOutcomeForResignation(color);

        const finishResult = await finishGame(
          room.id,
          result
        );

        drawOffers.delete(roomCode);

        io.to(getGameRoom(roomCode)).emit(
          "game:finished",
          {
            result,
            reason: "resignation",
            resignedBy: userId,
            ratings: finishResult.ratings
          }
        );

        reply(callback, {
          success: true,
          ratings: finishResult.ratings
        });
      } catch (error) {
        reply(callback, {
          success: false,
          message: error.message
        });
      }
    });

    // -----------------------------
    // Disconnect
    // -----------------------------

    socket.on("disconnect", async () => {
      for (const roomName of socket.rooms) {
        if (!roomName.startsWith("game:")) continue;
        if (socket.data?.isSpectator) {
          const spectators = (await io.in(roomName).fetchSockets()).filter(item => item.data?.isSpectator).length;
          io.to(roomName).emit("game:spectators", { count: spectators });
        } else {
          socket.to(roomName).emit("game:player-disconnected", { userId });
        }
      }
    });
  });
}

module.exports = {
  registerGameSocket,
  checkExpiredGames,
  completeTournamentMatch
};
