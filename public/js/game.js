
(() => {
  "use strict";

  // =========================================
  // Atomic Chess - Game Client
  // =========================================

  const params = new URLSearchParams(window.location.search);
  const roomCode = (params.get("room") || "").trim().toUpperCase();
  const alreadyJoined = params.get("joined") === "1";
  const isSpectator = params.get("spectator") === "1";

  const $ = (id) => document.getElementById(id);

  // Use real filled SVG artwork instead of font-dependent Unicode glyphs.
  // The Cburnett set is the same classic piece family used by Lichess.
  const PIECES = {
    wk: "wK", wq: "wQ", wr: "wR", wb: "wB",
    wn: "wN", wp: "wP", bk: "bK", bq: "bQ",
    br: "bR", bb: "bB", bn: "bN", bp: "bP"
  };
  const PIECE_ASSET_BASE = "https://lichess1.org/assets/piece/cburnett/";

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
  const activeMoveAnimations = new Map();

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
    const topbar = document.querySelector(".topbar");

    document.documentElement.classList.remove("ac-room-route");
    document.body.classList.add("ag-room-active");
    if (home) home.classList.add("hidden");
    if (sidebar) sidebar.classList.add("hidden");
    if (topbar) topbar.classList.add("hidden");

    const existing = $("ag-game-screen");
    if (existing) existing.remove();

    const screen = document.createElement("section");
    screen.id = "ag-game-screen";
    screen.className = "ag-game-screen";

    screen.innerHTML = `
      <div class="ag-game-layout">
        <aside class="ag-side-panel">
          <div class="ag-game-header">
            <button id="ag-leave-room" class="button button-outline" type="button">خروج از بازی</button>
            <span class="ag-room-code-label">اتاق <strong id="ag-room-code"></strong></span>
            <a class="ag-invite-url" id="ag-invite-url" target="_blank" rel="noopener" aria-hidden="true"></a>
            <button id="ag-open-chat" type="button" hidden>چت</button>
          </div>

          <section class="ag-panel ag-moves-panel">
            <h3>تاریخچهٔ حرکات</h3>
            <div id="ag-move-list" class="ag-move-list">هنوز حرکتی ثبت نشده.</div>
          </section>

          <section class="ag-panel ag-chat-panel">
            <h3>چت</h3>
            <div id="ag-chat-list" class="ag-chat-list"></div>
            <form id="ag-chat-form" class="ag-chat-form">
              <input id="ag-chat-input" type="text" maxlength="500"
                placeholder="پیامت را بنویس..." autocomplete="off">
              <button class="button button-primary" type="submit">ارسال</button>
            </form>
          </section>

          <section class="ag-controls-panel">
            <div class="ag-voice-panel">
              <button id="ag-mic" class="button button-primary" type="button">روشن کردن میکروفون</button>
              <button id="ag-leave-voice" class="button button-outline" type="button" hidden>قطع گفت‌وگوی صوتی</button>
              <p id="ag-voice-status">میکروفون خاموش است.</p>
            </div>
            <button id="ag-takeback" class="button button-outline" type="button">درخواست برگشت آخرین حرکت</button>
            <button id="ag-resign" class="button button-outline" type="button">تسلیم شدن</button>
          </section>
        </aside>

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
            <span id="ag-my-color">مهره شما</span><span>شما</span>
          </div>
          <div id="ag-status" class="ag-status">در حال اتصال به بازی...</div>
        </section>
      </div>
    `;

    // Mount the live game directly under body so the site's centered
    // app-shell grid/width cannot constrain or clip the room layout.
    if (isSpectator) {
      const exitButton = screen.querySelector("#ag-leave-room");
      if (exitButton) exitButton.textContent = "خروج از تماشا";
      screen.querySelector(".ag-controls-panel")?.classList.add("hidden");
    }

    document.body.appendChild(screen);

    // Prevent the board from flashing before the server decides whether
    // this room is waiting for its second player or is already active.
    showWaitingScreen("در حال بررسی وضعیت اتاق...");

    $("ag-room-code").textContent = roomCode;
    const inviteDisplay = $("ag-invite-url");
    if (inviteDisplay) {
      const inviteLink = new URL(
        `/?room=${encodeURIComponent(roomCode)}&joined=1`,
        window.location.origin
      ).toString();
      inviteDisplay.href = inviteLink;
      inviteDisplay.textContent = inviteLink;
    }

    addGameStyles();
    setupPageButtons();
    loadGamePreferences();
  }

  async function loadGamePreferences() {
    try {
      const response = await fetch("/api/users/me/preferences", {
        credentials: "same-origin",
        cache: "no-store"
      });
      if (!response.ok) return;
      const data = await response.json();
      const preferences = data.preferences || {};
      document.body.dataset.acBoard = preferences.board_theme || "green";
      document.body.dataset.acPieces = preferences.piece_style || "classic";
    } catch (error) {
      console.warn("Could not load saved board preferences:", error.message);
    }
  }

  function showWaitingScreen(message = "منتظریم بازیکن دوم وارد شود.") {
    const screen = $("ag-game-screen");
    const layout = screen?.querySelector(".ag-game-layout");
    if (!screen || !layout) return;

    document.body.classList.add("ag-room-waiting");
    layout.hidden = true;

    let panel = $("ag-waiting-panel");
    if (!panel) {
      panel = document.createElement("section");
      panel.id = "ag-waiting-panel";
      panel.className = "ag-waiting-panel";
      panel.innerHTML = `
        <div class="ag-waiting-card">
          <div class="ag-waiting-icon">♟</div>
          <h2>اتاق آماده است!</h2>
          <p class="ag-waiting-message">${message}</p>
          <strong class="ag-waiting-code"></strong>
          <p class="ag-waiting-hint">لینک دعوت را برای دوستت بفرست تا بازی شروع شود.</p>
          <button id="ag-waiting-copy" class="button button-primary" type="button">کپی لینک دعوت</button>
          <p class="ag-waiting-live" aria-live="polite">در حال بررسی ورود حریف…</p>
        </div>`;
      screen.appendChild(panel);
      $("ag-waiting-copy")?.addEventListener("click", async () => {
        const link = $("ag-invite-url")?.href;
        if (!link) return;
        try {
          await navigator.clipboard.writeText(link);
          showInfo("لینک دعوت کپی شد.");
        } catch {
          showInfo("لینک دعوت در بالای صفحه قرار دارد؛ آن را کپی کن.");
        }
      });
    }
    const code = panel.querySelector(".ag-waiting-code");
    if (code) code.textContent = roomCode;
    const messageNode = panel.querySelector(".ag-waiting-message");
    if (messageNode) messageNode.textContent = message;
  }

  function hideWaitingScreen() {
    document.body.classList.remove("ag-room-waiting");
    $("ag-waiting-panel")?.remove();
    const layout = $("ag-game-screen")?.querySelector(".ag-game-layout");
    if (layout) layout.hidden = false;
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
      .ag-game-screen .ag-square { transition:background-color .16s ease, box-shadow .16s ease; }
      .ag-game-screen .ag-square.ag-king-check { background:#b91c1c !important; box-shadow:inset 0 0 0 4px #fecaca,0 0 18px rgba(239,68,68,.75); animation:ag-king-pulse .8s ease-in-out infinite alternate; }
      .ag-game-screen .ag-square.ag-king-mate { background:#7f1d1d !important; box-shadow:inset 0 0 0 5px #fff,0 0 24px rgba(248,113,113,.95); }
      @keyframes ag-king-pulse { from { filter:brightness(.88); } to { filter:brightness(1.25); } }
      .ag-game-screen .ag-coordinate { font-weight:800; }
      .ag-game-screen .ag-move-row { display:flex; align-items:center; flex-wrap:wrap; gap:7px; padding:5px 0; border-bottom:1px solid rgba(255,255,255,.06); }
      .ag-game-screen .ag-move-number { color:#a8b5c8; min-width:26px; direction:ltr; }
      .ag-game-screen .ag-move-san { color:#f5f7fb; font-weight:700; direction:ltr; }
      .ag-game-screen .ag-move-alert { color:#fecaca; background:rgba(185,28,28,.28); border:1px solid rgba(248,113,113,.35); border-radius:6px; padding:0 6px; font-size:10px; }
      .ag-game-screen .ag-move-quality { color:#f4d78e; background:rgba(215,173,72,.13); border:1px solid rgba(215,173,72,.32); border-radius:6px; padding:0 6px; font-size:11px; font-weight:900; direction:ltr; }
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

      /* Premium room view: no site navigation while a game is open. */
      body.ag-room-active {
        min-height: 100vh;
        background:
          radial-gradient(ellipse at 12% 18%, rgba(198, 157, 65, .13), transparent 34%),
          radial-gradient(ellipse at 88% 82%, rgba(92, 111, 143, .16), transparent 38%),
          #080f1b;
      }
      body.ag-room-active .app-shell {
        width: min(1720px, calc(100% - 36px));
        max-width: none;
      }
      body.ag-room-active .topbar,
      body.ag-room-active .app-sidebar {
        display: none !important;
      }
      body.ag-room-waiting {
        min-height: 100%;
        height: auto;
        overflow-x: hidden;
        overflow-y: auto;
        overscroll-behavior-y: contain;
        touch-action: pan-y;
      }
      body.ag-room-waiting .app-shell {
        min-height: 100dvh;
        height: auto;
        overflow: visible;
      }
      body.ag-room-waiting .ag-game-screen {
        min-height: 100dvh;
        height: auto;
        overflow: visible;
        display: flex;
        flex-direction: column;
        justify-content: flex-start;
        padding: 24px 0 max(32px, env(safe-area-inset-bottom));
      }
      .ag-waiting-panel {
        flex: 0 0 auto;
        min-height: min(72dvh, 680px);
        display: grid;
        place-items: center;
        padding: 18px 12px;
      }
      .ag-waiting-card {
        max-height: none;
        margin: auto;
      }
      .ag-waiting-card {
        width: min(460px,100%);
        padding: 30px 22px;
        text-align: center;
        background: linear-gradient(145deg,#10243d,#09182b);
        border: 1px solid rgba(215,173,72,.3);
        border-radius: 20px;
        box-shadow: 0 16px 38px rgba(0,0,0,.28);
      }
      .ag-waiting-icon { font-size: 42px; color: #f0cf79; margin-bottom: 8px; }
      .ag-waiting-card h2 { color: #f0cf79; margin-bottom: 8px; }
      .ag-waiting-card p { color: #a8b5c8; font-size: 13px; }
      .ag-waiting-code { display: block; color: #f4d78e; font-size: 24px; letter-spacing: 3px; margin: 14px 0; }
      .ag-waiting-hint { margin-bottom: 14px; }
      .ag-waiting-live { margin-top: 16px; }
      .ag-game-screen {
        min-height: 100vh;
        padding: 22px 0 34px;
        color: #f3f5f8;
      }
      .ag-game-screen .ag-game-header,
      .ag-game-screen .ag-board-panel,
      .ag-game-screen .ag-panel {
        background:
          linear-gradient(145deg, rgba(24, 34, 50, .98), rgba(10, 18, 31, .99));
        border: 1px solid rgba(207, 170, 91, .27);
        border-radius: 20px;
        box-shadow: 0 18px 48px rgba(0,0,0,.34), inset 0 1px rgba(255,255,255,.045);
      }
      .ag-game-screen .ag-game-header {
        padding: 18px 24px;
        margin-bottom: 18px;
        border-color: rgba(207,170,91,.34);
        position: relative;
        overflow: hidden;
      }
      .ag-game-screen .ag-game-header::after {
        content: "";
        position: absolute;
        inset: auto 0 0;
        height: 2px;
        background: linear-gradient(90deg, transparent, #c9a354, transparent);
        opacity: .8;
      }
      .ag-game-screen .ag-game-header h1 {
        color: #f0d18a;
        font-size: 24px;
        letter-spacing: .2px;
      }
      .ag-game-screen .ag-game-header p { color: #aeb8c7; }
      .ag-game-screen .ag-game-header strong { color: #f0d18a; }
      .ag-game-screen .ag-invite-url { color: #aab8ca; }
      .ag-game-screen .button-primary {
        background: linear-gradient(135deg,#e1c174,#a77b2e);
        color: #101827;
        border: 1px solid #e8cd8e;
        box-shadow: 0 7px 20px rgba(183,139,56,.2);
      }
      .ag-game-screen .button-outline {
        color: #ecd69e;
        background: rgba(211,174,99,.07);
        border: 1px solid rgba(211,174,99,.34);
      }
      .ag-game-screen .ag-game-layout {
        direction: ltr;
        grid-template-columns: minmax(0, 1.34fr) minmax(300px, .66fr);
        gap: 20px;
        align-items: stretch;
      }
      .ag-game-screen .ag-board-panel,
      .ag-game-screen .ag-side-panel { direction: rtl; }
      .ag-game-screen .ag-board-panel { padding: clamp(14px, 2vw, 24px); }
      .ag-game-screen .ag-board {
        width: min(100%, 760px);
        max-width: 760px;
        border: 7px solid #202a39;
        border-radius: 13px;
        background: #202a39;
        box-shadow: 0 22px 55px rgba(0,0,0,.48), 0 0 0 1px rgba(221,190,126,.3);
      }
      .ag-game-screen .ag-light { background: #e4e6eb; }
      .ag-game-screen .ag-dark { background: #777e8a; }
      .ag-game-screen .ag-square.ag-selected {
        background: #c9a354;
      }
      .ag-game-screen .ag-square.ag-last {
        background-image: linear-gradient(rgba(225,193,116,.42),rgba(225,193,116,.42));
      }
      /* Clean, classic Staunton-like Unicode pieces: no bevels or heavy shadows. */
      .ag-game-screen .ag-square {
        font-family: "DejaVu Sans", "Segoe UI Symbol", serif;
        font-size: clamp(30px, 5.2vw, 56px);
        font-weight: 400;
        line-height: 1;
        text-shadow: none;
        -webkit-text-stroke: 0;
      }
      .ag-game-screen .ag-piece-white {
        color: #fff;
        text-shadow: 0 1px 1px rgba(15, 23, 42, .38);
      }
      .ag-game-screen .ag-piece-black {
        color: #202630;
        text-shadow: 0 1px 0 rgba(255,255,255,.28);
      }
      .ag-game-screen .ag-player-info {
        color: #dce2eb;
        font-size: 14px;
        padding: 12px 4px;
      }
      .ag-game-screen .ag-player-info span:last-child {
        color: #f0d18a;
        font-weight: 800;
      }
      .ag-game-screen .ag-clock {
        background: linear-gradient(145deg,#17263b,#0c1727);
        border: 1px solid rgba(207,170,91,.27);
        border-radius: 13px;
        padding: 12px 16px;
      }
      .ag-game-screen .ag-clock strong {
        color: #f1d38d;
        font-size: 22px;
      }
      .ag-game-screen .ag-status {
        background: rgba(201,163,84,.09);
        border: 1px solid rgba(201,163,84,.22);
        color: #f0d18a;
        border-radius: 12px;
      }
      .ag-game-screen .ag-side-panel { gap: 16px; }
      .ag-game-screen .ag-panel { padding: 18px; }
      .ag-game-screen .ag-panel h3,
      .ag-game-screen .ag-voice-panel h3 {
        color: #f0d18a;
        border-bottom: 1px solid rgba(207,170,91,.2);
        padding-bottom: 11px;
      }
      .ag-game-screen .ag-move-list { color: #c4cedb; }
      .ag-game-screen .ag-chat-list {
        background: rgba(4,10,19,.52);
        border: 1px solid rgba(255,255,255,.05);
        min-height: 210px;
      }
      .ag-game-screen .ag-chat-message {
        background: linear-gradient(145deg,#1d2b40,#142135);
        color: #edf1f7;
        border: 1px solid rgba(255,255,255,.045);
      }
      .ag-game-screen .ag-chat-name { color: #e7c779; }
      .ag-game-screen .ag-chat-form input {
        background: #0c1727;
        color: #f5f6f8;
        border-color: rgba(207,170,91,.28);
        border-radius: 12px;
      }
      .ag-game-screen .ag-voice-panel {
        background: rgba(7,15,27,.68);
        border: 1px solid rgba(207,170,91,.2);
        border-radius: 15px;
      }
      /* Filled SVG pieces: crisp on phones and independent of installed fonts. */
      .ag-game-screen .ag-square .ag-piece-image {
        display: block;
        width: 88%;
        height: 88%;
        object-fit: contain;
        pointer-events: none;
        user-select: none;
        -webkit-user-drag: none;
      }
      .ag-game-screen .ag-square.ag-piece-white,
      .ag-game-screen .ag-square.ag-piece-black {
        color: inherit;
      }
      /* Calm, Lichess-inspired board and flat, readable chess pieces. */
      .ag-game-screen .ag-board {
        border: 5px solid #303b36;
        border-radius: 5px;
        box-shadow: 0 8px 24px rgba(0,0,0,.22);
      }
      .ag-game-screen .ag-light { background: #eeeed2; }
      .ag-game-screen .ag-dark { background: #769656; }
      .ag-game-screen .ag-square {
        font-family: "Noto Sans Symbols 2", "DejaVu Sans", "Segoe UI Symbol", serif;
        font-size: clamp(29px, 5.9vw, 62px);
        font-weight: 400;
        line-height: 1;
        text-shadow: none;
        -webkit-text-stroke: 0;
      }
      .ag-game-screen .ag-piece-white {
        color: #fffdf5;
        -webkit-text-stroke: 0;
        text-shadow: 0 1px 1px rgba(0,0,0,.52);
      }
      .ag-game-screen .ag-piece-black {
        color: #252a2a;
        -webkit-text-stroke: 0;
        text-shadow: 0 1px 1px rgba(255,255,255,.2);
      }
      .ag-game-screen .ag-square.ag-selected {
        background: #f6f669;
      }
      .ag-game-screen .ag-square.ag-last {
        background-image: linear-gradient(rgba(246,246,105,.48),rgba(246,246,105,.48));
      }
      .ag-game-screen .ag-coordinate {
        font-family: "Vazirmatn", sans-serif;
        font-weight: 700;
        text-shadow: none;
      }
      @media (max-width: 900px) {
        body.ag-room-active .app-shell { width: min(100% - 20px, 760px); }
        .ag-game-screen .ag-game-layout { grid-template-columns: 1fr; }
        .ag-game-screen .ag-side-panel { display: grid; grid-template-columns: 1fr; }
        .ag-game-screen .ag-board { max-width: 680px; }
      }
      @media (max-width: 520px) {
        .ag-game-screen { padding-top: 10px; }
        .ag-game-screen .ag-game-header { padding: 14px; border-radius: 15px; }
        .ag-game-screen .ag-game-header h1 { font-size: 20px; }
        .ag-game-screen .ag-board-panel { padding: 9px; }
        .ag-game-screen .ag-board { border-width: 4px; }
        .ag-game-screen .ag-clock { padding: 9px 10px; }
        .ag-game-screen .ag-clock strong { font-size: 18px; }
      }

      /* Room pages must not inherit the desktop sidebar's reserved right gutter. */
      body.ag-room-active { width:100%; overflow-x:hidden; }
      body.ag-room-active .app-shell {
        width:min(1100px,calc(100% - 40px)); max-width:100%;
        margin:0 auto !important; min-width:0;
      }
      body.ag-room-active #ag-game-screen {
        display:block; width:100%; max-width:1100px; min-width:0;
        margin:0 auto; padding-left:0; padding-right:0;
      }
      .ag-game-screen, .ag-game-screen * { min-width:0; }
      .ag-game-screen .ag-game-header {
        width:100%; max-width:100%; overflow:hidden;
      }
      .ag-game-screen .ag-game-header > div:first-child {
        flex:1 1 260px; min-width:0; max-width:100%;
      }
      .ag-game-screen .ag-header-actions { flex:0 1 auto; max-width:100%; }
      .ag-game-screen .ag-header-actions .button {
        max-width:100%; white-space:normal; overflow-wrap:anywhere;
      }
      .ag-game-screen .ag-invite-url {
        display:block; max-width:100%; overflow-wrap:anywhere; word-break:break-word;
      }
      body.ag-room-waiting .app-shell {
        width:min(1100px,calc(100% - 40px)); margin:0 auto !important;
      }
      body.ag-room-waiting .ag-game-screen {
        min-height:100dvh; height:auto; justify-content:flex-start;
        padding:18px 0 24px;
      }
      body.ag-room-waiting .ag-waiting-panel {
        width:100%; min-height:min(58dvh,520px); height:auto;
        padding:16px 12px; margin:0 auto; display:grid; place-items:center;
      }
      body.ag-room-waiting .ag-waiting-card {
        width:min(460px,100%); max-width:100%; margin:0 auto;
        padding:clamp(20px,3vw,30px) clamp(16px,3vw,22px);
        overflow-wrap:anywhere;
      }
      body.ag-room-waiting .ag-waiting-card .button {
        max-width:100%; white-space:normal;
      }
      @media (max-width:900px) {
        body.ag-room-active .app-shell, body.ag-room-waiting .app-shell {
          width:min(100% - 24px,760px); margin:0 auto !important;
        }
        body.ag-room-active #ag-game-screen { width:100%; }
      }
      @media (max-width:520px) {
        body.ag-room-waiting .ag-game-screen {
          padding-top:10px; padding-bottom:max(18px,env(safe-area-inset-bottom));
        }
        body.ag-room-waiting .ag-waiting-panel {
          min-height:min(54dvh,440px); padding:12px 4px;
        }
        .ag-game-screen .ag-header-actions {
          display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); width:100%;
        }
        .ag-game-screen .ag-header-actions .button {
          width:100%; padding-inline:8px; font-size:11px;
        }
      }


      /* Desktop game cockpit: keep every control inside one viewport. */
      @media (min-width: 901px) and (min-height: 620px) {
        html:has(body.ag-room-active), body.ag-room-active {
          height:100%;
          min-height:0;
          overflow:hidden !important;
        }
        body.ag-room-active .app-shell {
          height:100dvh;
          min-height:0;
          overflow:hidden;
          display:flex;
          flex-direction:column;
          padding-top:8px;
          padding-bottom:8px;
        }
        body.ag-room-active #ag-game-screen {
          height:100%;
          min-height:0;
          max-height:100%;
          overflow:hidden;
          display:flex;
          flex-direction:column;
          padding:4px 0;
          gap:8px;
        }
        body.ag-room-active .ag-game-screen .ag-game-header {
          flex:0 0 auto;
          min-height:0;
          padding:10px 16px;
          margin:0;
          gap:12px;
          flex-wrap:nowrap;
          align-items:center;
        }
        body.ag-room-active .ag-game-screen .ag-game-header h1 { font-size:20px; }
        body.ag-room-active .ag-game-screen .ag-game-header p { margin:2px 0; font-size:11px; }
        body.ag-room-active .ag-game-screen .ag-invite-url {
          font-size:10px !important;
          line-height:1.25;
          white-space:nowrap;
          overflow:hidden;
          text-overflow:ellipsis;
          max-width:44vw;
        }
        body.ag-room-active .ag-game-screen .ag-header-actions {
          flex-wrap:nowrap;
          gap:6px;
        }
        body.ag-room-active .ag-game-screen .ag-header-actions button {
          min-height:34px;
          padding:6px 10px;
          font-size:11px;
          white-space:nowrap;
        }
        body.ag-room-active .ag-game-screen .ag-game-layout {
          flex:1 1 auto;
          min-height:0;
          height:auto;
          grid-template-columns:minmax(0,1.28fr) minmax(300px,.72fr);
          gap:12px;
          align-items:stretch;
          overflow:hidden;
        }
        body.ag-room-active .ag-game-screen .ag-board-panel {
          min-height:0;
          height:100%;
          overflow:hidden;
          padding:8px 12px;
          display:grid;
          grid-template-rows:auto minmax(0,1fr) auto auto auto auto;
          align-content:stretch;
          gap:4px;
        }
        body.ag-room-active .ag-game-screen .ag-player-info {
          padding:2px 4px;
          min-height:20px;
          font-size:11px;
        }
        body.ag-room-active .ag-game-screen .ag-board {
          width:min(100%, 42vw, calc(100dvh - 470px));
          height:auto;
          max-width:none;
          min-width:0;
          aspect-ratio:1;
          margin:0 auto;
          align-self:center;
          border-width:4px;
        }
        body.ag-room-active .ag-game-screen .ag-square { font-size:clamp(22px,3.2vw,48px); }
        body.ag-room-active .ag-game-screen .ag-clocks {
          width:100%;
          max-width:none;
          gap:8px;
          margin:0;
        }
        body.ag-room-active .ag-game-screen .ag-clock {
          min-height:36px;
          padding:5px 10px;
          border-radius:9px;
          font-size:11px;
        }
        body.ag-room-active .ag-game-screen .ag-clock strong { font-size:17px; }
        body.ag-room-active .ag-game-screen .ag-status {
          margin:0;
          padding:6px 9px;
          min-height:30px;
          font-size:11px;
        }
        body.ag-room-active .ag-game-screen .ag-game-actions {
          margin:0;
          gap:8px;
        }
        body.ag-room-active .ag-game-screen .ag-game-actions button {
          min-height:32px;
          padding:5px 8px;
          font-size:11px;
        }
        body.ag-room-active .ag-game-screen .ag-voice-panel {
          margin:0;
          padding:6px 9px;
          border-radius:10px;
          display:grid;
          grid-template-columns:auto auto minmax(0,1fr);
          align-items:center;
          gap:6px;
        }
        body.ag-room-active .ag-game-screen .ag-voice-panel h3 {
          grid-column:1 / -1;
          margin:0;
          padding:0 0 4px;
          font-size:12px;
        }
        body.ag-room-active .ag-game-screen .ag-voice-panel button {
          margin:0;
          min-height:30px;
          padding:4px 8px;
          font-size:10px;
          white-space:nowrap;
        }
        body.ag-room-active .ag-game-screen .ag-voice-panel p {
          margin:0;
          font-size:10px;
          line-height:1.3;
        }
        body.ag-room-active .ag-game-screen .ag-side-panel {
          min-height:0;
          height:100%;
          overflow:hidden;
          display:grid;
          grid-template-rows:minmax(100px,.65fr) minmax(0,1.35fr);
          gap:10px;
        }
        body.ag-room-active .ag-game-screen .ag-side-panel > .ag-panel {
          min-height:0;
          overflow:hidden;
          padding:10px;
          display:flex;
          flex-direction:column;
          gap:6px;
        }
        body.ag-room-active .ag-game-screen .ag-panel h3 {
          flex:0 0 auto;
          margin:0;
          padding-bottom:6px;
          font-size:13px;
        }
        body.ag-room-active .ag-game-screen .ag-move-list {
          min-height:0;
          overflow-y:auto;
          font-size:11px;
          line-height:1.55;
        }
        body.ag-room-active .ag-game-screen .ag-move-row { padding:2px 0; gap:5px; }
        body.ag-room-active .ag-game-screen .ag-chat-list {
          flex:1 1 auto;
          min-height:0;
          height:auto;
          overflow-y:auto;
          gap:6px;
          padding:7px;
        }
        body.ag-room-active .ag-game-screen .ag-chat-message {
          padding:6px 8px;
          font-size:11px;
        }
        body.ag-room-active .ag-game-screen .ag-chat-form {
          flex:0 0 auto;
          margin:0;
          gap:6px;
        }
        body.ag-room-active .ag-game-screen .ag-chat-form input {
          min-height:34px;
          padding:6px 8px;
          font-size:12px;
        }
        body.ag-room-active .ag-game-screen .ag-chat-form button {
          min-height:34px;
          padding:5px 10px;
          font-size:11px;
        }
      }
      @media (min-width: 901px) and (max-height: 760px) {
        body.ag-room-active .ag-game-screen .ag-board {
          width:min(100%, 40vw, calc(100dvh - 490px));
        }
        body.ag-room-active .ag-game-screen .ag-board-panel { padding:6px 10px; gap:3px; }
        body.ag-room-active .ag-game-screen .ag-voice-panel { padding:4px 8px; }
        body.ag-room-active .ag-game-screen .ag-voice-panel h3 { display:none; }
      }


      /* Rebalance the full game cockpit: remove vertical centering and give the board room. */
      @media (min-width: 901px) and (min-height: 620px) {
        html:has(body.ag-room-active) {
          height:100%;
          overflow:hidden !important;
        }
        body.ag-room-active {
          height:100dvh !important;
          min-height:0 !important;
          overflow:hidden !important;
        }
        body.ag-room-active .app-shell {
          width:min(1720px,calc(100% - 36px)) !important;
          height:100dvh !important;
          min-height:0 !important;
          margin:0 auto !important;
          padding:12px 0 !important;
          overflow:hidden !important;
          display:block !important;
        }
        body.ag-room-active #ag-game-screen {
          width:100% !important;
          height:100% !important;
          max-height:100% !important;
          min-height:0 !important;
          margin:0 !important;
          padding:0 !important;
          display:flex !important;
          flex-direction:column !important;
          gap:12px !important;
          overflow:hidden !important;
        }
        body.ag-room-active #ag-game-screen .ag-game-header {
          flex:0 0 auto !important;
          min-height:88px !important;
          margin:0 !important;
          padding:12px 20px !important;
          display:flex !important;
          align-items:center !important;
          justify-content:space-between !important;
          gap:18px !important;
        }
        body.ag-room-active #ag-game-screen .ag-game-layout {
          flex:1 1 0 !important;
          min-height:0 !important;
          height:auto !important;
          display:grid !important;
          grid-template-columns:minmax(0,1.2fr) minmax(340px,.8fr) !important;
          gap:14px !important;
          overflow:hidden !important;
          align-items:stretch !important;
        }
        body.ag-room-active #ag-game-screen .ag-board-panel {
          height:100% !important;
          min-height:0 !important;
          padding:10px 14px !important;
          display:grid !important;
          grid-template-rows:auto minmax(0,1fr) auto auto auto auto !important;
          gap:5px !important;
          align-content:stretch !important;
          justify-items:stretch !important;
          overflow:hidden !important;
        }
        body.ag-room-active #ag-game-screen .ag-player-info {
          min-height:20px !important;
          padding:2px 4px !important;
          font-size:12px !important;
        }
        body.ag-room-active #ag-game-screen .ag-board {
          width:min(100%,min(620px,calc(100dvh - 400px))) !important;
          height:auto !important;
          max-width:none !important;
          aspect-ratio:1 / 1 !important;
          margin:0 auto !important;
          align-self:center !important;
          justify-self:center !important;
          border-width:4px !important;
        }
        body.ag-room-active #ag-game-screen .ag-square {
          font-size:clamp(26px,3.5vw,54px) !important;
        }
        body.ag-room-active #ag-game-screen .ag-clocks {
          width:100% !important;
          margin:0 !important;
          gap:8px !important;
        }
        body.ag-room-active #ag-game-screen .ag-clock {
          min-height:38px !important;
          padding:5px 12px !important;
        }
        body.ag-room-active #ag-game-screen .ag-clock strong {
          font-size:18px !important;
        }
        body.ag-room-active #ag-game-screen .ag-status {
          min-height:30px !important;
          margin:0 !important;
          padding:5px 10px !important;
          font-size:12px !important;
        }
        body.ag-room-active #ag-game-screen .ag-game-actions {
          margin:0 !important;
          gap:8px !important;
          flex-wrap:nowrap !important;
        }
        body.ag-room-active #ag-game-screen .ag-game-actions button {
          min-height:34px !important;
          padding:5px 10px !important;
          font-size:12px !important;
        }
        body.ag-room-active #ag-game-screen .ag-voice-panel {
          margin:0 !important;
          padding:7px 10px !important;
          display:grid !important;
          grid-template-columns:auto auto minmax(0,1fr) !important;
          align-items:center !important;
          gap:7px !important;
        }
        body.ag-room-active #ag-game-screen .ag-voice-panel h3 {
          grid-column:1 / -1 !important;
          margin:0 !important;
          padding:0 0 4px !important;
          font-size:12px !important;
        }
        body.ag-room-active #ag-game-screen .ag-voice-panel button {
          min-height:32px !important;
          margin:0 !important;
          padding:4px 9px !important;
          font-size:11px !important;
          white-space:nowrap !important;
        }
        body.ag-room-active #ag-game-screen .ag-voice-panel p {
          margin:0 !important;
          font-size:10px !important;
          line-height:1.35 !important;
        }
        body.ag-room-active #ag-game-screen .ag-side-panel {
          height:100% !important;
          min-height:0 !important;
          display:grid !important;
          grid-template-rows:minmax(130px,.72fr) minmax(0,1.28fr) !important;
          gap:12px !important;
          overflow:hidden !important;
        }
        body.ag-room-active #ag-game-screen .ag-side-panel > .ag-panel {
          min-height:0 !important;
          padding:12px !important;
          display:flex !important;
          flex-direction:column !important;
          gap:8px !important;
          overflow:hidden !important;
        }
        body.ag-room-active #ag-game-screen .ag-panel h3 {
          flex:0 0 auto !important;
          margin:0 !important;
          padding-bottom:7px !important;
          font-size:14px !important;
        }
        body.ag-room-active #ag-game-screen .ag-move-list {
          min-height:0 !important;
          overflow-y:auto !important;
          font-size:12px !important;
          line-height:1.7 !important;
        }
        body.ag-room-active #ag-game-screen .ag-chat-list {
          flex:1 1 0 !important;
          min-height:0 !important;
          height:auto !important;
          overflow-y:auto !important;
          padding:8px !important;
        }
        body.ag-room-active #ag-game-screen .ag-chat-form {
          flex:0 0 auto !important;
          margin:0 !important;
        }
        body.ag-room-active #ag-game-screen .ag-chat-form input,
        body.ag-room-active #ag-game-screen .ag-chat-form button {
          min-height:36px !important;
        }
      }


      /* Final room composition: no empty top band, larger board, controls in view. */
      @media (min-width: 901px) {
        html:has(body.ag-room-active) {
          height:100% !important;
          overflow:hidden !important;
        }
        body.ag-room-active {
          position:fixed !important;
          inset:0 !important;
          width:100% !important;
          height:100dvh !important;
          min-height:0 !important;
          margin:0 !important;
          padding:0 !important;
          overflow:hidden !important;
        }
        body.ag-room-active .app-shell {
          position:absolute !important;
          inset:0 !important;
          width:100% !important;
          max-width:none !important;
          height:100dvh !important;
          min-height:0 !important;
          margin:0 !important;
          padding:12px clamp(14px,2vw,32px) !important;
          box-sizing:border-box !important;
          overflow:hidden !important;
        }
        body.ag-room-active #ag-game-screen {
          position:relative !important;
          width:100% !important;
          height:100% !important;
          max-height:100% !important;
          min-height:0 !important;
          margin:0 !important;
          padding:0 !important;
          display:grid !important;
          grid-template-rows:auto minmax(0,1fr) !important;
          gap:12px !important;
          overflow:hidden !important;
        }
        body.ag-room-active #ag-game-screen > .ag-game-header {
          min-height:72px !important;
          margin:0 !important;
          padding:10px 18px !important;
          display:flex !important;
          align-items:center !important;
          justify-content:space-between !important;
          flex-wrap:nowrap !important;
          gap:16px !important;
          overflow:hidden !important;
        }
        body.ag-room-active #ag-game-screen .ag-game-header h1 {
          margin:0 0 2px !important;
          font-size:21px !important;
        }
        body.ag-room-active #ag-game-screen .ag-game-header p {
          margin:2px 0 !important;
          font-size:11px !important;
        }
        body.ag-room-active #ag-game-screen .ag-invite-url {
          display:block !important;
          max-width:42vw !important;
          overflow:hidden !important;
          text-overflow:ellipsis !important;
          white-space:nowrap !important;
          font-size:10px !important;
        }
        body.ag-room-active #ag-game-screen .ag-header-actions {
          display:flex !important;
          flex-wrap:nowrap !important;
          gap:7px !important;
        }
        body.ag-room-active #ag-game-screen .ag-header-actions button {
          min-height:34px !important;
          padding:6px 11px !important;
          font-size:11px !important;
          white-space:nowrap !important;
        }
        body.ag-room-active #ag-game-screen .ag-game-layout {
          width:100% !important;
          height:100% !important;
          min-height:0 !important;
          margin:0 !important;
          display:grid !important;
          grid-template-columns:minmax(0,1.28fr) minmax(330px,.72fr) !important;
          gap:14px !important;
          align-items:stretch !important;
          overflow:hidden !important;
        }
        body.ag-room-active #ag-game-screen .ag-board-panel {
          width:100% !important;
          height:100% !important;
          min-width:0 !important;
          min-height:0 !important;
          margin:0 !important;
          padding:10px 14px !important;
          display:grid !important;
          grid-template-rows:auto minmax(0,1fr) auto auto auto auto !important;
          align-content:stretch !important;
          justify-items:stretch !important;
          gap:5px !important;
          overflow:hidden !important;
        }
        body.ag-room-active #ag-game-screen .ag-player-info {
          min-height:22px !important;
          padding:2px 4px !important;
          font-size:12px !important;
        }
        body.ag-room-active #ag-game-screen #ag-board {
          width:min(100%, min(68dvh, 680px)) !important;
          height:auto !important;
          max-width:none !important;
          max-height:100% !important;
          min-width:0 !important;
          aspect-ratio:1 / 1 !important;
          margin:0 auto !important;
          align-self:center !important;
          justify-self:center !important;
          border-width:4px !important;
        }
        body.ag-room-active #ag-game-screen .ag-square {
          font-size:clamp(25px,3.6vw,54px) !important;
        }
        body.ag-room-active #ag-game-screen .ag-clocks {
          width:100% !important;
          max-width:none !important;
          margin:0 !important;
          gap:8px !important;
        }
        body.ag-room-active #ag-game-screen .ag-clock {
          min-width:0 !important;
          min-height:38px !important;
          padding:5px 10px !important;
        }
        body.ag-room-active #ag-game-screen .ag-clock strong {
          font-size:18px !important;
        }
        body.ag-room-active #ag-game-screen .ag-status {
          min-height:30px !important;
          margin:0 !important;
          padding:5px 9px !important;
          font-size:11px !important;
        }
        body.ag-room-active #ag-game-screen .ag-game-actions {
          margin:0 !important;
          gap:8px !important;
          flex-wrap:nowrap !important;
        }
        body.ag-room-active #ag-game-screen .ag-game-actions button {
          min-width:0 !important;
          min-height:34px !important;
          padding:5px 8px !important;
          font-size:11px !important;
        }
        body.ag-room-active #ag-game-screen .ag-voice-panel {
          min-width:0 !important;
          margin:0 !important;
          padding:6px 9px !important;
          display:grid !important;
          grid-template-columns:auto auto minmax(0,1fr) !important;
          align-items:center !important;
          gap:6px !important;
        }
        body.ag-room-active #ag-game-screen .ag-voice-panel h3 {
          grid-column:1 / -1 !important;
          margin:0 !important;
          padding:0 0 3px !important;
          font-size:12px !important;
        }
        body.ag-room-active #ag-game-screen .ag-voice-panel button {
          min-width:0 !important;
          min-height:32px !important;
          margin:0 !important;
          padding:4px 8px !important;
          font-size:10px !important;
          white-space:nowrap !important;
        }
        body.ag-room-active #ag-game-screen .ag-voice-panel p {
          margin:0 !important;
          font-size:10px !important;
          line-height:1.3 !important;
        }
        body.ag-room-active #ag-game-screen .ag-side-panel {
          width:100% !important;
          height:100% !important;
          min-width:0 !important;
          min-height:0 !important;
          display:grid !important;
          grid-template-rows:minmax(120px,.7fr) minmax(0,1.3fr) !important;
          gap:12px !important;
          overflow:hidden !important;
        }
        body.ag-room-active #ag-game-screen .ag-side-panel > .ag-panel {
          min-width:0 !important;
          min-height:0 !important;
          margin:0 !important;
          padding:11px !important;
          display:flex !important;
          flex-direction:column !important;
          gap:7px !important;
          overflow:hidden !important;
        }
        body.ag-room-active #ag-game-screen .ag-panel h3 {
          flex:0 0 auto !important;
          margin:0 !important;
          padding-bottom:6px !important;
          font-size:13px !important;
        }
        body.ag-room-active #ag-game-screen .ag-move-list,
        body.ag-room-active #ag-game-screen .ag-chat-list {
          min-height:0 !important;
          overflow-y:auto !important;
        }
        body.ag-room-active #ag-game-screen .ag-chat-list {
          flex:1 1 0 !important;
          height:auto !important;
          padding:7px !important;
          gap:6px !important;
        }
        body.ag-room-active #ag-game-screen .ag-chat-form {
          flex:0 0 auto !important;
          margin:0 !important;
          gap:6px !important;
        }
        body.ag-room-active #ag-game-screen .ag-chat-form input,
        body.ag-room-active #ag-game-screen .ag-chat-form button {
          min-height:35px !important;
          padding:5px 8px !important;
          font-size:11px !important;
        }
      }
      @media (min-width: 901px) and (max-height: 760px) {
        body.ag-room-active #ag-game-screen .ag-game-header {
          min-height:62px !important;
          padding:7px 14px !important;
        }
        body.ag-room-active #ag-game-screen .ag-board-panel {
          padding:7px 10px !important;
          gap:3px !important;
        }
        body.ag-room-active #ag-game-screen #ag-board {
          width:min(100%, min(64dvh, 600px)) !important;
        }
        body.ag-room-active #ag-game-screen .ag-voice-panel h3 {
          display:none !important;
        }
        body.ag-room-active #ag-game-screen .ag-voice-panel {
          padding:4px 7px !important;
        }
      }


      /* Hide the site footer in game mode and reserve room for every game control. */
      @media (min-width: 901px) {
        body.ag-room-active .footer,
        body.ag-room-active footer {
          display:none !important;
        }
        body.ag-room-active .app-shell {
          top:0 !important;
          bottom:0 !important;
          padding-top:10px !important;
          padding-bottom:10px !important;
        }
        body.ag-room-active #ag-game-screen {
          grid-template-rows:64px minmax(0,1fr) !important;
          gap:8px !important;
        }
        body.ag-room-active #ag-game-screen > .ag-game-header {
          min-height:64px !important;
          padding:7px 16px !important;
        }
        body.ag-room-active #ag-game-screen .ag-game-layout {
          min-height:0 !important;
          height:100% !important;
          grid-template-columns:minmax(0,1.25fr) minmax(320px,.75fr) !important;
          gap:12px !important;
        }
        body.ag-room-active #ag-game-screen .ag-board-panel {
          grid-template-rows:22px minmax(0,1fr) 40px 22px 34px 48px !important;
          gap:4px !important;
          padding:8px 12px !important;
        }
        body.ag-room-active #ag-game-screen #ag-board {
          width:min(100%, calc(100dvh - 440px), 560px) !important;
          max-height:100% !important;
          height:auto !important;
          aspect-ratio:1 / 1 !important;
        }
        body.ag-room-active #ag-game-screen .ag-player-info {
          min-height:0 !important;
          line-height:1.25 !important;
        }
        body.ag-room-active #ag-game-screen .ag-clocks {
          min-height:0 !important;
        }
        body.ag-room-active #ag-game-screen .ag-clock {
          min-height:36px !important;
          padding:3px 9px !important;
        }
        body.ag-room-active #ag-game-screen .ag-status {
          min-height:0 !important;
          padding:3px 8px !important;
          line-height:1.3 !important;
        }
        body.ag-room-active #ag-game-screen .ag-game-actions button {
          min-height:32px !important;
          padding:3px 8px !important;
        }
        body.ag-room-active #ag-game-screen .ag-voice-panel {
          min-height:0 !important;
          padding:4px 8px !important;
          gap:5px !important;
        }
        body.ag-room-active #ag-game-screen .ag-voice-panel h3 {
          font-size:11px !important;
          padding:0 0 2px !important;
        }
        body.ag-room-active #ag-game-screen .ag-voice-panel button {
          min-height:29px !important;
          padding:3px 7px !important;
        }
        body.ag-room-active #ag-game-screen .ag-side-panel {
          grid-template-rows:minmax(115px,.7fr) minmax(0,1.3fr) !important;
          gap:10px !important;
        }
      }
      @media (min-width: 901px) and (max-height: 760px) {
        body.ag-room-active #ag-game-screen {
          grid-template-rows:56px minmax(0,1fr) !important;
          gap:6px !important;
        }
        body.ag-room-active #ag-game-screen .ag-board-panel {
          grid-template-rows:18px minmax(0,1fr) 34px 18px 30px 40px !important;
          gap:3px !important;
          padding:5px 8px !important;
        }
        body.ag-room-active #ag-game-screen #ag-board {
          width:min(100%, calc(100dvh - 400px), 500px) !important;
        }
        body.ag-room-active #ag-game-screen .ag-voice-panel h3 {
          display:none !important;
        }
      }

      /* Reference layout: move history, large chat and controls on the left;
         the chessboard occupies the larger right-hand column. */
      @media (min-width: 901px) {
        body.ag-room-active { overflow:hidden !important; }
        body.ag-room-active .app-shell {
          position:fixed !important; inset:0 !important; width:100% !important;
          max-width:none !important; margin:0 !important; padding:0 !important;
          overflow:hidden !important;
        }
        body.ag-room-active #ag-game-screen.ag-game-screen {
          position:fixed !important; inset:0 !important; z-index:100 !important;
          box-sizing:border-box !important; width:100vw !important; height:100dvh !important;
          margin:0 !important; padding:18px 28px !important; overflow:hidden !important;
        }
        #ag-game-screen .ag-game-layout {
          display:grid !important; direction:ltr !important;
          grid-template-columns:minmax(310px,.78fr) minmax(480px,1.08fr) !important;
          gap:14px !important; align-items:stretch !important;
          width:100% !important; height:100% !important; min-height:0 !important;
        }
        #ag-game-screen .ag-side-panel {
          direction:rtl !important; display:grid !important;
          grid-template-rows:36px minmax(105px,.78fr) minmax(190px,2fr) minmax(94px,.72fr) !important;
          gap:9px !important; min-width:0 !important; min-height:0 !important;
          height:100% !important; overflow:hidden !important;
        }
        #ag-game-screen .ag-game-header {
          display:flex !important; align-items:center !important; justify-content:flex-start !important;
          flex-wrap:nowrap !important; gap:7px !important; min-width:0 !important;
          height:36px !important; margin:0 !important; padding:0 3px !important;
          background:transparent !important; border:0 !important; box-shadow:none !important;
        }
        #ag-game-screen .ag-game-header button {
          min-height:30px !important; padding:4px 10px !important; font-size:11px !important;
          white-space:nowrap !important;
        }
        #ag-game-screen .ag-room-code-label { color:#a8b5c8; font-size:10px; white-space:nowrap; }
        #ag-game-screen .ag-invite-url { display:none !important; }
        #ag-game-screen .ag-moves-panel,
        #ag-game-screen .ag-chat-panel {
          display:flex !important; flex-direction:column !important;
          min-height:0 !important; overflow:hidden !important;
          padding:10px 12px !important; gap:6px !important;
        }
        #ag-game-screen .ag-panel h3 {
          flex:0 0 auto !important; margin:0 !important; padding-bottom:6px !important;
          font-size:14px !important;
        }
        #ag-game-screen .ag-move-list {
          flex:1 1 auto !important; min-height:0 !important; overflow-y:auto !important;
          line-height:1.8 !important; padding:2px 4px !important;
        }
        #ag-game-screen .ag-chat-list {
          flex:1 1 auto !important; height:auto !important; min-height:0 !important;
          overflow-y:auto !important; padding:9px !important;
        }
        #ag-game-screen .ag-chat-form { flex:0 0 auto !important; margin:0 !important; }
        #ag-game-screen .ag-chat-form input { min-height:36px !important; padding:7px 9px !important; }
        #ag-game-screen .ag-chat-form button { min-height:36px !important; padding:5px 12px !important; }
        #ag-game-screen .ag-controls-panel {
          display:grid !important; grid-template-columns:1.15fr 1fr 1fr !important;
          align-items:stretch !important; gap:7px !important; min-height:0 !important;
          padding:7px !important; border-radius:13px !important;
          background:linear-gradient(145deg,#10243d,#09182b) !important;
          border:1px solid rgba(215,173,72,.25) !important;
        }
        #ag-game-screen .ag-voice-panel {
          display:flex !important; flex-direction:column !important; justify-content:center !important;
          gap:3px !important; margin:0 !important; padding:0 !important;
          border:0 !important; background:transparent !important; min-width:0 !important;
        }
        #ag-game-screen .ag-voice-panel button,
        #ag-game-screen #ag-takeback,
        #ag-game-screen #ag-resign {
          min-width:0 !important; min-height:44px !important; padding:5px 7px !important;
          font-size:11px !important; line-height:1.35 !important; white-space:normal !important;
        }
        #ag-game-screen .ag-voice-panel p {
          margin:0 !important; font-size:9px !important; line-height:1.2 !important;
          color:#a8b5c8 !important; text-align:center !important;
        }
        #ag-game-screen .ag-board-panel {
          direction:rtl !important; display:grid !important;
          grid-template-rows:28px minmax(0,1fr) 44px 24px 38px !important;
          gap:5px !important; align-items:center !important; justify-items:center !important;
          min-width:0 !important; min-height:0 !important; height:100% !important;
          box-sizing:border-box !important; padding:12px 16px !important; overflow:hidden !important;
        }
        #ag-game-screen .ag-board-panel > .ag-player-info {
          width:100% !important; min-height:0 !important; padding:2px 4px !important;
          font-size:12px !important; line-height:1.2 !important;
        }
        #ag-game-screen #ag-board {
          width:min(100%, calc(100dvh - 205px), 700px) !important;
          height:auto !important; max-height:100% !important; aspect-ratio:1 / 1 !important;
          margin:0 auto !important; align-self:center !important;
        }
        #ag-game-screen .ag-clocks {
          width:min(100%,700px) !important; max-width:none !important; height:44px !important;
          margin:0 !important; gap:10px !important;
        }
        #ag-game-screen .ag-clock { min-height:40px !important; padding:4px 10px !important; }
        #ag-game-screen .ag-clock strong { font-size:18px !important; }
        #ag-game-screen .ag-status {
          width:100% !important; min-height:0 !important; margin:0 !important;
          padding:7px 10px !important; font-size:12px !important;
        }
      }
      @media (min-width: 901px) and (max-height: 720px) {
        body.ag-room-active #ag-game-screen.ag-game-screen { padding:10px 20px !important; }
        #ag-game-screen .ag-side-panel {
          grid-template-rows:30px minmax(78px,.7fr) minmax(145px,2fr) minmax(82px,.72fr) !important;
          gap:6px !important;
        }
        #ag-game-screen .ag-board-panel {
          grid-template-rows:22px minmax(0,1fr) 38px 20px 32px !important;
          padding:7px 10px !important; gap:3px !important;
        }
        #ag-game-screen #ag-board { width:min(100%, calc(100dvh - 160px), 620px) !important; }
        #ag-game-screen .ag-controls-panel { gap:4px !important; padding:5px !important; }
        #ag-game-screen .ag-voice-panel button,
        #ag-game-screen #ag-takeback,
        #ag-game-screen #ag-resign { min-height:38px !important; font-size:10px !important; }
      }
      @media (max-width: 900px) {
        body.ag-room-active { overflow:auto !important; }
        #ag-game-screen.ag-game-screen { position:relative !important; inset:auto !important; min-height:100dvh !important; padding:12px !important; overflow:visible !important; }
        #ag-game-screen .ag-game-layout { display:flex !important; flex-direction:column-reverse !important; height:auto !important; gap:12px !important; }
        #ag-game-screen .ag-side-panel { display:flex !important; flex-direction:column !important; gap:10px !important; }
        #ag-game-screen .ag-game-header { display:flex !important; gap:7px !important; flex-wrap:wrap !important; margin:0 !important; }
        #ag-game-screen .ag-board-panel { padding:10px !important; }
        #ag-game-screen #ag-board { width:min(100%, calc(100vw - 44px)) !important; margin:6px auto !important; }
        #ag-game-screen .ag-controls-panel { display:grid !important; grid-template-columns:1fr 1fr !important; gap:8px !important; }
        #ag-game-screen .ag-voice-panel { grid-column:1 / -1 !important; margin:0 !important; }
        #ag-game-screen .ag-chat-list { height:240px !important; }
      }



      /* Keep the active game independent from the site's normal page grid. */
      body.ag-room-active { margin:0 !important; overflow:hidden !important; }
      body.ag-room-active > #ag-game-screen.ag-game-screen {
        position:fixed !important; inset:0 !important; z-index:9999 !important;
        display:block !important; width:100vw !important; max-width:none !important;
        height:100vh !important; height:100dvh !important; min-height:0 !important;
        margin:0 !important; padding:16px 24px !important;
        box-sizing:border-box !important; overflow:hidden !important;
        background:linear-gradient(135deg,#111827 0%,#07111f 55%,#0b1728 100%) !important;
      }
      body.ag-room-active > #ag-game-screen .ag-game-layout {
        display:grid !important; width:100% !important; height:100% !important;
        max-width:none !important; min-height:0 !important;
        grid-template-columns:minmax(320px,.82fr) minmax(0,1.18fr) !important;
        gap:14px !important; align-items:stretch !important;
      }
      body.ag-room-active > #ag-game-screen .ag-side-panel,
      body.ag-room-active > #ag-game-screen .ag-board-panel {
        min-width:0 !important; min-height:0 !important; height:100% !important;
        max-width:none !important; overflow:hidden !important;
      }
      body.ag-room-active > #ag-game-screen .ag-side-panel {
        display:grid !important;
        grid-template-rows:38px minmax(90px,.75fr) minmax(180px,2fr) minmax(86px,.7fr) !important;
        gap:9px !important;
      }
      body.ag-room-active > #ag-game-screen .ag-board-panel {
        display:grid !important;
        grid-template-rows:26px minmax(0,1fr) 42px 22px 34px !important;
        gap:5px !important; justify-items:center !important; align-items:center !important;
      }
      body.ag-room-active > #ag-game-screen #ag-board {
        width:min(100%,calc(100dvh - 190px),700px) !important;
        height:auto !important; max-width:100% !important; max-height:100% !important;
        aspect-ratio:1 / 1 !important; margin:0 auto !important;
      }
      body.ag-room-active > #ag-game-screen .ag-chat-list,
      body.ag-room-active > #ag-game-screen .ag-move-list {
        min-height:0 !important; overflow-y:auto !important;
      }
      @media (max-width:900px) {
        body.ag-room-active { overflow:auto !important; }
        body.ag-room-active > #ag-game-screen.ag-game-screen {
          position:relative !important; inset:auto !important; height:auto !important;
          min-height:100dvh !important; overflow:visible !important; padding:12px !important;
        }
        body.ag-room-active > #ag-game-screen .ag-game-layout {
          display:flex !important; flex-direction:column-reverse !important;
          height:auto !important; gap:12px !important;
        }
        body.ag-room-active > #ag-game-screen .ag-side-panel {
          display:flex !important; flex-direction:column !important; height:auto !important;
        }
        body.ag-room-active > #ag-game-screen .ag-board-panel { height:auto !important; }
        body.ag-room-active > #ag-game-screen #ag-board {
          width:min(100%,calc(100vw - 48px)) !important;
        }
      }


      /* Account-saved chessboard and piece appearance. */
      body[data-ac-board="green"] #ag-game-screen .ag-light { background:#eeeed2 !important; }
      body[data-ac-board="green"] #ag-game-screen .ag-dark { background:#769656 !important; }
      body[data-ac-board="blue"] #ag-game-screen .ag-light { background:#dce7f2 !important; }
      body[data-ac-board="blue"] #ag-game-screen .ag-dark { background:#557b9d !important; }
      body[data-ac-board="wood"] #ag-game-screen .ag-light { background:#e9d2ad !important; }
      body[data-ac-board="wood"] #ag-game-screen .ag-dark { background:#9a6948 !important; }
      body[data-ac-board="slate"] #ag-game-screen .ag-light { background:#d7dce4 !important; }
      body[data-ac-board="slate"] #ag-game-screen .ag-dark { background:#687487 !important; }
      body[data-ac-pieces="bright"] #ag-game-screen .ag-piece-image {
        filter:brightness(1.12) contrast(1.08) drop-shadow(0 1px 1px rgba(0,0,0,.35));
      }
      body[data-ac-pieces="soft"] #ag-game-screen .ag-piece-image {
        filter:saturate(.72) drop-shadow(0 1px 1px rgba(0,0,0,.22));
      }
      body[data-ac-pieces="classic"] #ag-game-screen .ag-piece-image { filter:none; }
      /* Final room-layout correction: app-shell is normally a two-column
         site grid. The game screen must escape that grid or it is squeezed
         into the old content column while the hidden sidebar keeps its track. */
      body.ag-room-active .app-shell {
        display:block !important;
        grid-template-columns:none !important;
        grid-template-rows:none !important;
      }
      body.ag-room-active #ag-game-screen .ag-game-layout[hidden] {
        display:none !important;
      }
      @media (min-width:901px) {
        body.ag-room-active .app-shell {
          width:100vw !important;
          max-width:none !important;
          height:100dvh !important;
          display:block !important;
        }
        body.ag-room-active #ag-game-screen.ag-game-screen {
          width:100vw !important;
          max-width:none !important;
          height:100dvh !important;
          margin:0 !important;
          box-sizing:border-box !important;
        }
        body.ag-room-active #ag-game-screen .ag-game-layout {
          width:100% !important;
          max-width:none !important;
          grid-template-columns:minmax(300px,.9fr) minmax(0,1.1fr) !important;
          box-sizing:border-box !important;
        }
        body.ag-room-active #ag-game-screen .ag-side-panel,
        body.ag-room-active #ag-game-screen .ag-board-panel {
          min-width:0 !important;
          max-width:100% !important;
        }
        body.ag-room-active #ag-game-screen #ag-board {
          width:min(100%, calc(100dvh - 205px), 700px) !important;
          max-width:100% !important;
        }
      }
      @media (max-width:900px) {
        body.ag-room-active .app-shell {
          display:block !important;
          grid-template-columns:none !important;
          width:100% !important;
          max-width:none !important;
        }
      }

      /* Match the site's native dark-purple identity.
         Keep chessboard squares/pieces and all control geometry untouched. */
      body.ag-room-active,
      body.ag-room-waiting {
        background:
          radial-gradient(ellipse at 15% 5%, rgba(111,67,190,.16), transparent 36%),
          radial-gradient(ellipse at 90% 35%, rgba(77,51,140,.13), transparent 38%),
          #100d1c !important;
      }
      .ag-game-screen {
        --ag-navy: #100d1c;
        --ag-navy-2: #171327;
        --ag-panel: #1d1831;
        --ag-gold: #9465ff;
        --ag-gold-soft: #b18aff;
        --ag-muted: #a49bb9;
        color: #f6f2ff;
      }
      .ag-game-screen .ag-game-header,
      .ag-game-screen .ag-board-panel,
      .ag-game-screen .ag-panel {
        background: linear-gradient(145deg, rgba(40,33,62,.98), rgba(29,24,49,.99)) !important;
        border-color: rgba(148,101,255,.24) !important;
        box-shadow: 0 18px 48px rgba(0,0,0,.32), inset 0 1px rgba(255,255,255,.035) !important;
      }
      .ag-game-screen .ag-game-header h1,
      .ag-game-screen .ag-game-header strong,
      .ag-game-screen .ag-panel h3,
      .ag-game-screen .ag-clock strong,
      .ag-game-screen .ag-chat-name {
        color: #b18aff !important;
      }
      .ag-game-screen .ag-panel h3 {
        border-bottom-color: rgba(148,101,255,.2) !important;
      }
      .ag-game-screen .button-primary {
        background: linear-gradient(135deg,#9465ff,#7044d6) !important;
        color: #fff !important;
        border-color: #b18aff !important;
      }
      .ag-game-screen .button-outline {
        border-color: rgba(148,101,255,.48) !important;
        color: #c5aaff !important;
        background: rgba(148,101,255,.08) !important;
      }
      .ag-game-screen .ag-status,
      .ag-game-screen .ag-clock,
      .ag-game-screen .ag-chat-form input,
      .ag-game-screen .ag-voice-panel {
        background: #171327 !important;
        border-color: rgba(148,101,255,.22) !important;
        color: #f6f2ff !important;
      }
      .ag-game-screen .ag-chat-list { background: rgba(16,13,28,.72) !important; }
      .ag-game-screen .ag-chat-message { background: #28213e !important; color: #f6f2ff !important; }
      .ag-game-screen .ag-status { color: #c5aaff !important; }
      .ag-game-screen .ag-move-number { color: #a49bb9 !important; }
      .ag-game-screen .ag-move-quality {
        color: #c5aaff !important;
        background: rgba(148,101,255,.12) !important;
        border-color: rgba(148,101,255,.3) !important;
      }
      .ag-waiting-card {
        background: linear-gradient(145deg,#28213e,#171327) !important;
        border-color: rgba(148,101,255,.35) !important;
        box-shadow: 0 18px 48px rgba(0,0,0,.34), 0 0 34px rgba(148,101,255,.08) !important;
      }
      .ag-waiting-icon,
      .ag-waiting-card h2,
      .ag-waiting-code {
        color: #b18aff !important;
      }
      .ag-waiting-card p { color: #a49bb9 !important; }
      #ag-result-overlay .ag-result-card {
        background: linear-gradient(145deg,#28213e,#171327) !important;
        border-color: rgba(148,101,255,.4) !important;
      }
      #ag-result-overlay .ag-result-symbol {
        color: #c5aaff !important;
        background: rgba(148,101,255,.13) !important;
        border-color: rgba(148,101,255,.35) !important;
      }
      #ag-result-overlay h2 { color: #b18aff !important; }
      #ag-result-overlay button {
        background: linear-gradient(135deg,#9465ff,#7044d6) !important;
        color: #fff !important;
        border-color: #b18aff !important;
      }
      #ag-result-overlay button.ag-result-secondary {
        background: rgba(255,255,255,.06) !important;
        color: #c5aaff !important;
      }
      .ag-promotion-backdrop {
        position:fixed; inset:0; z-index:12000; display:grid; place-items:center;
        padding:16px; background:rgba(5,11,20,.68); backdrop-filter:blur(3px);
      }
      .ag-promotion-dialog {
        width:min(440px,100%); padding:22px; border-radius:18px;
        border:1px solid rgba(215,173,72,.4);
        background:linear-gradient(145deg,#10243d,#071629);
        box-shadow:0 24px 70px rgba(0,0,0,.5); color:#f5f7fb; text-align:center;
      }
      .ag-promotion-dialog h2 { margin:0 0 6px; color:#f4d78e; font-size:19px; }
      .ag-promotion-dialog p { margin:0 0 16px; color:#a8b5c8; font-size:13px; }
      .ag-promotion-choices { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:9px; }
      .ag-promotion-choice {
        display:flex; min-width:0; min-height:112px; flex-direction:column;
        align-items:center; justify-content:center; gap:7px; padding:10px 5px;
        border:1px solid rgba(215,173,72,.24); border-radius:13px;
        background:rgba(215,173,72,.07); color:#f5f7fb; font:inherit; font-weight:800;
      }
      .ag-promotion-choice:hover, .ag-promotion-choice:focus-visible {
        outline:2px solid #f4d78e; outline-offset:2px;
        background:rgba(215,173,72,.17);
      }
      .ag-promotion-choice img { width:clamp(38px,12vw,64px); height:clamp(38px,12vw,64px); object-fit:contain; }
      @media (max-width:380px) {
        .ag-promotion-dialog { padding:16px 10px; }
        .ag-promotion-choices { gap:5px; }
        .ag-promotion-choice { min-height:96px; padding:7px 2px; font-size:12px; }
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
    $("ag-takeback")?.addEventListener("click", requestTakeback);
    $("ag-mic")?.addEventListener("click", toggleMicrophone);
    $("ag-leave-voice")?.addEventListener("click", leaveVoice);

    $("ag-chat-form")?.addEventListener("submit", sendChat);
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
  // Check alerts for online games
  // =========================================

  function playGameAlertSound(isMate) {
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;
      const context = new AudioContextClass();
      const now = context.currentTime;
      const notes = isMate ? [660, 440, 330] : [740, 520];
      notes.forEach((frequency, index) => {
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        oscillator.type = "sine";
        oscillator.frequency.setValueAtTime(frequency, now + index * 0.13);
        gain.gain.setValueAtTime(0.0001, now + index * 0.13);
        gain.gain.exponentialRampToValueAtTime(0.12, now + index * 0.13 + 0.025);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + index * 0.13 + 0.19);
        oscillator.connect(gain);
        gain.connect(context.destination);
        oscillator.start(now + index * 0.13);
        oscillator.stop(now + index * 0.13 + 0.2);
      });
      window.setTimeout(() => context.close().catch(() => {}), 900);
    } catch (error) {
      // Audio may be blocked until the player interacts with the page.
    }
  }

  function getCheckedKingSquare(board, turn) {
    const king = turn === "white" ? "K" : "k";
    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 8; col++) {
        if (board[row]?.[col] === king) return squareName(row, col);
      }
    }
    return null;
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

    const flipped = playerColor === "black";
    const history = currentGame.history || [];
    const lastMove = history.length ? history[history.length - 1] : null;
    const checkedKingSquare = currentGame.isCheck
      ? getCheckedKingSquare(board, normalizeTurn(currentGame.turn))
      : null;

    // Keep the 64 square nodes alive between renders. Rebuilding the whole
    // board on every selection/move caused image flicker and layout jumps.
    if (!boardElement._squareNodes) {
      boardElement._squareNodes = new Map();
      const fragment = document.createDocumentFragment();
      for (let displayRow = 0; displayRow < 8; displayRow++) {
        for (let displayCol = 0; displayCol < 8; displayCol++) {
          const row = flipped ? 7 - displayRow : displayRow;
          const col = flipped ? 7 - displayCol : displayCol;
          const square = squareName(row, col);
          const button = document.createElement("button");
          button.type = "button";
          button.dataset.square = square;
          button.setAttribute("aria-label", square);
          button.addEventListener("click", () => selectSquare(square));

          const rankLabel = document.createElement("span");
          rankLabel.className = "ag-coordinate ag-rank";
          rankLabel.textContent = square[1];
          rankLabel.setAttribute("aria-hidden", "true");
          if (displayCol === 0) button.appendChild(rankLabel);

          const fileLabel = document.createElement("span");
          fileLabel.className = "ag-coordinate ag-file";
          fileLabel.textContent = square[0];
          fileLabel.setAttribute("aria-hidden", "true");
          if (displayRow === 7) button.appendChild(fileLabel);

          boardElement._squareNodes.set(square, button);
          fragment.appendChild(button);
        }
      }
      boardElement.appendChild(fragment);
      boardElement._orientation = flipped ? "black" : "white";
    } else if (boardElement._orientation !== (flipped ? "black" : "white")) {
      // Orientation changes only when the player color changes.
      boardElement._squareNodes.clear();
      boardElement.replaceChildren();
      boardElement._orientation = null;
      return renderBoard();
    }

    for (let displayRow = 0; displayRow < 8; displayRow++) {
      for (let displayCol = 0; displayCol < 8; displayCol++) {
        const row = flipped ? 7 - displayRow : displayRow;
        const col = flipped ? 7 - displayCol : displayCol;
        const square = squareName(row, col);
        const piece = board[row]?.[col];
        const button = boardElement._squareNodes.get(square);
        if (!button) continue;

        button.className = "ag-square " + ((row + col) % 2 === 0 ? "ag-light" : "ag-dark");
        if (selectedSquare === square) button.classList.add("ag-selected");
        if (legalMoves.some((move) => move.to === square)) {
          button.classList.add(piece ? "ag-capture" : "ag-legal");
        }
        if (lastMove && (lastMove.from === square || lastMove.to === square)) {
          button.classList.add("ag-last");
        }
        if (checkedKingSquare === square) {
          button.classList.add("ag-king-check");
          if (currentGame.isCheckmate) button.classList.add("ag-king-mate");
        }

        let pieceKey = "";
        if (piece) {
          const color = piece === piece.toUpperCase() ? "w" : "b";
          pieceKey = color + piece.toLowerCase();
          button.classList.add(color === "w" ? "ag-piece-white" : "ag-piece-black");
          button.setAttribute("aria-label", square + (color === "w" ? " مهره سفید" : " مهره سیاه"));
        } else {
          button.setAttribute("aria-label", square);
        }

        if (button.dataset.pieceKey !== pieceKey) {
          const oldImage = button.querySelector(".ag-piece-image");
          if (oldImage) oldImage.remove();
          if (pieceKey) {
            const image = document.createElement("img");
            image.className = "ag-piece-image";
            image.src = PIECE_ASSET_BASE + (PIECES[pieceKey] || "") + ".svg";
            image.alt = "";
            image.draggable = false;
            image.loading = "eager";
            image.decoding = "sync";
            button.insertBefore(image, button.firstChild);
          }
          button.dataset.pieceKey = pieceKey;
        }
      }
    }
  }

  // =========================================
  // Select square
  // =========================================

  async function selectSquare(square) {
    if (isSpectator || !currentGame || isGameFinished()) return;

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
  // Pawn promotion chooser (visual, Lichess-inspired)
  // =========================================

  function choosePromotionPiece(color) {
    return new Promise(resolve => {
      const previous = $("ag-promotion-dialog");
      previous?.remove();

      const backdrop = document.createElement("div");
      backdrop.id = "ag-promotion-dialog";
      backdrop.className = "ag-promotion-backdrop";

      const dialog = document.createElement("section");
      dialog.className = "ag-promotion-dialog";
      dialog.setAttribute("role", "dialog");
      dialog.setAttribute("aria-modal", "true");
      dialog.setAttribute("aria-labelledby", "ag-promotion-title");

      const heading = document.createElement("h2");
      heading.id = "ag-promotion-title";
      heading.textContent = "سربازت را به کدام مهره ارتقا می‌دهی؟";

      const hint = document.createElement("p");
      hint.textContent = "یکی از چهار مهره را انتخاب کن.";

      const choicesBox = document.createElement("div");
      choicesBox.className = "ag-promotion-choices";
      const choices = [
        { type: "q", label: "وزیر" },
        { type: "r", label: "رخ" },
        { type: "b", label: "فیل" },
        { type: "n", label: "اسب" }
      ];
      let finished = false;
      const finish = choice => {
        if (finished) return;
        finished = true;
        document.removeEventListener("keydown", onKeyDown);
        backdrop.remove();
        resolve(choice);
      };
      const onKeyDown = event => {
        if (event.key === "Escape") finish(null);
        if (/^[1-4]$/.test(event.key)) finish(choices[Number(event.key) - 1].type);
      };

      choices.forEach(choice => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "ag-promotion-choice";
        button.setAttribute("aria-label", "ارتقا به " + choice.label);

        const image = document.createElement("img");
        image.src = PIECE_ASSET_BASE + (PIECES[(color || "w") + choice.type] || "") + ".svg";
        image.alt = "";
        image.draggable = false;

        const label = document.createElement("span");
        label.textContent = choice.label;
        button.append(image, label);
        button.addEventListener("click", () => finish(choice.type));
        choicesBox.append(button);
      });

      backdrop.addEventListener("click", event => {
        if (event.target === backdrop) finish(null);
      });
      dialog.append(heading, hint, choicesBox);
      backdrop.append(dialog);
      document.body.append(backdrop);
      document.addEventListener("keydown", onKeyDown);
      choicesBox.querySelector("button")?.focus();
    });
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
      const promotionColor = move.color === "b" ? "b"
        : move.color === "w" ? "w"
          : playerColor === "black" ? "b" : "w";
      promotion = await choosePromotionPiece(promotionColor);

      if (!promotion) {
        selectedSquare = null;
        legalMoves = [];
        renderBoard();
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

    element.innerHTML = "";
    for (let i = 0; i < history.length; i += 2) {
      const row = document.createElement("div");
      row.className = "ag-move-row";

      const number = document.createElement("span");
      number.className = "ag-move-number";
      number.textContent = (Math.floor(i / 2) + 1) + ".";

      const white = document.createElement("span");
      white.className = "ag-move-san";
      white.textContent = history[i]?.san || "…";
      row.append(number, white);
      if (history[i]?.annotation) {
        const quality = document.createElement("span");
        quality.className = "ag-move-quality";
        quality.textContent = history[i].annotation;
        quality.title = "تحلیل موتور Stockfish";
        row.appendChild(quality);
      }

      if (history[i]?.san?.includes("+") || history[i]?.san?.includes("#")) {
        const mark = document.createElement("span");
        mark.className = "ag-move-alert";
        mark.textContent = history[i].san.includes("#") ? "مات" : "کیش";
        row.appendChild(mark);
      }

      if (history[i + 1]) {
        const black = document.createElement("span");
        black.className = "ag-move-san";
        black.textContent = history[i + 1].san || "";
        row.appendChild(black);
        if (history[i + 1].annotation) {
          const quality = document.createElement("span");
          quality.className = "ag-move-quality";
          quality.textContent = history[i + 1].annotation;
          quality.title = "تحلیل موتور Stockfish";
          row.appendChild(quality);
        }

        if (history[i + 1].san?.includes("+") || history[i + 1].san?.includes("#")) {
          const mark = document.createElement("span");
          mark.className = "ag-move-alert";
          mark.textContent = history[i + 1].san.includes("#") ? "مات" : "کیش";
          row.appendChild(mark);
        }
      }

      element.appendChild(row);
    }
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
  function cleanupMoveAnimation(square) {
    const active = activeMoveAnimations.get(square);
    if (!active) return;
    activeMoveAnimations.delete(square);
    try { active.animation.cancel(); } catch {}
    active.clone.remove();
    if (active.destination?.isConnected) active.destination.style.opacity = "";
  }

  function animateRenderedMove(movingPiece) {
    const board = $("ag-board");
    const destination = board?.querySelector('[data-square="' + movingPiece.to + '"] .ag-piece-image');
    if (!destination || !movingPiece.image) return;

    // If the same piece moves again before its previous animation ends,
    // continue from the clone's actual on-screen position rather than the
    // hidden image underneath it.
    cleanupMoveAnimation(movingPiece.to);
    const endRect = destination.getBoundingClientRect();
    const clone = movingPiece.image;
    clone.style.opacity = "1";
    Object.assign(clone.style, {
      position: "fixed",
      left: movingPiece.rect.left + "px",
      top: movingPiece.rect.top + "px",
      width: movingPiece.rect.width + "px",
      height: movingPiece.rect.height + "px",
      margin: "0",
      zIndex: "9999",
      pointerEvents: "none",
      transformOrigin: "top left",
      willChange: "transform"
    });
    document.body.appendChild(clone);
    destination.style.opacity = "0";

    const dx = endRect.left - movingPiece.rect.left;
    const dy = endRect.top - movingPiece.rect.top;
    const animation = clone.animate(
      [
        { transform: "translate(0, 0) scale(1)" },
        { transform: "translate(" + dx + "px, " + dy + "px) scale(" +
          (endRect.width / movingPiece.rect.width) + ")" }
      ],
      { duration: 300, easing: "cubic-bezier(.2,.72,.22,1)", fill: "both" }
    );
    const record = { clone, destination, animation };
    activeMoveAnimations.set(movingPiece.to, record);
    const cleanup = () => {
      if (activeMoveAnimations.get(movingPiece.to) === record) {
        activeMoveAnimations.delete(movingPiece.to);
      }
      clone.remove();
      if (destination.isConnected) destination.style.opacity = "";
    };
    animation.onfinish = cleanup;
    animation.oncancel = cleanup;
  }

  // =========================================
  // Update game state
  // =========================================

  function updateGame(state, move = null) {
    if (!state) return;

    const previousGame = currentGame;
    let movingPiece = null;
    if (move?.from && move?.to && $("ag-board")) {
      const activeSource = activeMoveAnimations.get(move.from);
      const sourceImage = activeSource?.clone ||
        $("ag-board").querySelector('[data-square="' + move.from + '"] .ag-piece-image');
      if (sourceImage && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        movingPiece = { image: sourceImage.cloneNode(true), rect: sourceImage.getBoundingClientRect(), to: move.to };
        if (activeSource) cleanupMoveAnimation(move.from);
      }
    }
    const isNewTurn = previousGame && state.turn !== previousGame.turn;
    if (isNewTurn && state.isCheck) {
      playGameAlertSound(Boolean(state.isCheckmate));
    }

    currentGame = state;
    if (state.clock) {
      clockSnapshot = { ...state.clock };
      clockReceivedAt = Date.now();
      startClockDisplay();
    }
    selectedSquare = null;
    legalMoves = [];

    renderBoard();
    if (movingPiece) animateRenderedMove(movingPiece);
    renderMoves();

    const status = $("ag-status");
    if (!status) return;

    const turn = normalizeTurn(state.turn);
    if (state.result?.finished || state.gameOver) {
      status.textContent = state.isCheckmate
        ? "کیش‌ومات! بازی به پایان رسید."
        : "بازی به پایان رسید.";
      showGameResultOverlay(state.result?.result, state.result?.reason || (state.isCheckmate ? "checkmate" : ""));
      disableGameActions();
    } else if (isSpectator) {
      status.textContent = "در حال تماشای زندهٔ مسابقه.";
    } else if (turn === playerColor) {
      status.textContent = "نوبت شماست.";
      enableGameActions();
    } else {
      status.textContent = "نوبت حریف است.";
      enableGameActions();
    }

    if (state.isCheck) {
      status.textContent += state.isCheckmate
        ? " شاه مات شده است!"
        : " شاه در کیش است!";
    }
  }

  function enableGameActions() {
    if ($("ag-draw")) $("ag-draw").disabled = false;
    if ($("ag-resign")) $("ag-resign").disabled = false;
  }

  function disableGameActions() {
    if ($("ag-draw")) $("ag-draw").disabled = true;
    if ($("ag-resign")) $("ag-resign").disabled = true;
    if ($("ag-takeback")) $("ag-takeback").disabled = true;
  }

  // =========================================
  // Takeback request
  // =========================================

  async function requestTakeback() {
    if (isGameFinished() || isSpectator) return;
    const button = $("ag-takeback");
    if (button?.disabled) return;
    if (button) {
      button.disabled = true;
      button.textContent = "درخواست ارسال شد";
    }
    const response = await emitWithAck("game:request-takeback", { roomCode });
    if (!response.success) {
      if (button) {
        button.disabled = false;
        button.textContent = "درخواست برگشت آخرین حرکت";
      }
      showError(response.message || "ارسال درخواست برگشت حرکت انجام نشد.");
      return;
    }
    showInfo("درخواست برگشت حرکت برای حریف فرستاده شد.");
    window.setTimeout(() => {
      if (button?.textContent === "درخواست ارسال شد") {
        button.disabled = false;
        button.textContent = "درخواست برگشت آخرین حرکت";
      }
    }, 30000);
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


  function showGameResultOverlay(result, reason) {
    const normalized = String(result || "draw").toLowerCase();
    const isDraw = ["draw", "1/2-1/2", "stalemate", "threefold_repetition", "insufficient_material"].includes(normalized);
    const winner = ["white_win", "1-0"].includes(normalized) ? "white"
      : ["black_win", "0-1"].includes(normalized) ? "black" : null;
    const won = !isDraw && winner && winner === playerColor;
    const title = isDraw ? "بازی مساوی شد" : won ? "پیروزی!" : "باختی!";
    const subtitle = isDraw ? "هیچ‌کدام برنده نشدید."
      : winner === "white" ? "بازیکن سفید برنده شد." : winner === "black" ? "بازیکن سیاه برنده شد."
      : "بازی به پایان رسید.";
    const reasons = {
      checkmate: "پایان با کیش‌ومات",
      resignation: "پایان با تسلیم یکی از بازیکنان",
      timeout: "پایان به دلیل تمام شدن زمان",
      draw_agreement: "مساوی با توافق دو بازیکن",
      stalemate: "مساوی با پات",
      repetition: "مساوی با تکرار حرکت"
    };
    let overlay = document.getElementById("ag-result-overlay");
    if (overlay?.dataset.result === normalized) return;
    overlay?.remove();

    const styleId = "ag-result-overlay-style";
    if (!document.getElementById(styleId)) {
      const style = document.createElement("style");
      style.id = styleId;
      style.textContent = `
        #ag-result-overlay { position:fixed; inset:0; z-index:10050; display:grid; place-items:center; padding:18px; background:rgba(3,8,17,.76); backdrop-filter:blur(7px); animation:ag-result-in .22s ease-out; direction:rtl; }
        #ag-result-overlay .ag-result-card { width:min(430px,100%); text-align:center; padding:30px 24px; border:1px solid rgba(240,207,121,.48); border-radius:24px; background:linear-gradient(145deg,#172b45,#081629); color:#f5f7fb; box-shadow:0 25px 90px rgba(0,0,0,.55),0 0 50px rgba(215,173,72,.12); }
        #ag-result-overlay .ag-result-symbol { width:76px; height:76px; display:grid; place-items:center; margin:0 auto 14px; border-radius:50%; font-size:38px; background:rgba(215,173,72,.13); border:1px solid rgba(240,207,121,.35); }
        #ag-result-overlay h2 { margin:0 0 9px; font-size:clamp(30px,7vw,42px); font-weight:950; color:#f0cf79; }
        #ag-result-overlay p { margin:7px 0; color:#d5deea; }
        #ag-result-overlay .ag-result-reason { color:#9eafc4; font-size:13px; margin:14px 0 20px; }
        #ag-result-overlay .ag-result-actions { display:flex; gap:9px; justify-content:center; flex-wrap:wrap; }
        #ag-result-overlay button { border:1px solid rgba(240,207,121,.45); border-radius:11px; padding:11px 17px; font-weight:800; cursor:pointer; background:#d7ad48; color:#101827; }
        #ag-result-overlay button.ag-result-secondary { background:rgba(255,255,255,.06); color:#f1d58f; }
        @keyframes ag-result-in { from { opacity:0; transform:scale(.98); } to { opacity:1; transform:scale(1); } }
      `;
      document.head.appendChild(style);
    }
    overlay = document.createElement("div");
    overlay.id = "ag-result-overlay";
    overlay.dataset.result = normalized;
    const card = document.createElement("section");
    card.className = "ag-result-card";
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-modal", "true");
    const symbol = document.createElement("div");
    symbol.className = "ag-result-symbol";
    symbol.textContent = isDraw ? "½" : won ? "♛" : "♟";
    const heading = document.createElement("h2");
    heading.textContent = title;
    const message = document.createElement("p");
    message.textContent = subtitle;
    const detail = document.createElement("p");
    detail.className = "ag-result-reason";
    detail.textContent = reasons[reason] || (reason ? String(reason) : "بازی به پایان رسید");
    const actions = document.createElement("div");
    actions.className = "ag-result-actions";
    const home = document.createElement("button");
    home.type = "button";
    home.textContent = "بازگشت به خانه";
    home.addEventListener("click", () => { window.location.href = "/"; });
    const close = document.createElement("button");
    close.type = "button";
    close.className = "ag-result-secondary";
    close.textContent = "بستن نتیجه";
    close.addEventListener("click", () => overlay.remove());
    if (!isSpectator) {
      const rematch = document.createElement("button");
      rematch.type = "button";
      rematch.className = "ag-result-secondary";
      rematch.textContent = "درخواست بازی مجدد";
      rematch.addEventListener("click", async () => {
        rematch.disabled = true;
        rematch.textContent = "درخواست ارسال شد...";
        const response = await emitWithAck("game:request-rematch", { roomCode });
        if (!response.success) {
          rematch.disabled = false;
          rematch.textContent = "درخواست بازی مجدد";
          showError(response.message || "درخواست بازی مجدد ارسال نشد.");
        } else {
          rematch.textContent = "در انتظار پاسخ حریف";
          showInfo("درخواست بازی مجدد برای حریف ارسال شد.");
        }
      });
      actions.append(rematch);
    }
    if (!isSpectator && currentGame?.pgn) {
      const copyPgn = document.createElement("button");
      copyPgn.type = "button";
      copyPgn.className = "ag-result-secondary";
      copyPgn.textContent = "کپی PGN";
      copyPgn.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(currentGame.pgn);
          copyPgn.textContent = "کپی شد";
          showInfo("PGN بازی کپی شد.");
        } catch {
          const field = document.createElement("textarea");
          field.value = currentGame.pgn;
          field.style.position = "fixed";
          field.style.opacity = "0";
          document.body.appendChild(field);
          field.select();
          const copied = document.execCommand("copy");
          field.remove();
          if (copied) {
            copyPgn.textContent = "کپی شد";
            showInfo("PGN بازی کپی شد.");
          } else showError("کپی PGN انجام نشد.");
        }
      });
      actions.append(copyPgn);
    }
    actions.append(home, close);
    card.append(symbol, heading, message, detail, actions);
    overlay.appendChild(card);
    document.body.appendChild(overlay);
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
    showGameResultOverlay(data?.result, data?.reason);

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
        updateGame(data.game, data.move || null);
        const latestMove = data.move;
        if (data.previousFen && latestMove && window.AtomicMoveAnalysis?.analyzeMove) {
          const uci = latestMove.from + latestMove.to + (latestMove.promotion || "");
          const historyRef = data.game.history;
          const moveIndex = historyRef?.length ? historyRef.length - 1 : -1;
          window.AtomicMoveAnalysis.analyzeMove(
            data.previousFen,
            data.game.fen,
            uci,
            9
          ).then((annotation) => {
            if (!annotation || !currentGame || currentGame.fen !== data.game.fen) return;
            const target = currentGame.history?.[moveIndex];
            if (target) {
              target.annotation = annotation;
              renderMoves();
            }
          });
        }
      }

      if (data?.outcome?.finished) {
        finishGame({
          result: data.outcome.result,
          reason: data.outcome.reason
        });
      }
    });

    socket.on("game:finished", finishGame);

    socket.on("game:rematch-offered", async () => {
      const accept = window.confirm("حریف می‌خواهد یک بازی دیگر با تو انجام دهد. قبول می‌کنی؟");
      const response = await emitWithAck("game:respond-rematch", { roomCode, accept });
      if (!response.success) showError(response.message || "پاسخ به درخواست بازی مجدد ناموفق بود.");
      else if (!accept) showInfo("درخواست بازی مجدد رد شد.");
    });

    socket.on("game:rematch-declined", () => {
      showInfo("حریف فعلاً درخواست بازی مجدد را نپذیرفت.");
      const button = document.querySelector("#ag-result-overlay .ag-result-actions button");
      if (button && button.textContent.includes("درخواست")) {
        button.disabled = false;
        button.textContent = "درخواست بازی مجدد";
      }
    });

    socket.on("game:rematch-ready", (data) => {
      const nextRoom = String(data?.roomCode || "").trim().toUpperCase();
      if (!/^[A-F0-9]{6,8}$/.test(nextRoom)) {
        showError("کد اتاق جدید معتبر نیست.");
        return;
      }
      window.location.assign("/?room=" + encodeURIComponent(nextRoom) + "&joined=1");
    });

    socket.on("game:takeback-offered", async () => {
      const accept = window.confirm("حریف درخواست کرده آخرین حرکت برگردانده شود. قبول می‌کنی؟");
      const response = await emitWithAck("game:respond-takeback", { roomCode, accept });
      if (!response.success) showError(response.message || "پاسخ به درخواست برگشت حرکت ناموفق بود.");
      else if (!accept) showInfo("درخواست برگشت حرکت را رد کردی.");
    });

    socket.on("game:takeback-declined", () => {
      const button = $("ag-takeback");
      if (button) {
        button.disabled = false;
        button.textContent = "درخواست برگشت آخرین حرکت";
      }
      showInfo("حریف درخواست برگشت حرکت را نپذیرفت.");
    });

    socket.on("game:takeback-accepted", () => {
      const button = $("ag-takeback");
      if (button) {
        button.disabled = false;
        button.textContent = "درخواست برگشت آخرین حرکت";
      }
      showInfo("آخرین حرکت با موافقت دو طرف برگشت داده شد.");
    });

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
      isSpectator ? "game:watch" : "game:join",
      { roomCode }
    );

    if (!response.success) {
      const message = response.message || "";

      if (message.includes("هنوز هر دو بازیکن")) {
        showInfo("اتاق ساخته شد؛ منتظر ورود بازیکن دوم هستیم...");
        showWaitingScreen("منتظریم بازیکن دوم وارد شود.");
        return "waiting";
      }

      showError(message || "ورود به بازی انجام نشد.");

      // Only retry automatically for a temporary missing socket response.
      return message.includes("پاسخی از سرور") ? "retry" : false;
    }

    hideWaitingScreen();
    playerColor = response.color;

    updateGame(response.game);

    const myColor = $("ag-my-color");
    const opponentColor = $("ag-opponent-color");

    if (myColor) {
      myColor.textContent = isSpectator ? "تماشاگر" : (playerColor === "white" ? "مهره سفید" : "مهره سیاه");
    }

    if (opponentColor) {
      opponentColor.textContent = isSpectator ? "تماشای زنده" : (playerColor === "white" ? "مهره سیاه" : "مهره سفید");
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
    }, 500);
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
