(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const PIECES = {
    w: { k: "♔", q: "♕", r: "♖", b: "♗", n: "♘", p: "♙" },
    b: { k: "♚", q: "♛", r: "♜", b: "♝", n: "♞", p: "♟" }
  };

  let game = null;
  let selected = null;
  let difficulty = "medium";
  let busy = false;

  function notify(message, type = "info") {
    if (typeof window.showToast === "function") {
      window.showToast(message, type);
    }
  }

  function createScreen() {
    let screen = $("atomic-ai-screen");
    if (screen) return screen;

    screen = document.createElement("section");
    screen.id = "atomic-ai-screen";
    screen.className = "atomic-ai-screen";
    screen.innerHTML = `
      <div class="atomic-ai-card">
        <header class="atomic-ai-header">
          <div><h2>بازی با هوش مصنوعی</h2><p>شما سفید هستید؛ هوش مصنوعی با مهره‌های سیاه بازی می‌کند.</p></div>
          <button type="button" id="atomic-ai-close" aria-label="بستن">×</button>
        </header>
        <div class="atomic-ai-status" id="atomic-ai-status" role="status">آماده شروع بازی</div>
        <div class="atomic-ai-board" id="atomic-ai-board" aria-label="صفحه شطرنج"></div>
        <div class="atomic-ai-controls">
          <label for="atomic-ai-level">سطح دشواری</label>
          <select id="atomic-ai-level">
            <option value="easy">آسان</option>
            <option value="medium" selected>متوسط</option>
            <option value="hard">سخت</option>
          </select>
          <button type="button" id="atomic-ai-new" class="button button-primary">بازی جدید</button>
        </div>
        <p class="atomic-ai-help">برای حرکت، ابتدا مهره و سپس خانه مقصد را انتخاب کنید.</p>
      </div>`;

    const style = document.createElement("style");
    style.id = "atomic-ai-style";
    style.textContent = `
      .atomic-ai-screen{position:fixed;inset:0;z-index:1000;background:rgba(8,7,16,.94);display:flex;align-items:center;justify-content:center;padding:16px;overflow:auto}
      .atomic-ai-card{width:min(620px,100%);background:var(--panel,#211d30);border:1px solid var(--border,#39334b);border-radius:20px;padding:20px;color:var(--text,#fff)}
      .atomic-ai-header{display:flex;justify-content:space-between;align-items:flex-start;gap:12px}
      .atomic-ai-header h2{margin:0 0 6px}.atomic-ai-header p,.atomic-ai-help{color:var(--muted,#aaa);font-size:13px}
      #atomic-ai-close{font-size:28px;background:transparent;color:inherit;border:0;cursor:pointer}
      .atomic-ai-status{text-align:center;min-height:28px;margin:12px 0}
      .atomic-ai-board{display:grid;grid-template-columns:repeat(8,minmax(0,1fr));width:min(100%,520px);aspect-ratio:1;margin:0 auto;border:4px solid #625477;border-radius:8px;overflow:hidden}
      .atomic-ai-square{border:0;border-radius:0;display:flex;align-items:center;justify-content:center;padding:0;font-size:clamp(22px,6vw,48px);cursor:pointer;color:#171421}
      .atomic-ai-square.light{background:#eee3cf}.atomic-ai-square.dark{background:#8c739d}
      .atomic-ai-square.ai-piece-white{color:#fff;-webkit-text-stroke:1px #273449;text-shadow:0 2px 0 #64748b,0 4px 5px rgba(15,23,42,.65)}
      .atomic-ai-square.ai-piece-black{color:#111827;-webkit-text-stroke:1px #f8fafc;text-shadow:0 2px 0 rgba(255,255,255,.55),0 4px 5px rgba(15,23,42,.5)}
      .atomic-ai-square.selected{outline:4px solid #f5c451;outline-offset:-4px}
      .atomic-ai-square.legal{box-shadow:inset 0 0 0 5px rgba(34,160,100,.7)}
      .atomic-ai-controls{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-top:16px}
      .atomic-ai-controls label{font-size:13px}.atomic-ai-controls select{flex:1;min-width:120px;padding:10px;border-radius:8px}
      .atomic-ai-help{text-align:center;margin-bottom:0}
      @media(max-width:480px){.atomic-ai-card{padding:12px}.atomic-ai-square{font-size:clamp(20px,8vw,38px)}}
    `;
    document.head.appendChild(style);
    document.body.appendChild(screen);

    $("atomic-ai-close").addEventListener("click", closeScreen);
    $("atomic-ai-new").addEventListener("click", startNewGame);
    $("atomic-ai-level").addEventListener("change", (event) => {
      difficulty = event.target.value;
    });
    return screen;
  }

  function closeScreen() {
    $("atomic-ai-screen")?.remove();
    game = null;
    selected = null;
    busy = false;
  }

  function setStatus(message) {
    const status = $("atomic-ai-status");
    if (status) status.textContent = message;
  }

  function renderBoard(legalTargets = []) {
    const boardElement = $("atomic-ai-board");
    if (!boardElement || !game) return;

    boardElement.replaceChildren();
    const board = game.board();

    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 8; col++) {
        const square = String.fromCharCode(97 + col) + (8 - row);
        const piece = board[row][col];
        const button = document.createElement("button");
        button.type = "button";
        button.className = "atomic-ai-square " + ((row + col) % 2 ? "dark" : "light");
        button.dataset.square = square;
        button.setAttribute("aria-label", square);
        if (piece) {
          button.textContent = PIECES[piece.color][piece.type];
          button.classList.add(
            piece.color === "w" ? "ai-piece-white" : "ai-piece-black"
          );
          button.setAttribute(
            "aria-label",
            square + (piece.color === "w" ? " مهره سفید" : " مهره سیاه")
          );
        }
        if (selected === square) button.classList.add("selected");
        if (legalTargets.includes(square)) button.classList.add("legal");
        button.disabled = busy || game.isGameOver();
        button.addEventListener("click", () => selectSquare(square));
        boardElement.appendChild(button);
      }
    }
  }

  function finishStatus() {
    if (game.isCheckmate()) {
      setStatus(game.turn() === "w" ? "کیش‌ومات؛ هوش مصنوعی برنده شد." : "کیش‌ومات؛ شما برنده شدید!");
    } else if (game.isDraw()) {
      setStatus("بازی مساوی شد.");
    } else if (game.isCheck()) {
      setStatus("کیش!");
    } else {
      setStatus("نوبت شماست.");
    }
  }

  async function askAI() {
    if (!game || game.isGameOver()) return;
    busy = true;
    selected = null;
    renderBoard();
    setStatus("هوش مصنوعی در حال فکر کردن است...");
    try {
      const response = await fetch("/api/ai/player/move", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fen: game.fen(), difficulty })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.success || !data.move) {
        throw new Error(data.message || data.error || "دریافت حرکت هوش مصنوعی ناموفق بود.");
      }
      const move = game.move({
        from: data.move.from,
        to: data.move.to,
        promotion: data.move.promotion || "q"
      });
      if (!move) throw new Error("حرکت دریافتی از موتور معتبر نبود.");
      busy = false;
      renderBoard();
      finishStatus();
    } catch (error) {
      busy = false;
      renderBoard();
      setStatus(error.message || "خطا در اجرای هوش مصنوعی.");
    }
  }

  function selectSquare(square) {
    if (!game || busy || game.isGameOver() || game.turn() !== "w") return;

    if (selected) {
      const moves = game.moves({ square: selected, verbose: true });
      const candidate = moves.find((move) => move.to === square);
      if (candidate) {
        let promotion = "q";
        if (candidate.flags.includes("p")) {
          const choice = window.prompt("ارتقا به کدام مهره؟ q وزیر، r رخ، b فیل، n اسب", "q");
          if (!choice) return;
          promotion = choice.toLowerCase();
          if (!["q", "r", "b", "n"].includes(promotion)) {
            setStatus("انتخاب مهره معتبر نیست.");
            return;
          }
        }
        try {
          game.move({ from: selected, to: square, promotion });
          selected = null;
          renderBoard();
          finishStatus();
          if (!game.isGameOver()) askAI();
        } catch (error) {
          setStatus("این حرکت مجاز نیست.");
        }
        return;
      }
    }

    const piece = game.get(square);
    if (!piece || piece.color !== "w") {
      selected = null;
      renderBoard();
      return;
    }

    selected = square;
    const legalTargets = game.moves({ square, verbose: true }).map((move) => move.to);
    renderBoard(legalTargets);
  }

  function startNewGame() {
    const ChessConstructor = window.Chess;
    if (typeof ChessConstructor !== "function") {
      setStatus("کتابخانه شطرنج بارگذاری نشده است. صفحه را دوباره بارگذاری کنید.");
      return;
    }
    game = new ChessConstructor();
    selected = null;
    busy = false;
    difficulty = $("atomic-ai-level")?.value || "medium";
    renderBoard();
    setStatus("بازی جدید آماده است؛ شما سفید هستید.");
  }

  async function openScreen() {
    // Re-check the session on demand instead of relying on the initial page-load
    // request, which may still be in flight when the user clicks the AI button.
    let user = window.AtomicAuth?.currentUser || null;

    if (!user && window.AtomicAuth?.loadCurrentUser) {
      user = await window.AtomicAuth.loadCurrentUser();
    }

    if (!user) {
      window.AtomicAuth?.openAuthModal("login");
      notify("برای بازی با هوش مصنوعی ابتدا وارد حساب شوید.", "error");
      return;
    }

    createScreen();
    const pageDifficulty = $("ai-difficulty")?.value;
    if (["easy", "medium", "hard"].includes(pageDifficulty)) {
      $("atomic-ai-level").value = pageDifficulty;
    }
    startNewGame();
  }

  function initialize() {
    $("ai-player-button")?.addEventListener("click", openScreen);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initialize);
  } else {
    initialize();
  }
})();
