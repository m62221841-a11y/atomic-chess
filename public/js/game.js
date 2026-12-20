
(() => {
  "use strict";

  // =========================================
  // Atomic Chess - Game Client
  // =========================================

  const params = new URLSearchParams(window.location.search);
  const roomCode = (params.get("room") || "").trim().toUpperCase();
  const alreadyJoined = params.get("joined") === "1";

  const $ = (id) => document.getElementById(id);

  const PIECES = {
    wk: "♔", wq: "♕", wr: "♖", wb: "♗",
    wn: "♘", wp: "♙", bk: "♚", bq: "♛",
    br: "♜", bb: "♝", bn: "♞", bp: "♟"
  };

  let socket = null;
  let playerColor = null;
  let currentGame = null;
  let selectedSquare = null;
  let joiningGame = false;
  let roomCheckTimer = null;
  let roomCheckStopped = false;
  let legalMoves = [];
  let clockSnapshot = null;
  let clockReceivedAt = 0;
  let clockInterval = null;

  let localStream = null;
  let voiceJoined = false;
  let microphoneEnabled = false;

  const peers = new Map();
  const audioElements = new Map();
  const pendingCandidates = new Map();
  let rtcIceServers = [{ urls: "stun:stun.l.google.com:19302" }];

  // =========================================
  // Notifications
  // =========================================

  function showError(message) {
    if (!message) return;

    if (typeof window.showToast === "function") {
      window.showToast(message, "error");
    } else {
      const status = $("ag-status");
      if (status) status.textContent = message;
      console.error(message);
    }
  }

  function showInfo(message) {
    if (typeof window.showToast === "function") {
      window.showToast(message, "info");
    } else {
      const status = $("ag-status");
      if (status) status.textContent = message;
    }
  }

  // =========================================
  // Socket acknowledgement
  // =========================================

  function emitWithAck(eventName, payload = {}) {
    return new Promise((resolve) => {
      if (!socket || !socket.connected) {
        resolve({
          success: false,
          message: "اتصال به سرور برقرار نیست."
        });
        return;
      }

      socket.timeout(10000).emit(
        eventName,
        payload,
        (error, response) => {
          if (error) {
            resolve({
              success: false,
              message: "پاسخی از سرور دریافت نشد."
            });
            return;
          }

          resolve(response || {
            success: false,
            message: "پاسخ سرور معتبر نیست."
          });
        }
      );
    });
  }

  function normalizeTurn(turn) {
    return turn === "w" || turn === "white"
      ? "white"
      : "black";
  }

  function isGameFinished() {
    return Boolean(
      currentGame?.result?.finished ||
      currentGame?.gameOver
    );
  }

  // =========================================
  // Create game screen
  // =========================================

  function createScreen() {
    const home = $("home");
    const sidebar = $("app-sidebar");

    if (home) home.classList.add("hidden");
    if (sidebar) sidebar.classList.add("hidden");

    const existing = $("ag-game-screen");
    if (existing) existing.remove();

    const screen = document.createElement("section");
    screen.id = "ag-game-screen";
    screen.className = "ag-game-screen";

    screen.innerHTML = `
      <div class="ag-game-header">
        <div>
          <h1>Atomic Chess</h1>
          <p>اتاق بازی:
            <strong id="ag-room-code"></strong>
          </p>
          <a class="ag-invite-url" id="ag-invite-url" target="_blank" rel="noopener"></a>
        </div>
        <div class="ag-header-actions">
          <button id="ag-copy-invite" class="button button-primary" type="button">کپی لینک دعوت</button>
          <button id="ag-open-chat" class="button button-outline" type="button">چت</button>
          <button id="ag-leave-room" class="button button-outline" type="button">خروج از اتاق و بازگشت</button>
        </div>
      </div>

      <div class="ag-game-layout">
        <section class="ag-board-panel">
          <div class="ag-player-info">
            <span id="ag-opponent-color">مهره حریف</span>
            <span id="ag-opponent-name">بازیکن مقابل</span>
          </div>

          <div id="ag-board" class="ag-board"></div>
          <div class="ag-clocks" aria-live="off">
            <div class="ag-clock"><span>سفید</span><strong id="ag-clock-white">--:--</strong></div>
            <div class="ag-clock"><span>سیاه</span><strong id="ag-clock-black">--:--</strong></div>
          </div>

          <div class="ag-player-info">
            <span id="ag-my-color">مهره شما</span>
            <span>شما</span>
          </div>

          <div id="ag-status" class="ag-status">
            در حال اتصال به بازی...
          </div>

          <div class="ag-game-actions">
            <button id="ag-draw" class="button button-outline">
              پیشنهاد مساوی
            </button>
            <button id="ag-resign" class="button button-outline">
              تسلیم شدن
            </button>
          </div>

          <div class="ag-voice-panel">
            <h3>گفت‌وگوی صوتی</h3>
            <button id="ag-mic" class="button button-primary">
              روشن کردن میکروفون
            </button>
            <button id="ag-leave-voice" class="button button-outline">
              قطع گفت‌وگوی صوتی
            </button>
            <p id="ag-voice-status">
              گفت‌وگوی صوتی خاموش است.
            </p>
          </div>
        </section>

        <aside class="ag-side-panel">
          <section class="ag-panel">
            <h3>حرکت‌های بازی</h3>
            <div id="ag-move-list" class="ag-move-list">
              هنوز حرکتی ثبت نشده.
            </div>
          </section>

          <section class="ag-panel">
            <h3>چت زنده</h3>
            <div id="ag-chat-list" class="ag-chat-list"></div>
            <form id="ag-chat-form" class="ag-chat-form">
              <input id="ag-chat-input"
                type="text"
                maxlength="500"
                placeholder="پیامت را بنویس..."
                autocomplete="off">
              <button class="button button-primary" type="submit">
                ارسال
              </button>
            </form>
          </section>
        </aside>
      </div>
    `;

    const appShell = document.querySelector(".app-shell");

    if (appShell) {
      appShell.appendChild(screen);
    } else {
      document.body.appendChild(screen);
    }

    $("ag-room-code").textContent = roomCode;
    const inviteDisplay = $("ag-invite-url");
    if (inviteDisplay) {
      const inviteLink = new URL(
        `/?room=${encodeURIComponent(roomCode)}`,
        window.location.origin
      ).toString();
      inviteDisplay.href = inviteLink;
      inviteDisplay.textContent = inviteLink;
    }

    addGameStyles();
    setupPageButtons();
  }

  // =========================================
  // Game styles
  // =========================================

  function addGameStyles() {
    if ($("ag-game-style")) return;

    const style = document.createElement("style");
    style.id = "ag-game-style";

    style.textContent = `
      .ag-game-screen {
        padding: 25px 0 50px;
        direction: rtl;
        --ag-navy: #071629;
        --ag-navy-2: #0c2038;
        --ag-panel: #10243d;
        --ag-gold: #d7ad48;
        --ag-gold-soft: #f0cf79;
        --ag-muted: #a8b5c8;
        color: #f5f7fb;
      }
      .ag-game-screen .ag-game-header,
      .ag-game-screen .ag-board-panel,
      .ag-game-screen .ag-panel {
        background: linear-gradient(145deg, #10243d, #09182b);
        border: 1px solid rgba(215,173,72,.25);
        border-radius: 18px;
        box-shadow: 0 16px 38px rgba(0,0,0,.24), inset 0 1px rgba(255,255,255,.035);
      }
      .ag-game-screen .ag-game-header { padding: 18px 22px; }
      .ag-game-screen .ag-game-header h1 { color: var(--ag-gold-soft); letter-spacing: -.3px; }
      .ag-game-screen .ag-game-header strong { color: var(--ag-gold-soft); }
      .ag-game-screen .ag-panel h3 { color: #f4d78e; border-bottom: 1px solid rgba(215,173,72,.18); padding-bottom: 10px; }
      .ag-game-screen .button-primary { background: linear-gradient(135deg,#d9b24f,#a87920); color:#101827; border-color:#e4c36e; }
      .ag-game-screen .button-outline { border-color: rgba(215,173,72,.42); color:#f1d58f; background:rgba(215,173,72,.06); }
      .ag-game-screen .ag-status { background:#0b1c31; border:1px solid rgba(215,173,72,.2); color:#f1d58f; }
      .ag-game-screen .ag-clock { background:#071629; border:1px solid rgba(215,173,72,.22); color:#fff; }
      .ag-game-screen .ag-clock strong { color:#f4d78e; }
      .ag-game-screen .ag-chat-list { background:rgba(3,12,24,.5); }
      .ag-game-screen .ag-chat-message { background:#172d47; color:#f5f7fb; }
      .ag-game-screen .ag-chat-name { color:#f0cc70; }
      .ag-game-screen .ag-chat-form input { background:#08182b; border-color:rgba(215,173,72,.25); color:#fff; }
      .ag-game-screen .ag-voice-panel { background:#0a1c31; border:1px solid rgba(215,173,72,.16); }
      .ag-game-screen .ag-board { border:5px solid #14243a; border-radius:10px; box-shadow:0 18px 44px rgba(0,0,0,.45),0 0 0 1px rgba(215,173,72,.25); }
      .ag-game-screen .ag-light { background:#e5e7eb; }
      .ag-game-screen .ag-dark { background:#737985; }
      .ag-game-screen .ag-square.ag-selected { background:#d7ad48; }
      .ag-game-screen .ag-coordinate { font-weight:800; }
      .ag-game-screen .ag-game-layout { direction:ltr; }
      .ag-game-screen .ag-board-panel,
      .ag-game-screen .ag-side-panel { direction:rtl; }
      .ag-game-screen .ag-side-panel { gap:14px; }

      .ag-game-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 15px;
        margin-bottom: 25px;
        flex-wrap: wrap;
      }

      .ag-header-actions {
        display: flex;
        align-items: center;
        gap: 8px;
        flex-wrap: wrap;
      }

      .ag-invite-url {
        direction: ltr;
        text-align: right;
        overflow-wrap: anywhere;
        color: var(--muted);
        font-size: 11px !important;
      }

      .ag-game-header h1 {
        font-size: 26px;
        font-weight: 900;
      }

      .ag-game-header p {
        color: var(--muted);
        font-size: 13px;
      }

      .ag-game-header strong {
        color: var(--purple-light);
        direction: ltr;
        display: inline-block;
      }

      .ag-game-layout {
        display: grid;
        grid-template-columns: minmax(280px, 1.2fr)
                               minmax(260px, 0.8fr);
        gap: 22px;
        align-items: start;
      }

      .ag-board-panel,
      .ag-panel {
        background: var(--panel);
        border: 1px solid var(--border);
        border-radius: 18px;
        padding: 20px;
      }

      .ag-player-info {
        display: flex;
        justify-content: space-between;
        gap: 12px;
        padding: 10px 2px;
        color: var(--muted);
        font-size: 13px;
      }

      .ag-clocks {
        display: flex;
        justify-content: space-between;
        gap: 12px;
        max-width: 620px;
        margin: 12px auto;
      }

      .ag-clock {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 18px;
        flex: 1;
        padding: 10px 14px;
        border: 1px solid var(--border);
        border-radius: 10px;
        background: var(--background);
      }

      .ag-clock strong {
        direction: ltr;
        font-variant-numeric: tabular-nums;
        font-size: 19px;
      }

      .ag-board {
        width: min(100%, 720px);
        max-width: 720px;
        aspect-ratio: 1;
        margin: 14px auto;
        display: grid;
        grid-template-columns: repeat(8, minmax(0, 1fr));
        grid-template-rows: repeat(8, minmax(0, 1fr));
        border: 6px solid #202938;
        border-radius: 12px;
        overflow: hidden;
        direction: ltr;
        background: #202938;
        box-shadow:
          0 18px 38px rgba(0, 0, 0, 0.42),
          0 5px 14px rgba(0, 0, 0, 0.28),
          inset 0 0 0 1px rgba(255, 255, 255, 0.18);
      }

      .ag-square {
        position: relative;
        display: grid;
        place-items: center;
        border: 0;
        border-radius: 0;
        padding: 0;
        min-width: 0;
        aspect-ratio: 1;
        font-family: "DejaVu Sans", "Segoe UI Symbol", serif;
        font-size: clamp(25px, 5.7vw, 58px);
        line-height: 1;
        transition: filter 0.12s, background-color 0.12s;
        -webkit-tap-highlight-color: transparent;
      }

      .ag-square:hover {
        filter: brightness(1.09);
      }

      .ag-coordinate {
        position: absolute;
        z-index: 2;
        font-size: clamp(8px, 1.3vw, 12px);
        font-weight: 900;
        line-height: 1;
        pointer-events: none;
        text-shadow: 0 1px 2px rgba(0, 0, 0, 0.3);
      }

      .ag-coordinate.ag-rank { top: 3px; left: 4px; }
      .ag-coordinate.ag-file { right: 4px; bottom: 3px; }
      .ag-light .ag-coordinate { color: #334155; }
      .ag-dark .ag-coordinate { color: #f8fafc; }

      .ag-light {
        background: #f1f5f9;
      }

      .ag-dark {
        background: #64748b;
      }

      .ag-piece-white {
        color: #ffffff;
        -webkit-text-stroke: 1.15px #273449;
        text-shadow:
          0 2px 0 #64748b,
          0 4px 5px rgba(15, 23, 42, 0.72),
          0 0 2px #0f172a;
      }

      .ag-piece-black {
        color: #111827;
        -webkit-text-stroke: 1px #f8fafc;
        text-shadow:
          0 2px 0 rgba(255, 255, 255, 0.55),
          0 4px 5px rgba(15, 23, 42, 0.55);
      }

      .ag-square.ag-selected {
        background: #d7b84c;
      }

      .ag-square.ag-legal::after {
        content: "";
        position: absolute;
        width: 24%;
        height: 24%;
        border-radius: 50%;
        background: rgba(35, 35, 35, 0.3);
      }

      .ag-square.ag-capture {
        box-shadow: inset 0 0 0 5px rgba(220, 65, 75, 0.8);
      }

      .ag-square.ag-last {
        background-image: linear-gradient(
          rgba(255, 220, 80, 0.35),
          rgba(255, 220, 80, 0.35)
        );
      }

      .ag-status {
        text-align: center;
        padding: 13px;
        margin-top: 12px;
        background: var(--panel-light);
        border-radius: 12px;
        font-size: 13px;
      }

      .ag-game-actions {
        display: flex;
        gap: 10px;
        margin-top: 15px;
        flex-wrap: wrap;
      }

      .ag-game-actions button {
        flex: 1;
      }

      .ag-side-panel {
        display: flex;
        flex-direction: column;
        gap: 18px;
      }

      .ag-panel h3,
      .ag-voice-panel h3 {
        font-size: 16px;
        margin-bottom: 13px;
      }

      .ag-move-list {
        color: var(--muted);
        font-size: 13px;
        line-height: 2.2;
        overflow-wrap: anywhere;
      }

      .ag-chat-list {
        height: 280px;
        overflow-y: auto;
        display: flex;
        flex-direction: column;
        gap: 10px;
        padding: 10px;
        background: rgba(0, 0, 0, 0.12);
        border-radius: 12px;
      }

      .ag-chat-message {
        padding: 9px 11px;
        border-radius: 10px;
        background: var(--panel-light);
        overflow-wrap: anywhere;
        font-size: 13px;
      }

      .ag-chat-name {
        color: var(--purple-light);
        font-weight: 800;
        margin-bottom: 3px;
      }

      .ag-chat-form {
        display: flex;
        gap: 8px;
        margin-top: 10px;
      }

      .ag-chat-form input {
        flex: 1;
        min-width: 0;
        background: var(--panel-light);
        color: var(--text);
        border: 1px solid var(--border);
        border-radius: 10px;
        padding: 10px;
      }

      .ag-voice-panel {
        margin-top: 20px;
        padding: 15px;
        border-radius: 13px;
        background: var(--panel-light);
      }

      .ag-voice-panel button {
        margin: 4px;
      }

      .ag-voice-panel p {
        color: var(--muted);
        font-size: 12px;
        margin-top: 8px;
      }

      @media (max-width: 850px) {
        .ag-game-layout {
          grid-template-columns: 1fr;
        }

        .ag-board-panel {
          padding: 12px;
        }

        .ag-board {
          max-width: 560px;
        }
      }

      @media (max-width: 520px) {
        .ag-game-screen {
          padding: 12px 0 32px;
        }

        .ag-game-header {
          align-items: stretch;
          gap: 10px;
          margin-bottom: 14px;
        }

        .ag-header-actions {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          width: 100%;
        }

        .ag-header-actions > * {
          min-width: 0;
          min-height: 44px;
          justify-content: center;
          text-align: center;
        }

        .ag-invite-url {
          display: block;
          max-width: 100%;
          padding: 6px 0;
          line-height: 1.7;
        }

        .ag-board {
          border-width: 3px;
          margin: 10px auto;
        }

        .ag-chat-list {
          height: min(36vh, 240px);
          min-height: 150px;
        }

        .ag-chat-form {
          align-items: stretch;
          flex-wrap: wrap;
        }

        .ag-chat-form input {
          min-height: 44px;
          flex: 1 1 100%;
          font-size: 16px;
        }

        .ag-chat-form button {
          min-height: 44px;
          width: 100%;
        }

        .ag-game-actions button,
        .ag-voice-panel button {
          min-height: 44px;
        }
      }
    `;

    document.head.appendChild(style);
  }

  // =========================================
  // Page buttons
  // =========================================

  function setupPageButtons() {
    $("ag-draw")?.addEventListener("click", offerDraw);
    $("ag-resign")?.addEventListener("click", resign);
    $("ag-mic")?.addEventListener("click", toggleMicrophone);
    $("ag-leave-voice")?.addEventListener("click", leaveVoice);

    $("ag-chat-form")?.addEventListener("submit", sendChat);
    $("ag-copy-invite")?.addEventListener("click", copyInviteLink);
    $("ag-leave-room")?.addEventListener("click", async () => {
      roomCheckStopped = true;
      if (roomCheckTimer) clearTimeout(roomCheckTimer);
      if (voiceJoined || localStream) await leaveVoice();
      if (socket?.connected) socket.disconnect();
      window.location.assign("/");
    });

    $("ag-open-chat")?.addEventListener("click", () => {
      $("ag-chat-form")?.scrollIntoView({ behavior: "smooth", block: "center" });
      $("ag-chat-input")?.focus({ preventScroll: true });
    });
  }

  async function copyInviteLink() {
    const inviteLink = $("ag-invite-url")?.href || new URL(
      `/?room=${encodeURIComponent(roomCode)}`,
      window.location.origin
    ).toString();

    const textArea = document.createElement("textarea");
    textArea.value = inviteLink;
    textArea.setAttribute("readonly", "");
    textArea.style.position = "fixed";
    textArea.style.left = "0";
    textArea.style.top = "0";
    textArea.style.width = "2px";
    textArea.style.height = "2px";
    textArea.style.padding = "0";
    textArea.style.border = "0";
    textArea.style.opacity = "0.01";
    document.body.appendChild(textArea);
    textArea.focus();
    textArea.select();
    textArea.setSelectionRange(0, textArea.value.length);

    let copied = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(inviteLink);
        copied = true;
      }
    } catch {
      copied = false;
    }

    if (!copied) {
      try {
        copied = document.execCommand("copy");
      } catch {
        copied = false;
      }
    }

    textArea.remove();
    const display = $("ag-invite-url");
    if (display) {
      display.href = inviteLink;
      display.textContent = inviteLink;
    }

    showInfo(copied
      ? "لینک دعوت کپی شد."
      : "کپی خودکار ممکن نشد؛ لینک بالای صفحه را دستی کپی کن.");
  }

  // =========================================
  // FEN parser
  // =========================================

  function parseFen(fen) {
    if (typeof fen !== "string") return [];

    const parts = fen.trim().split(/\s+/);
    const position = parts[0];

    if (!position) return [];

    const rows = position.split("/");
    if (rows.length !== 8) return [];

    const board = [];

    for (const row of rows) {
      const squares = [];

      for (const char of row) {
        if (/[1-8]/.test(char)) {
          for (let i = 0; i < Number(char); i++) {
            squares.push(null);
          }
        } else if (/[prnbqkPRNBQK]/.test(char)) {
          squares.push(char);
        } else {
          return [];
        }
      }

      if (squares.length !== 8) return [];

      board.push(squares);
    }

    return board;
  }

  function squareName(row, col) {
    return "abcdefgh"[col] + (8 - row);
  }

  // =========================================
  // Render chess board
  // =========================================

  function renderBoard() {
    if (!currentGame?.fen) return;

    const boardElement = $("ag-board");
    if (!boardElement) return;

    const board = parseFen(currentGame.fen);
    if (board.length !== 8) return;

    boardElement.innerHTML = "";

    const flipped = playerColor === "black";

    const history = currentGame.history || [];
    const lastMove = history.length
      ? history[history.length - 1]
      : null;

    for (let displayRow = 0; displayRow < 8; displayRow++) {
      for (let displayCol = 0; displayCol < 8; displayCol++) {
        const row = flipped ? 7 - displayRow : displayRow;
        const col = flipped ? 7 - displayCol : displayCol;

        const square = squareName(row, col);
        const piece = board[row]?.[col];

        const button = document.createElement("button");
        button.type = "button";

        button.className =
          "ag-square " +
          ((row + col) % 2 === 0 ? "ag-light" : "ag-dark");

        button.dataset.square = square;
        button.setAttribute("aria-label", square);

        if (piece) {
          const color =
            piece === piece.toUpperCase() ? "w" : "b";

          const key = color + piece.toLowerCase();
          button.textContent = PIECES[key] || "";
          button.classList.add(
            color === "w" ? "ag-piece-white" : "ag-piece-black"
          );
          button.setAttribute(
            "aria-label",
            square + (color === "w" ? " مهره سفید" : " مهره سیاه")
          );
        }

        if (displayCol === 0) {
          const rankLabel = document.createElement("span");
          rankLabel.className = "ag-coordinate ag-rank";
          rankLabel.textContent = square[1];
          rankLabel.setAttribute("aria-hidden", "true");
          button.appendChild(rankLabel);
        }

        if (displayRow === 7) {
          const fileLabel = document.createElement("span");
          fileLabel.className = "ag-coordinate ag-file";
          fileLabel.textContent = square[0];
          fileLabel.setAttribute("aria-hidden", "true");
          button.appendChild(fileLabel);
        }

        if (selectedSquare === square) {
          button.classList.add("ag-selected");
        }

        if (legalMoves.some((move) => move.to === square)) {
          button.classList.add(
            piece ? "ag-capture" : "ag-legal"
          );
        }

        if (
          lastMove &&
          (lastMove.from === square || lastMove.to === square)
        ) {
          button.classList.add("ag-last");
        }

        button.addEventListener("click", () => {
          selectSquare(square);
        });

        boardElement.appendChild(button);
      }
    }
  }

  // =========================================
  // Select square
  // =========================================

  async function selectSquare(square) {
    if (!currentGame || isGameFinished()) return;

    const turn = normalizeTurn(currentGame.turn);

    if (turn !== playerColor) {
      showInfo("الان نوبت حریف است.");
      return;
    }

    if (selectedSquare) {
      const targetMove = legalMoves.find(
        (move) => move.to === square
      );

      if (targetMove) {
        await makeMove(selectedSquare, square, targetMove);
        return;
      }
    }

    const board = parseFen(currentGame.fen);
    const row = 8 - Number(square[1]);
    const col = "abcdefgh".indexOf(square[0]);
    const piece = board[row]?.[col];

    if (!piece) {
      selectedSquare = null;
      legalMoves = [];
      renderBoard();
      return;
    }

    const pieceIsWhite = piece === piece.toUpperCase();

    if (
      (pieceIsWhite && playerColor !== "white") ||
      (!pieceIsWhite && playerColor !== "black")
    ) {
      selectedSquare = null;
      legalMoves = [];
      renderBoard();
      return;
    }

    selectedSquare = square;
    legalMoves = [];
    renderBoard();

    const response = await emitWithAck(
      "game:legal-moves",
      {
        roomCode,
        square
      }
    );

    if (!response.success) {
      showError(
        response.message ||
        "دریافت حرکت‌های مجاز ناموفق بود."
      );

      selectedSquare = null;
      legalMoves = [];
    } else {
      legalMoves = response.moves || [];
    }

    renderBoard();
  }

  // =========================================
  // Make move
  // =========================================

  async function makeMove(from, to, move) {
    let promotion = move.promotion;

    const isPawnPromotion =
      move.piece === "p" &&
      (to[1] === "8" || to[1] === "1");

    if (isPawnPromotion) {
      promotion = window.prompt(
        "مهره ارتقا را انتخاب کن: q وزیر، r رخ، b فیل، n اسب",
        "q"
      );

      if (!promotion) return;

      promotion = promotion.toLowerCase();

      if (!["q", "r", "b", "n"].includes(promotion)) {
        showError("انتخاب مهره معتبر نیست.");
        return;
      }
    }

    const response = await emitWithAck(
      "game:move",
      {
        roomCode,
        from,
        to,
        promotion
      }
    );

    if (!response.success) {
      showError(response.message || "حرکت انجام نشد.");
      return;
    }

    selectedSquare = null;
    legalMoves = [];
  }

  // =========================================
  // Move history
  // =========================================

  function renderMoves() {
    const element = $("ag-move-list");
    if (!element) return;

    const history = currentGame?.history || [];

    if (!history.length) {
      element.textContent = "هنوز حرکتی ثبت نشده.";
      return;
    }

    const lines = [];

    for (let i = 0; i < history.length; i += 2) {
      const white = history[i]?.san || "";
      const black = history[i + 1]?.san || "";

      lines.push(
        `${Math.floor(i / 2) + 1}. ${white} ${black}`
      );
    }

    element.textContent = lines.join(" | ");
  }

  function formatClock(milliseconds) {
    const totalSeconds = Math.ceil(Math.max(0, milliseconds) / 1000);
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return String(minutes).padStart(2, "0") + ":" + String(seconds).padStart(2, "0");
  }

  function renderClocks() {
    if (!clockSnapshot) return;
    const elapsed = clockSnapshot.running ? Math.max(0, Date.now() - clockReceivedAt) : 0;
    const white = Math.max(0, clockSnapshot.whiteMs - (clockSnapshot.turn === "white" ? elapsed : 0));
    const black = Math.max(0, clockSnapshot.blackMs - (clockSnapshot.turn === "black" ? elapsed : 0));
    const whiteElement = $("ag-clock-white");
    const blackElement = $("ag-clock-black");
    if (whiteElement) whiteElement.textContent = formatClock(white);
    if (blackElement) blackElement.textContent = formatClock(black);
  }

  function startClockDisplay() {
    if (clockInterval) clearInterval(clockInterval);
    clockInterval = setInterval(renderClocks, 250);
    renderClocks();
  }
  // =========================================
  // Update game state
  // =========================================

  function updateGame(state) {
    if (!state) return;

    currentGame = state;
    if (state.clock) {
      clockSnapshot = { ...state.clock };
      clockReceivedAt = Date.now();
      startClockDisplay();
    }
    selectedSquare = null;
    legalMoves = [];

    renderBoard();
    renderMoves();

    const status = $("ag-status");
    if (!status) return;

    const turn = normalizeTurn(state.turn);

    if (state.result?.finished || state.gameOver) {
      status.textContent = "بازی به پایان رسید.";
      disableGameActions();
    } else if (turn === playerColor) {
      status.textContent = "نوبت شماست.";
      enableGameActions();
    } else {
      status.textContent = "نوبت حریف است.";
      enableGameActions();
    }

    if (state.isCheck) {
      status.textContent += " شاه در کیش است!";
    }
  }

  function enableGameActions() {
    if ($("ag-draw")) $("ag-draw").disabled = false;
    if ($("ag-resign")) $("ag-resign").disabled = false;
  }

  function disableGameActions() {
    if ($("ag-draw")) $("ag-draw").disabled = true;
    if ($("ag-resign")) $("ag-resign").disabled = true;
  }

  // =========================================
  // Draw offer
  // =========================================

  async function offerDraw() {
    if (isGameFinished()) return;

    const response = await emitWithAck(
      "game:offer-draw",
      { roomCode }
    );

    if (response.success) {
      showInfo("پیشنهاد مساوی ارسال شد.");
    } else {
      showError(
        response.message || "ارسال پیشنهاد مساوی ناموفق بود."
      );
    }
  }

  // =========================================
  // Resign
  // =========================================

  async function resign() {
    if (isGameFinished()) return;

    if (!window.confirm("مطمئنی می‌خوای تسلیم بشی؟")) {
      return;
    }

    const response = await emitWithAck(
      "game:resign",
      { roomCode }
    );

    if (!response.success) {
      showError(
        response.message || "تسلیم شدن انجام نشد."
      );
    }
  }

  // =========================================
  // Finish game
  // =========================================

  function finishGame(data) {
    const status = $("ag-status");
    if (!status) return;

    const messages = {
      "1-0": "بازی تمام شد؛ سفید برنده شد.",
      "0-1": "بازی تمام شد؛ سیاه برنده شد.",
      "1/2-1/2": "بازی با نتیجه مساوی تمام شد.",
      white_win: "بازی تمام شد؛ سفید برنده شد.",
      black_win: "بازی تمام شد؛ سیاه برنده شد.",
      draw: "بازی با نتیجه مساوی تمام شد."
    };

    status.textContent =
      messages[data?.result] || "بازی به پایان رسید.";

    if (clockSnapshot) {
      clockSnapshot.running = false;
      renderClocks();
    }

    if (currentGame) {
      currentGame.result = {
        finished: true,
        result: data?.result || "draw"
      };

      currentGame.gameOver = true;
    }

    disableGameActions();
  }

  // =========================================
  // Chat
  // =========================================

  function appendChatMessage(data) {
    if (!data || !data.message) return;

    const list = $("ag-chat-list");
    if (!list) return;

    const message = document.createElement("div");
    message.className = "ag-chat-message";

    const name = document.createElement("div");
    name.className = "ag-chat-name";
    name.textContent =
      data.displayName || data.username || "بازیکن";

    const text = document.createElement("div");
    text.textContent = data.message;

    message.append(name, text);
    list.appendChild(message);

    list.scrollTop = list.scrollHeight;
  }

  async function loadChatHistory() {
    const response = await emitWithAck(
      "chat:history",
      { roomCode }
    );

    if (!response.success) {
      showError(response.message);
      return;
    }

    if (!Array.isArray(response.messages)) return;

    const list = $("ag-chat-list");
    if (list) list.innerHTML = "";

    response.messages.forEach(appendChatMessage);
  }

  async function sendChat(event) {
    event.preventDefault();

    const input = $("ag-chat-input");
    if (!input) return;

    const message = input.value.trim();

    if (!message) return;

    if (message.length > 500) {
      showError("پیام نباید بیشتر از ۵۰۰ کاراکتر باشد.");
      return;
    }

    const response = await emitWithAck(
      "chat:send",
      {
        roomCode,
        message
      }
    );

    if (!response.success) {
      showError(
        response.message || "ارسال پیام انجام نشد."
      );
      return;
    }

    // پیام از طریق رویداد chat:message دریافت می‌شود.
    // اینجا دوباره به لیست اضافه نمی‌کنیم تا تکراری نشود.

    input.value = "";
    input.focus();
  }

  // =========================================
  // Voice chat
  // =========================================

  function setVoiceStatus(message) {
    const element = $("ag-voice-status");
    if (element) element.textContent = message;
  }


  async function loadIceServers() {
    try {
      const response = await fetch("/api/config/realtime", {
        credentials: "same-origin",
        headers: { Accept: "application/json" }
      });

      if (!response.ok) return;

      const data = await response.json();
      if (
        Array.isArray(data.iceServers) &&
        data.iceServers.length > 0
      ) {
        rtcIceServers = data.iceServers;
      }
    } catch (error) {
      // STUN remains available when the optional TURN service is not configured.
      console.warn("Could not load optional TURN configuration:", error.message);
    }
  }

  async function getMicrophone() {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error(
        "مرورگر از دسترسی میکروفون پشتیبانی نمی‌کند."
      );
    }

    return navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true
      },
      video: false
    });
  }

  function createPeerConnection(targetSocketId) {
    if (peers.has(targetSocketId)) {
      return peers.get(targetSocketId);
    }

    const peer = new RTCPeerConnection({
      iceServers: rtcIceServers
    });

    if (localStream) {
      localStream.getTracks().forEach((track) => {
        peer.addTrack(track, localStream);
      });
    }

    peer.onicecandidate = (event) => {
      if (!event.candidate) return;

      socket.emit("voice:signal", {
        roomCode,
        target: targetSocketId,
        signal: {
          candidate: event.candidate
        }
      });
    };

    peer.ontrack = (event) => {
      let audio = audioElements.get(targetSocketId);

      if (!audio) {
        audio = document.createElement("audio");
        audio.autoplay = true;
        audio.playsInline = true;

        audioElements.set(targetSocketId, audio);
        document.body.appendChild(audio);
      }

      audio.srcObject = event.streams[0];

      audio.play().catch(() => {
        setVoiceStatus(
          "برای شنیدن صدای حریف، اجازه پخش صدا را بده."
        );
      });
    };

    peer.onconnectionstatechange = () => {
      if (
        peer.connectionState === "failed" ||
        peer.connectionState === "closed"
      ) {
        closePeer(targetSocketId);
      }
    };

    peers.set(targetSocketId, peer);

    return peer;
  }

  async function sendSignal(targetSocketId, signal) {
    const response = await emitWithAck(
      "voice:signal",
      {
        roomCode,
        target: targetSocketId,
        signal
      }
    );

    if (!response.success) {
      console.warn(
        "Voice signal was not delivered:",
        response.message
      );
    }
  }

  async function sendOffer(targetSocketId) {
    const peer = createPeerConnection(targetSocketId);

    const offer = await peer.createOffer();

    await peer.setLocalDescription(offer);

    await sendSignal(targetSocketId, {
      description: peer.localDescription
    });
  }

  async function handleVoiceSignal(data) {
    if (!data?.from || !data.signal) return;

    try {
      const peer = createPeerConnection(data.from);
      const signal = data.signal;

      if (signal.description) {
        await peer.setRemoteDescription(signal.description);

        const queued = pendingCandidates.get(data.from) || [];

        for (const candidate of queued) {
          await peer.addIceCandidate(candidate);
        }

        pendingCandidates.delete(data.from);

        if (signal.description.type === "offer") {
          const answer = await peer.createAnswer();

          await peer.setLocalDescription(answer);

          await sendSignal(data.from, {
            description: peer.localDescription
          });
        }
      }

      if (signal.candidate) {
        if (peer.remoteDescription) {
          await peer.addIceCandidate(signal.candidate);
        } else {
          const queued = pendingCandidates.get(data.from) || [];
          queued.push(signal.candidate);
          pendingCandidates.set(data.from, queued);
        }
      }
    } catch (error) {
      console.error("Voice signal error:", error);

      setVoiceStatus(
        "برقراری ارتباط صوتی با مشکل روبه‌رو شد."
      );
    }
  }

  async function joinVoice() {
    if (voiceJoined) return;

    try {
      setVoiceStatus(
        "در حال آماده‌سازی اتصال صوتی و درخواست دسترسی میکروفون..."
      );

      await loadIceServers();

      if (!localStream) {
        localStream = await getMicrophone();
      }

      localStream.getAudioTracks().forEach((track) => {
        track.enabled = true;
      });

      const response = await emitWithAck(
        "voice:join",
        { roomCode }
      );

      if (!response.success) {
        throw new Error(
          response.message ||
          "ورود به گفت‌وگوی صوتی ناموفق بود."
        );
      }

      const muteResponse = await emitWithAck(
        "voice:mute",
        {
          roomCode,
          muted: false
        }
      );

      if (!muteResponse.success) {
        await emitWithAck(
          "voice:leave",
          { roomCode }
        );

        throw new Error(
          muteResponse.message ||
          "روشن کردن میکروفون در سرور انجام نشد."
        );
      }

      voiceJoined = true;
      microphoneEnabled = true;

      const button = $("ag-mic");

      if (button) {
        button.textContent = "خاموش کردن میکروفون";
      }

      setVoiceStatus("میکروفون روشن است.");

      for (const participant of response.participants || []) {
        if (participant.socketId) {
          await sendOffer(participant.socketId);
        }
      }
    } catch (error) {
      if (localStream) {
        localStream.getTracks().forEach((track) => {
          track.stop();
        });

        localStream = null;
      }

      voiceJoined = false;
      microphoneEnabled = false;

      setVoiceStatus(
        error.message ||
        "فعال‌سازی میکروفون ناموفق بود."
      );
    }
  }

  async function leaveVoice() {
    if (socket && voiceJoined) {
      await emitWithAck(
        "voice:leave",
        { roomCode }
      );
    }

    peers.forEach((peer) => {
      peer.close();
    });

    peers.clear();
    pendingCandidates.clear();

    audioElements.forEach((audio) => {
      audio.srcObject = null;
      audio.remove();
    });

    audioElements.clear();

    if (localStream) {
      localStream.getTracks().forEach((track) => {
        track.stop();
      });

      localStream = null;
    }

    voiceJoined = false;
    microphoneEnabled = false;

    const button = $("ag-mic");

    if (button) {
      button.textContent = "روشن کردن میکروفون";
    }

    setVoiceStatus("گفت‌وگوی صوتی خاموش است.");
  }

  function closePeer(socketId) {
    const peer = peers.get(socketId);

    if (peer) {
      peer.onicecandidate = null;
      peer.ontrack = null;
      peer.close();
      peers.delete(socketId);
    }

    const audio = audioElements.get(socketId);

    if (audio) {
      audio.srcObject = null;
      audio.remove();
      audioElements.delete(socketId);
    }

    pendingCandidates.delete(socketId);
  }

  async function toggleMicrophone() {
    if (!voiceJoined) {
      await joinVoice();
      return;
    }

    const nextEnabled = !microphoneEnabled;

    const response = await emitWithAck(
      "voice:mute",
      {
        roomCode,
        muted: !nextEnabled
      }
    );

    if (!response.success) {
      showError(
        response.message ||
        "تغییر وضعیت میکروفون ناموفق بود."
      );

      return;
    }

    microphoneEnabled = nextEnabled;

    localStream?.getAudioTracks().forEach((track) => {
      track.enabled = microphoneEnabled;
    });

    const button = $("ag-mic");

    if (button) {
      button.textContent = microphoneEnabled
        ? "خاموش کردن میکروفون"
        : "روشن کردن میکروفون";
    }

    setVoiceStatus(
      microphoneEnabled
        ? "میکروفون روشن است."
        : "میکروفون خاموش است."
    );
  }

  // =========================================
  // Socket events
  // =========================================

  function setupSocketEvents() {
    socket.on("game:updated", (data) => {
      if (data?.game) {
        updateGame(data.game);
      }

      if (data?.outcome?.finished) {
        finishGame({
          result: data.outcome.result,
          reason: data.outcome.reason
        });
      }
    });

    socket.on("game:finished", finishGame);

    socket.on("game:draw-offered", async () => {
      const accept = window.confirm(
        "حریف پیشنهاد مساوی داده است. قبول می‌کنی؟"
      );

      const response = await emitWithAck(
        "game:respond-draw",
        {
          roomCode,
          accept
        }
      );

      if (!response.success) {
        showError(response.message);
      }
    });

    socket.on("game:draw-declined", () => {
      showInfo("حریف پیشنهاد مساوی را رد کرد.");
    });

    socket.on("game:player-connected", () => {
      showInfo("حریف به بازی متصل شد.");
    });

    socket.on("game:player-disconnected", () => {
      showInfo("اتصال حریف قطع شد.");
    });

    socket.on("chat:message", appendChatMessage);

    socket.on("voice:signal", handleVoiceSignal);

    socket.on("voice:participant-joined", () => {
      setVoiceStatus(
        "بازیکن دیگری وارد گفت‌وگوی صوتی شد."
      );
    });

    socket.on("voice:participant-left", () => {
      setVoiceStatus(
        "یکی از بازیکنان از گفت‌وگوی صوتی خارج شد."
      );
    });

    socket.on("voice:mute-changed", (data) => {
      if (data?.userId === undefined) return;

      setVoiceStatus(
        data.muted
          ? "میکروفون یکی از بازیکنان خاموش شد."
          : "میکروفون یکی از بازیکنان روشن شد."
      );
    });
  }

  // =========================================
  // Connect to game
  // =========================================

  async function joinGame() {
    const response = await emitWithAck(
      "game:join",
      { roomCode }
    );

    if (!response.success) {
      const message = response.message || "";

      if (message.includes("هنوز هر دو بازیکن")) {
        showInfo("اتاق ساخته شد؛ منتظر ورود بازیکن دوم هستیم...");
        return "waiting";
      }

      showError(message || "ورود به بازی انجام نشد.");

      // Only retry automatically for a temporary missing socket response.
      return message.includes("پاسخی از سرور") ? "retry" : false;
    }

    playerColor = response.color;

    updateGame(response.game);

    const myColor = $("ag-my-color");
    const opponentColor = $("ag-opponent-color");

    if (myColor) {
      myColor.textContent =
        playerColor === "white"
          ? "مهره سفید"
          : "مهره سیاه";
    }

    if (opponentColor) {
      opponentColor.textContent =
        playerColor === "white"
          ? "مهره سیاه"
          : "مهره سفید";
    }

    await loadChatHistory();
    roomCheckStopped = true;
    if (roomCheckTimer) {
      clearTimeout(roomCheckTimer);
      roomCheckTimer = null;
    }
    return true;
  }

  function scheduleRoomCheck() {
    if (roomCheckStopped || roomCheckTimer) return;

    roomCheckTimer = setTimeout(async () => {
      roomCheckTimer = null;

      if (!socket?.connected || joiningGame || roomCheckStopped) {
        if (!roomCheckStopped) scheduleRoomCheck();
        return;
      }

      try {
        const response = await fetch(
          `/api/rooms/${encodeURIComponent(roomCode)}`,
          { credentials: "same-origin", cache: "no-store" }
        );
        const data = await response.json().catch(() => ({}));

        if (!response.ok) {
          throw new Error(data.error || "بررسی وضعیت اتاق ناموفق بود.");
        }

        if (data.room?.status === "playing") {
          joiningGame = true;
          const joined = await joinGame();
          joiningGame = false;

          if (joined === "waiting" || joined === "retry") {
            scheduleRoomCheck();
          } else if (!joined) {
            roomCheckStopped = true;
          }
          return;
        }

        if (["closed", "finished"].includes(data.room?.status)) {
          roomCheckStopped = true;
          showError("این اتاق دیگر فعال نیست.");
          return;
        }

      } catch (error) {
        console.warn("Room status check failed:", error.message);
      }

      scheduleRoomCheck();
    }, 2000);
  }

  async function startGame() {
    if (!/^[A-F0-9]{6,8}$/.test(roomCode)) {
      showError("کد اتاق معتبر نیست.");
      return;
    }

    if (!alreadyJoined) {
      const status = $("ag-status");

      if (status) {
        status.textContent =
          "در حال آماده‌سازی ورود به اتاق...";
      }

      return;
    }

    if (typeof window.io !== "function") {
      showError(
        "کتابخانه اتصال به سرور بارگذاری نشده است."
      );

      return;
    }

    socket = window.io();

    setupSocketEvents();

    socket.on("connect", async () => {
      if (joiningGame) return;

      joiningGame = true;
      const joined = await joinGame();
      joiningGame = false;

      if (joined === "waiting" || joined === "retry") {
        scheduleRoomCheck();
      }
    });

    socket.on("connect_error", () => {
      showError(
        "اتصال به سرور برقرار نشد. صفحه را دوباره بارگذاری کن."
      );
    });

    socket.on("disconnect", () => {
      showInfo(
        "اتصال به سرور قطع شد. در حال تلاش برای اتصال مجدد..."
      );

      voiceJoined = false;
      microphoneEnabled = false;
    });
  }

  // =========================================
  // Cleanup
  // =========================================

  window.addEventListener("beforeunload", () => {
    if (clockInterval) clearInterval(clockInterval);

    if (socket && voiceJoined) {
      socket.emit("voice:leave", { roomCode });
    }

    if (localStream) {
      localStream.getTracks().forEach((track) => {
        track.stop();
      });
    }

    peers.forEach((peer) => {
      peer.close();
    });

    audioElements.forEach((audio) => {
      audio.srcObject = null;
    });
  });

  // =========================================
  // Initialize
  // =========================================

  // فقط وقتی کاربر واقعاً وارد اتاق بازی شده،
  // صفحه بازی ساخته و اتصال برقرار می‌شود.
  if (roomCode && alreadyJoined) {
    createScreen();
    startGame();
  }

})();
