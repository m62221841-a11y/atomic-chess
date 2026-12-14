
"use strict";

(() => {
  const params = new URLSearchParams(window.location.search);
  const roomCode = params.get("room");

  if (!roomCode) return;

  const socket = window.io ? window.io() : null;

  const state = {
    chess: null,
    fen: null,
    color: "white",
    selected: null,
    legalMoves: [],
    connected: false,
    gameStarted: false,
    muted: false,
    localStream: null,
    peers: new Map(),
    voiceMembers: new Set()
  };

  const $ = (selector) => document.querySelector(selector);

  function notify(message) {
    if (window.showToast) {
      window.showToast(message);
    } else {
      console.log(message);
    }
  }

  // -----------------------------
  // Create game screen
  // -----------------------------

  function createScreen() {
    document.body.innerHTML = `
      <main class="game-page">
        <header class="game-header">
          <a href="/" class="game-logo">ATOMIC CHESS</a>
          <span id="connection-status">در حال اتصال...</span>
          <span>اتاق: ${escapeHTML(roomCode)}</span>
        </header>

        <section class="game-layout">
          <div class="board-section">
            <div class="player-info">
              <span id="opponent-name">حریف</span>
              <span id="opponent-clock">--:--</span>
              <span id="opponent-mic">🎙</span>
            </div>

            <div id="chess-board" class="chess-board"></div>

            <div class="player-info">
              <span id="my-name">شما</span>
              <span id="my-clock">--:--</span>
              <span id="my-mic">🎙</span>
            </div>

            <div id="game-message">منتظر شروع بازی...</div>

            <div class="game-controls">
              <button id="offer-draw">پیشنهاد مساوی</button>
              <button id="resign-game">تسلیم</button>
              <button id="flip-board">چرخاندن صفحه</button>
            </div>
          </div>

          <aside class="game-sidebar">
            <section class="game-panel">
              <h3>حرکت‌ها</h3>
              <div id="move-history"></div>
            </section>

            <section class="game-panel">
              <h3>گفت‌وگوی زنده</h3>
              <div id="chat-messages"></div>
              <form id="chat-form">
                <input id="chat-input" maxlength="500"
                  placeholder="پیام خود را بنویسید..." autocomplete="off">
                <button type="submit">ارسال</button>
              </form>
            </section>

            <section class="game-panel">
              <h3>میکروفون</h3>
              <p id="voice-status">میکروفون خاموش است</p>
              <button id="mic-button">روشن کردن میکروفون</button>
              <button id="leave-voice">قطع ارتباط صوتی</button>
            </section>
          </aside>
        </section>
      </main>
    `;

    const style = document.createElement("style");
    style.textContent = `
      .game-page {
        min-height: 100vh;
        background: #100d1c;
        color: #fff;
        padding: 18px;
        font-family: inherit;
      }
      .game-header {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 12px;
        flex-wrap: wrap;
        padding: 12px;
        margin-bottom: 20px;
        background: #201a31;
        border-radius: 12px;
      }
      .game-logo {
        color: #b99aff;
        font-weight: bold;
        text-decoration: none;
      }
      .game-layout {
        display: grid;
        grid-template-columns: minmax(280px, 650px) minmax(260px, 360px);
        justify-content: center;
        gap: 22px;
      }
      .board-section { min-width: 0; }
      .player-info {
        display: flex;
        justify-content: space-between;
        padding: 12px;
        background: #29213e;
        border-radius: 10px;
        margin: 8px 0;
      }
      .chess-board {
        display: grid;
        grid-template-columns: repeat(8, 1fr);
        width: 100%;
        aspect-ratio: 1;
        border: 5px solid #352b4d;
        border-radius: 5px;
        overflow: hidden;
      }
      .chess-square {
        display: flex;
        align-items: center;
        justify-content: center;
        position: relative;
        border: 0;
        padding: 0;
        font-size: clamp(22px, 6vw, 55px);
        cursor: pointer;
        user-select: none;
      }
      .square-light { background: #e7d8bd; }
      .square-dark { background: #80669b; }
      .chess-square.selected { background: #d6c34c; }
      .chess-square.legal::after {
        content: "";
        position: absolute;
        width: 23%;
        height: 23%;
        border-radius: 50%;
        background: #27203c88;
      }
      .chess-square.last-move { box-shadow: inset 0 0 0 4px #e8cf55; }
      .game-controls {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        margin-top: 15px;
      }
      .game-controls button, .game-panel button,
      #chat-form button {
        padding: 10px 14px;
        border: 0;
        border-radius: 8px;
        background: #7854b5;
        color: white;
        cursor: pointer;
      }
      .game-sidebar {
        display: flex;
        flex-direction: column;
        gap: 15px;
      }
      .game-panel {
        background: #201a31;
        border-radius: 12px;
        padding: 15px;
        min-width: 0;
      }
      .game-panel h3 { margin-top: 0; }
      #move-history, #chat-messages {
        height: 180px;
        overflow-y: auto;
        background: #171323;
        border-radius: 8px;
        padding: 10px;
      }
      #chat-form {
        display: flex;
        gap: 6px;
        margin-top: 8px;
      }
      #chat-input {
        flex: 1;
        min-width: 0;
        padding: 10px;
        border-radius: 8px;
        border: 1px solid #55476c;
        background: #171323;
        color: white;
      }
      .chat-message { margin: 7px 0; overflow-wrap: anywhere; }
      .chat-message strong { color: #c4a8ff; }
      #game-message {
        text-align: center;
        padding: 12px;
        color: #d8c6ff;
      }
      @media(max-width: 850px) {
        .game-layout { grid-template-columns: 1fr; }
        .game-sidebar { max-width: 650px; width: 100%; margin: auto; }
      }
    `;
    document.head.appendChild(style);
  }

  function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, (char) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[char]);
  }

  // -----------------------------
  // Chess board
  // -----------------------------

  const pieces = {
    w: { k: "♔", q: "♕", r: "♖", b: "♗", n: "♘", p: "♙" },
    b: { k: "♚", q: "♛", r: "♜", b: "♝", n: "♞", p: "♟" }
  };

  function renderBoard() {
    if (!state.chess) return;

    const board = $("#chess-board");
    if (!board) return;

    board.innerHTML = "";

    const rows = state.color === "black"
      ? [..."87654321"]
      : [..."12345678"].reverse();

    const files = state.color === "black"
      ? [..."hgfedcba"]
      : [..."abcdefgh"];

    const lastMove = state.chess.history({ verbose: true }).slice(-1)[0];

    rows.forEach((rank, rowIndex) => {
      files.forEach((file, colIndex) => {
        const square = file + rank;
        const piece = state.chess.get(square);

        const button = document.createElement("button");
        button.type = "button";
        button.className = "chess-square";
        button.classList.add(
          (rowIndex + colIndex) % 2 === 0
            ? "square-light"
            : "square-dark"
        );

        if (state.selected === square) {
          button.classList.add("selected");
        }

        if (state.legalMoves.includes(square)) {
          button.classList.add("legal");
        }

        if (lastMove && (lastMove.from === square || lastMove.to === square)) {
          button.classList.add("last-move");
        }

        if (piece) {
          button.textContent = pieces[piece.color][piece.type];
        }

        button.setAttribute("aria-label", square);
        button.addEventListener("click", () => selectSquare(square));

        board.appendChild(button);
      });
    });

    renderHistory();
  }

  function selectSquare(square) {
    if (!state.chess || !state.connected) return;

    if (state.chess.isGameOver()) return;

    if (state.chess.turn() !== (state.color === "white" ? "w" : "b")) {
      notify("نوبت شما نیست");
      return;
    }

    if (state.selected && state.legalMoves.includes(square)) {
      sendMove(state.selected, square);
      state.selected = null;
      state.legalMoves = [];
      renderBoard();
      return;
    }

    const piece = state.chess.get(square);

    if (!piece || piece.color !== state.chess.turn()) {
      state.selected = null;
      state.legalMoves = [];
      renderBoard();
      return;
    }

    state.selected = square;
    state.legalMoves = state.chess.moves({
      square,
      verbose: true
    }).map(move => move.to);

    renderBoard();
  }

  function sendMove(from, to) {
    if (!socket) return;

    const piece = state.chess.get(from);
    let promotion;

    if (piece && piece.type === "p" &&
        (to.endsWith("8") || to.endsWith("1"))) {
      promotion = prompt(
        "نوع مهره برای ارتقا را انتخاب کنید: q, r, b, n",
        "q"
      );

      promotion = String(promotion || "q").toLowerCase();

      if (!["q", "r", "b", "n"].includes(promotion)) {
        promotion = "q";
      }
    }

    socket.emit("game:move", {
      roomCode,
      from,
      to,
      promotion
    });
  }

  function renderHistory() {
    const container = $("#move-history");
    if (!container || !state.chess) return;

    const history = state.chess.history();

    container.textContent = "";

    for (let i = 0; i < history.length; i += 2) {
      const line = document.createElement("div");
      line.textContent =
        `${Math.floor(i / 2) + 1}. ${history[i]} ${history[i + 1] || ""}`;
      container.appendChild(line);
    }

    container.scrollTop = container.scrollHeight;
  }

  // -----------------------------
  // Game state
  // -----------------------------

  function applyGameState(data) {
    const game = data.game || data.state || data;

    if (game.fen) {
      try {
        state.chess = new window.Chess(game.fen);
        state.fen = game.fen;
      } catch (error) {
        console.error("Invalid FEN:", error);
        return;
      }
    } else if (!state.chess) {
      state.chess = new window.Chess();
    }

    if (data.color) {
      state.color = data.color;
    }

    state.gameStarted = true;

    renderBoard();

    const message = $("#game-message");

    if (state.chess.isCheckmate()) {
      message.textContent = "کیش و مات!";
    } else if (state.chess.isDraw()) {
      message.textContent = "بازی مساوی شد";
    } else if (state.chess.isCheck()) {
      message.textContent = "کیش!";
    } else {
      message.textContent = "بازی در جریان است";
    }
  }

  // -----------------------------
  // Socket connection
  // -----------------------------

  function setupSocket() {
    if (!socket) {
      notify("ارتباط با سرور برقرار نشد");
      return;
    }

    socket.on("connect", () => {
      state.connected = true;
      $("#connection-status").textContent = "متصل";
      socket.emit("game:join", { roomCode });
      socket.emit("chat:history", { roomCode });
    });

    socket.on("disconnect", () => {
      state.connected = false;
      $("#connection-status").textContent = "ارتباط قطع شد";
    });

    socket.on("game:state", applyGameState);

    socket.on("game:update", applyGameState);

    socket.on("game:error", (data) => {
      notify(data.message || "خطا در بازی");
    });

    socket.on("game:draw-offer", () => {
      const accepted = confirm("حریف پیشنهاد مساوی داده است. قبول می‌کنی؟");

      socket.emit("game:draw-response", {
        roomCode,
        accept: accepted
      });
    });

    socket.on("game:ended", (data) => {
      $("#game-message").textContent =
        data.message || "بازی به پایان رسید";
    });

    socket.on("chat:history", (messages) => {
      const list = Array.isArray(messages)
        ? messages
        : messages.messages || [];

      list.forEach(addChatMessage);
    });

    socket.on("chat:message", addChatMessage);

    socket.on("chat:new", addChatMessage);

    socket.on("voice:joined", handleVoiceJoined);
    socket.on("voice:signal", handleVoiceSignal);
    socket.on("voice:left", handleVoiceLeft);
    socket.on("voice:member-muted", handleVoiceMuted);
  }

  // -----------------------------
  // Chat
  // -----------------------------

  function addChatMessage(message) {
    if (!message) return;

    const container = $("#chat-messages");
    if (!container) return;

    const row = document.createElement("div");
    row.className = "chat-message";

    const name = document.createElement("strong");
    name.textContent =
      message.display_name || message.username || "بازیکن";

    const text = document.createElement("span");
    text.textContent = `: ${message.message || message.content || ""}`;

    row.append(name, text);
    container.appendChild(row);
    container.scrollTop = container.scrollHeight;
  }

  function setupChat() {
    $("#chat-form").addEventListener("submit", (event) => {
      event.preventDefault();

      const input = $("#chat-input");
      const message = input.value.trim();

      if (!message || !socket || !state.connected) return;

      socket.emit("chat:send", {
        roomCode,
        message
      });

      input.value = "";
    });
  }

  // -----------------------------
  // Draw and resign
  // -----------------------------

  function setupGameControls() {
    $("#offer-draw").addEventListener("click", () => {
      socket.emit("game:draw-offer", { roomCode });
      notify("پیشنهاد مساوی ارسال شد");
    });

    $("#resign-game").addEventListener("click", () => {
      if (!confirm("آیا مطمئنی که می‌خواهی تسلیم شوی؟")) return;

      socket.emit("game:resign", { roomCode });
    });

    $("#flip-board").addEventListener("click", () => {
      state.color = state.color === "white" ? "black" : "white";
      renderBoard();
    });
  }

  // -----------------------------
  // Voice / WebRTC
  // -----------------------------

  const rtcConfig = {
    iceServers: [
      { urls: "stun:stun.l.google.com:19302" }
    ]
  };

  async function enableMicrophone() {
    if (!navigator.mediaDevices ||
        !navigator.mediaDevices.getUserMedia) {
      notify("مرورگر از میکروفون پشتیبانی نمی‌کند");
      return;
    }

    try {
      state.localStream =
        await navigator.mediaDevices.getUserMedia({ audio: true });

      state.muted = false;

      $("#mic-button").textContent = "خاموش کردن میکروفون";
      $("#voice-status").textContent = "میکروفون روشن است";

      socket.emit("voice:join", { roomCode });
      socket.emit("voice:mute", {
        roomCode,
        muted: false
      });
    } catch (error) {
      notify("دسترسی به میکروفون داده نشد");
      console.error(error);
    }
  }

  function toggleMicrophone() {
    if (!state.localStream) {
      enableMicrophone();
      return;
    }

    state.muted = !state.muted;

    state.localStream.getAudioTracks().forEach(track => {
      track.enabled = !state.muted;
    });

    $("#mic-button").textContent = state.muted
      ? "روشن کردن میکروفون"
      : "خاموش کردن میکروفون";

    $("#voice-status").textContent = state.muted
      ? "میکروفون خاموش است"
      : "میکروفون روشن است";

    socket.emit("voice:mute", {
      roomCode,
      muted: state.muted
    });
  }

  async function createPeer(peerId) {
    if (state.peers.has(peerId)) {
      return state.peers.get(peerId);
    }

    const peer = new RTCPeerConnection(rtcConfig);

    state.localStream?.getTracks().forEach(track => {
      peer.addTrack(track, state.localStream);
    });

    peer.onicecandidate = (event) => {
      if (event.candidate) {
        socket.emit("voice:signal", {
          roomCode,
          target: peerId,
          signal: { candidate: event.candidate }
        });
      }
    };

    peer.ontrack = (event) => {
      let audio = document.getElementById(`voice-${peerId}`);

      if (!audio) {
        audio = document.createElement("audio");
        audio.id = `voice-${peerId}`;
        audio.autoplay = true;
        document.body.appendChild(audio);
      }

      audio.srcObject = event.streams[0];
    };

    state.peers.set(peerId, peer);
    return peer;
  }

  async function handleVoiceJoined(data) {
    const peerId = data.socketId || data.peerId;
    if (!peerId || peerId === socket.id) return;

    state.voiceMembers.add(peerId);

    if (!state.localStream) return;

    const peer = await createPeer(peerId);
    const offer = await peer.createOffer();

    await peer.setLocalDescription(offer);

    socket.emit("voice:signal", {
      roomCode,
      target: peerId,
      signal: { description: peer.localDescription }
    });
  }

  async function handleVoiceSignal(data) {
    const peerId = data.from || data.senderId;
    if (!peerId || peerId === socket.id) return;

    const peer = await createPeer(peerId);
    const signal = data.signal || {};

    if (signal.description) {
      await peer.setRemoteDescription(signal.description);

      if (signal.description.type === "offer") {
        const answer = await peer.createAnswer();
        await peer.setLocalDescription(answer);

        socket.emit("voice:signal", {
          roomCode,
          target: peerId,
          signal: { description: peer.localDescription }
        });
      }
    }

    if (signal.candidate) {
      try {
        await peer.addIceCandidate(signal.candidate);
      } catch (error) {
        console.error("ICE candidate error:", error);
      }
    }
  }

  function handleVoiceLeft(data) {
    const peerId = data.socketId || data.peerId;
    if (!peerId) return;

    state.peers.get(peerId)?.close();
    state.peers.delete(peerId);
    state.voiceMembers.delete(peerId);

    document.getElementById(`voice-${peerId}`)?.remove();
  }

  function handleVoiceMuted(data) {
    const peerId = data.socketId || data.peerId;
    if (!peerId) return;

    console.log("Microphone status:", peerId, data.muted);
  }

  function leaveVoice() {
    socket.emit("voice:leave", { roomCode });

    state.localStream?.getTracks().forEach(track => track.stop());
    state.localStream = null;

    state.peers.forEach(peer => peer.close());
    state.peers.clear();

    document.querySelectorAll("audio[id^='voice-']")
      .forEach(audio => audio.remove());

    $("#mic-button").textContent = "روشن کردن میکروفون";
    $("#voice-status").textContent = "ارتباط صوتی قطع شد";
  }

  // -----------------------------
  // Start
  // -----------------------------

  function initialize() {
    if (!window.Chess) {
      notify("کتابخانه شطرنج بارگذاری نشده است");
      return;
    }

    createScreen();

    state.chess = new window.Chess();

    setupSocket();
    setupChat();
    setupGameControls();

    $("#mic-button").addEventListener("click", toggleMicrophone);
    $("#leave-voice").addEventListener("click", leaveVoice);

    renderBoard();
  }

  window.addEventListener("beforeunload", () => {
    leaveVoice();
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initialize);
  } else {
    initialize();
  }

  window.AtomicGame = {
    getRoomCode: () => roomCode,
    getGameState: () => state.chess?.fen(),
    leaveVoice
  };
})();
