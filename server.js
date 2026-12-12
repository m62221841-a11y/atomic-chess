
const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const { Chess } = require("chess.js");
const crypto = require("crypto");
const path = require("path");

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(path.join(__dirname, "public")));

const rooms = new Map();

function makeCode() {
  return crypto.randomBytes(3).toString("hex").toUpperCase();
}

function roomInfo(room) {
  return {
    code: room.code,
    fen: room.game.fen(),
    turn: room.game.turn(),
    players: {
      white: Boolean(room.white),
      black: Boolean(room.black)
    },
    gameOver: room.game.isGameOver(),
    result: room.game.isCheckmate()
      ? "checkmate"
      : room.game.isDraw()
      ? "draw"
      : null
  };
}

function sendRoom(room) {
  io.to(room.code).emit("gameState", roomInfo(room));
}

io.on("connection", (socket) => {
  socket.on("createRoom", (callback) => {
    let code;
    do {
      code = makeCode();
    } while (rooms.has(code));

    const room = {
      code,
      game: new Chess(),
      white: socket.id,
      black: null
    };

    rooms.set(code, room);
    socket.join(code);
    socket.data.room = code;
    socket.data.color = "w";

    if (typeof callback === "function") {
      callback({ ok: true, code, color: "w" });
    }

    sendRoom(room);
  });

  socket.on("joinRoom", (code, callback) => {
    code = String(code || "").trim().toUpperCase();
    const room = rooms.get(code);

    if (!room) {
      return callback?.({ ok: false, error: "اتاق پیدا نشد." });
    }

    let color = "spectator";

    if (!room.black && socket.id !== room.white) {
      room.black = socket.id;
      color = "b";
    }

    socket.join(code);
    socket.data.room = code;
    socket.data.color = color;

    callback?.({ ok: true, code, color });
    sendRoom(room);
  });

  socket.on("makeMove", (move, callback) => {
    const code = socket.data.room;
    const room = rooms.get(code);

    if (!room) {
      return callback?.({ ok: false, error: "اتاق وجود ندارد." });
    }

    const color = socket.data.color;
    const isPlayer =
      (color === "w" && room.white === socket.id) ||
      (color === "b" && room.black === socket.id);

    if (!isPlayer) {
      return callback?.({ ok: false, error: "تماشاگر نمی‌تواند حرکت کند." });
    }

    if (room.game.isGameOver()) {
      return callback?.({ ok: false, error: "بازی تمام شده است." });
    }

    if (room.game.turn() !== color) {
      return callback?.({ ok: false, error: "نوبت شما نیست." });
    }

    try {
      const result = room.game.move({
        from: move.from,
        to: move.to,
        promotion: move.promotion || "q"
      });

      if (!result) {
        return callback?.({ ok: false, error: "حرکت نامعتبر است." });
      }

      callback?.({ ok: true });
      sendRoom(room);
      io.to(code).emit("moveMade", result);
    } catch {
      callback?.({ ok: false, error: "حرکت نامعتبر است." });
    }
  });

  socket.on("disconnect", () => {
    const room = rooms.get(socket.data.room);
    if (!room) return;

    io.to(room.code).emit("playerDisconnected", {
      color: socket.data.color
    });
  });
});

const PORT = process.env.PORT || 3000;

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Atomic Chess server running on port ${PORT}`);
});
