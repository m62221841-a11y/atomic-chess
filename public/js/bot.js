import { Chess } from "https://cdn.jsdelivr.net/npm/chess.js@1.4.0/dist/esm/chess.js";
import { createBotTurnGuard } from "./bot-turn-guard.mjs";

(() => {
  "use strict";

  const levels = [
    { id: 1, name: "آسان", description: "برای شروع و تمرین", depth: 2, nodes: 5000, time: 450 },
    { id: 2, name: "متوسط", description: "کمی فکر می‌کند و اشتباه هم دارد", depth: 3, nodes: 14000, time: 800 },
    { id: 3, name: "سخت", description: "چند حرکت جلوتر را بررسی می‌کند", depth: 4, nodes: 32000, time: 1250 },
    { id: 4, name: "حرفه‌ای", description: "قوی‌ترین سطح این نسخه", depth: 5, nodes: 65000, time: 1700 }
  ];

  const PIECES = {
    wk:"wK", wq:"wQ", wr:"wR", wb:"wB", wn:"wN", wp:"wP",
    bk:"bK", bq:"bQ", br:"bR", bb:"bB", bn:"bN", bp:"bP"
  };
  const PIECE_ASSET_BASE = "https://lichess1.org/assets/piece/cburnett/";
  const values = { p:100, n:320, b:335, r:500, q:900, k:20000 };
  let game = null;
  let level = levels[0];
  let selected = null;
  let botBusy = false;
  let history = [];
  let lastMove = null;
  let tournamentResultSent = false;
  let botHistorySaved = false;
  const activeBotAnimations = new Set();
  let botTimer = null;
  const botTurnGuard = createBotTurnGuard();

  const $ = (id) => document.getElementById(id);

  function addStyles() {
    if ($("ac-bot-style")) return;
    const style = document.createElement("style");
    style.id = "ac-bot-style";
    style.textContent = `
      body.ac-bot-active { min-height:100vh; overflow:hidden; overscroll-behavior:none; background:#080f1b; }
      body.ac-bot-active .app-shell { width:min(1100px,calc(100% - 24px)); }
      body.ac-bot-active .topbar,body.ac-bot-active .app-sidebar,body.ac-bot-active #home,body.ac-bot-active .footer { display:none!important; }
      .ac-bot-screen { height:100dvh; min-height:0; overflow-y:auto; overscroll-behavior:contain; padding:16px 0; color:#f5f7fb; direction:rtl; }
      .ac-bot-head,.ac-bot-panel { background:linear-gradient(145deg,#10243d,#09182b); border:1px solid rgba(215,173,72,.25); border-radius:18px; padding:16px; }
      .ac-bot-head { display:flex; justify-content:space-between; align-items:center; gap:12px; flex-wrap:wrap; margin-bottom:14px; }
      .ac-bot-head h1 { color:#f0cf79; font-size:22px; }
      .ac-bot-head p,.ac-bot-muted { color:#a8b5c8; font-size:13px; }
      .ac-bot-layout { display:grid; grid-template-columns:minmax(0,1.3fr) minmax(230px,.7fr); gap:14px; align-items:start; }
      .ac-bot-board { width:min(100%, min(68vh,680px)); aspect-ratio:1; margin:0 auto; display:grid; grid-template-columns:repeat(8,1fr); overflow:hidden; border:5px solid #14243a; border-radius:10px; direction:ltr; }
      .ac-bot-square { position:relative; border:0; border-radius:0; padding:0; min-width:0; aspect-ratio:1; display:grid; place-items:center; }
      .ac-bot-light { background:#e5e7eb; }.ac-bot-dark { background:#737985; }
      .ac-bot-square.ac-selected { background:#d7ad48; }
      .ac-bot-square.ac-last { box-shadow:inset 0 0 0 4px rgba(255,215,80,.72); }
      .ac-bot-square.ac-target:after { content:""; width:22%; height:22%; border-radius:50%; background:#166534; opacity:.55; position:absolute; }
      .ac-bot-piece-image { display:block; width:88%; height:88%; object-fit:contain; pointer-events:none; user-select:none; -webkit-user-drag:none; }
      .ac-bot-square { transition:background-color .16s ease, box-shadow .16s ease; }
      .ac-bot-square.ac-king-check { background:#dc2626!important; box-shadow:inset 0 0 0 4px #991b1b; animation:ac-check-pulse .7s ease-in-out infinite alternate; }
      @keyframes ac-check-pulse { from { filter:brightness(1); } to { filter:brightness(1.35); } }
      .ac-bot-status { text-align:center; padding:12px; margin-top:12px; border-radius:10px; background:#0b1c31; color:#f1d58f; min-height:48px; }
      .ac-bot-side { display:flex; flex-direction:column; gap:12px; }
      .ac-bot-levels { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px; margin-top:12px; }
      .ac-bot-level { border:1px solid rgba(215,173,72,.35); background:#0b1c31; color:#f4d78e; border-radius:10px; padding:10px 6px; }
      .ac-bot-level[aria-pressed="true"] { background:#d7ad48; color:#101827; }
      .ac-bot-moves { max-height:230px; overflow:auto; line-height:2; color:#dbe4f0; font-size:13px; }
      .ac-bot-actions { display:flex; gap:8px; flex-wrap:wrap; margin-top:12px; }
      .ac-bot-actions button,.ac-bot-head button { border:1px solid rgba(215,173,72,.4); background:#152b45; color:#f4d78e; border-radius:10px; padding:9px 13px; }
      .ac-bot-primary { background:linear-gradient(135deg,#d9b24f,#a87920)!important; color:#101827!important; }
      .ac-bot-modal { position:fixed; inset:0; z-index:9999; display:grid; place-items:center; padding:18px; background:rgba(0,0,0,.72); }
      .ac-bot-modal[hidden] { display:none; }
      .ac-bot-modal-card { width:min(420px,100%); background:#10243d; border:1px solid rgba(215,173,72,.4); border-radius:18px; padding:22px; color:#f5f7fb; }
      .ac-bot-modal-card h2 { color:#f0cf79; margin-bottom:8px; }
      .ac-bot-result-card { text-align:center; border-color:rgba(240,207,121,.5); box-shadow:0 25px 90px rgba(0,0,0,.5); }
      .ac-bot-result-card h2 { font-size:clamp(30px,7vw,42px); font-weight:950; }
      .ac-bot-result-card .ac-bot-result-symbol { width:76px; height:76px; display:grid; place-items:center; margin:0 auto 14px; border-radius:50%; font-size:38px; color:#f0cf79; background:rgba(215,173,72,.13); border:1px solid rgba(240,207,121,.35); }
      .ac-bot-result-card .ac-bot-actions { justify-content:center; }
      .ac-bot-modal-card p { color:#a8b5c8; font-size:13px; margin-bottom:14px; }
      @media(max-width:760px) {
        .ac-bot-layout { grid-template-columns:1fr; }
        .ac-bot-board { width:min(100%, min(56vh,560px)); }
        .ac-bot-screen { padding:8px 0; }
        .ac-bot-head { padding:12px; }
        .ac-bot-panel { padding:12px; }
        .ac-bot-moves { max-height:110px; }

      }
      /* Match the shared live-room purple theme in bot and tournament-bot games.
         Board-square colors, piece artwork, and control geometry remain unchanged. */
      body.ac-bot-active {
        background:
          radial-gradient(ellipse at 15% 5%, rgba(111,67,190,.16), transparent 36%),
          radial-gradient(ellipse at 90% 35%, rgba(77,51,140,.13), transparent 38%),
          #100d1c !important;
      }
      .ac-bot-head,.ac-bot-panel {
        background:linear-gradient(145deg,rgba(40,33,62,.98),rgba(29,24,49,.99));
        border-color:rgba(148,101,255,.24);
        box-shadow:0 18px 48px rgba(0,0,0,.32),inset 0 1px rgba(255,255,255,.035);
      }
      .ac-bot-screen { color:#f6f2ff; }
      .ac-bot-head h1,.ac-bot-modal-card h2 { color:#b18aff; }
      .ac-bot-head p,.ac-bot-muted,.ac-bot-modal-card p { color:#a49bb9; }
      .ac-bot-status {
        background:#171327;
        border:1px solid rgba(148,101,255,.22);
        color:#c5aaff;
      }
      .ac-bot-actions button,.ac-bot-head button {
        border-color:rgba(148,101,255,.48);
        background:rgba(148,101,255,.08);
        color:#c5aaff;
      }
      .ac-bot-primary {
        background:linear-gradient(135deg,#9465ff,#7044d6)!important;
        color:#fff!important;
        border-color:#b18aff!important;
      }
      .ac-bot-level {
        border-color:rgba(148,101,255,.35);
        background:#171327;
        color:#c5aaff;
      }
      .ac-bot-level[aria-pressed="true"] {
        background:#9465ff;
        color:#fff;
      }
      .ac-bot-modal { background:rgba(8,5,18,.78); }
      .ac-bot-modal-card {
        background:linear-gradient(145deg,#28213e,#171327);
        border-color:rgba(148,101,255,.35);
        box-shadow:0 18px 48px rgba(0,0,0,.34),0 0 34px rgba(148,101,255,.08);
      }
      .ac-bot-result-card { border-color:rgba(148,101,255,.4); }
      .ac-bot-result-card .ac-bot-result-symbol {
        color:#c5aaff;
        background:rgba(148,101,255,.13);
        border-color:rgba(148,101,255,.35);
      }
    `;
    document.head.appendChild(style);
  }

  function showLevelPicker() {
    const modal = document.createElement("div");
    modal.className = "ac-bot-modal";
    modal.innerHTML = `
      <section class="ac-bot-modal-card" role="dialog" aria-modal="true" aria-labelledby="ac-bot-title">
        <h2 id="ac-bot-title">بازی با بات</h2>
        <p>درجه سختی را انتخاب کن. با مهره سفید شروع می‌کنی.</p>
        <div class="ac-bot-levels">
          ${levels.map(item => `<button class="ac-bot-level" type="button" data-level="${item.id}"><strong>${item.name}</strong><br><small>${item.description}</small></button>`).join("")}
        </div>
        <div class="ac-bot-actions"><button type="button" data-close>بازگشت</button></div>
      </section>`;
    document.body.appendChild(modal);
    modal.addEventListener("click", event => {
      const button = event.target.closest("[data-level]");
      if (button) {
        const chosen = Number(button.dataset.level);
        window.location.href = `/?bot=1&level=${chosen}`;
      }
      if (event.target === modal || event.target.closest("[data-close]")) modal.remove();
    });
  }

  function evaluate(position) {
    if (position.isCheckmate()) return position.turn() === "w" ? -100000 : 100000;
    if (position.isDraw()) return 0;
    let score = 0;
    const board = position.board();
    for (let r=0;r<8;r++) for (let f=0;f<8;f++) {
      const piece = board[r][f];
      if (!piece) continue;
      const sign = piece.color === "w" ? 1 : -1;
      const type = piece.type;
      const advance = piece.color === "w" ? 6-r : r-1;
      const center = 3.5 - (Math.abs(3.5-r)+Math.abs(3.5-f))/2;
      let bonus = 0;
      if (type === "p") bonus += advance*7 + center*3;
      if (["n","b"].includes(type)) bonus += center*11;
      if (type === "q") bonus += center*3;
      if (type === "k" && position.history().length < 20) bonus -= center*5;
      score += sign*(values[type]+bonus);
    }
    if (position.isCheck()) score += position.turn() === "b" ? 35 : -35;
    return score;
  }

  function orderedMoves(position) {
    return position.moves({verbose:true}).sort((a,b) => {
      const value = m => (m.captured ? values[m.captured]*10-values[m.piece] : 0) + (m.promotion ? values[m.promotion] : 0);
      return value(b)-value(a);
    });
  }

  function chooseBotMove() {
    const cfg = level;
    const deadline = Date.now() + cfg.time;
    const maxNodes = cfg.nodes;
    let nodes = 0;
    let stopped = false;

    const search = (depth, alpha, beta, ply) => {
      nodes++;
      if (nodes >= maxNodes || Date.now() >= deadline) {
        stopped = true;
        return evaluate(game);
      }
      if (game.isCheckmate()) return game.turn() === "w" ? -100000 + ply : 100000 - ply;
      if (game.isDraw()) return 0;
      if (depth <= 0) return evaluate(game);

      const maximizing = game.turn() === "w";
      let best = maximizing ? -Infinity : Infinity;
      const moves = orderedMoves(game);
      if (!moves.length) return evaluate(game);

      for (const move of moves) {
        game.move({ from: move.from, to: move.to, promotion: move.promotion });
        const score = search(depth - 1, alpha, beta, ply + 1);
        game.undo();

        if (maximizing) {
          if (score > best) best = score;
          if (best > alpha) alpha = best;
        } else {
          if (score < best) best = score;
          if (best < beta) beta = best;
        }
        if (beta <= alpha || stopped) break;
      }
      return best;
    };

    const roots = orderedMoves(game);
    if (!roots.length) return null;

    // Always keep a legal fallback, then replace it only with a fully
    // completed search depth. This prevents a timeout from deciding the
    // move using only the first item in chess.js move order.
    let chosen = roots[0];
    for (let depth = 1; depth <= cfg.depth; depth++) {
      if (Date.now() >= deadline || nodes >= maxNodes) break;
      stopped = false;
      let iterationMove = null;
      let iterationScore = Infinity;
      let iterationComplete = true;
      let rootBeta = Infinity;

      for (const move of roots) {
        if (Date.now() >= deadline || nodes >= maxNodes) {
          iterationComplete = false;
          break;
        }
        game.move({ from: move.from, to: move.to, promotion: move.promotion });
        const score = search(depth - 1, -Infinity, rootBeta, 1);
        game.undo();

        if (stopped) {
          iterationComplete = false;
          break;
        }
        if (score < iterationScore) {
          iterationScore = score;
          iterationMove = move;
        }
        // The root is minimizing because the bot plays Black.
        if (score < rootBeta) rootBeta = score;
      }

      if (iterationComplete && iterationMove) chosen = iterationMove;
      else break;
    }
    return chosen;
  }

  function playFeedbackTone(frequency, duration) {
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;
      const context = new AudioContextClass();
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = "sine";
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0.0001, context.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.12, context.currentTime + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + duration);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start();
      oscillator.stop(context.currentTime + duration);
      oscillator.onended = () => context.close();
    } catch {}
  }

  function finishText() {
    if (game.isCheckmate()) return game.turn() === "w" ? "کیش‌ومات شدی؛ بات برنده شد." : "آفرین! تو بات را مات کردی.";
    if (game.isStalemate()) return "مساوی؛ پات شد.";
    if (game.isThreefoldRepetition()) return "مساوی؛ تکرار سه‌باره.";
    if (game.isInsufficientMaterial()) return "مساوی؛ مهره کافی برای مات وجود ندارد.";
    if (game.isDraw()) return "بازی مساوی شد.";
    return "";
  }


  function captureBotPiece(square) {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return null;
    const source = $("ac-bot-board")?.querySelector('[data-square="' + square + '"] .ac-bot-piece-image');
    if (!source) return null;
    return { image: source.cloneNode(true), rect: source.getBoundingClientRect() };
  }

  function animateBotPiece(snapshot, to) {
    if (!snapshot) return;
    const destination = $("ac-bot-board")?.querySelector('[data-square="' + to + '"] .ac-bot-piece-image');
    if (!destination) return;
    const endRect = destination.getBoundingClientRect();
    const clone = snapshot.image;
    clone.style.opacity = "1";
    Object.assign(clone.style, {
      position: "fixed", left: snapshot.rect.left + "px", top: snapshot.rect.top + "px",
      width: snapshot.rect.width + "px", height: snapshot.rect.height + "px",
      margin: "0", zIndex: "10000", pointerEvents: "none", transformOrigin: "top left",
      willChange: "transform"
    });
    document.body.appendChild(clone);
    destination.style.opacity = "0";
    const animation = clone.animate([
      { transform: "translate(0,0) scale(1)" },
      { transform: "translate(" + (endRect.left - snapshot.rect.left) + "px," +
        (endRect.top - snapshot.rect.top) + "px) scale(" + (endRect.width / snapshot.rect.width) + ")" }
    ], { duration: 300, easing: "cubic-bezier(.2,.72,.22,1)", fill: "both" });
    const cleanup = () => {
      activeBotAnimations.delete(animation);
      clone.remove();
      if (destination.isConnected) destination.style.opacity = "";
    };
    activeBotAnimations.add(animation);
    animation.onfinish = cleanup;
    animation.oncancel = cleanup;
  }

  async function saveBotGameHistory() {
    if (botHistorySaved || !game?.isGameOver()) return;
    botHistorySaved = true;
    const result = game.isCheckmate()
      ? (game.turn() === "b" ? "win" : "loss")
      : "draw";
    try {
      const response = await fetch("/api/users/me/bot-games", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pgn: game.pgn(), result, botLevel: level.id })
      });
      if (response.status === 401) return;
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || "ثبت بازی بات در تاریخچه ناموفق بود.");
      }
    } catch (error) {
      botHistorySaved = false;
      window.showToast?.(error.message, "error");
    }
  }

  function showBotResultOverlay() {
    const result = game.isCheckmate() ? (game.turn() === "w" ? "loss" : "win") : "draw";
    const title = result === "win" ? "پیروزی!" : result === "loss" ? "باختی!" : "بازی مساوی شد";
    const detail = finishText();
    let overlay = $("ac-bot-result-overlay");
    if (overlay) return;
    overlay = document.createElement("div");
    overlay.id = "ac-bot-result-overlay";
    overlay.className = "ac-bot-modal";
    overlay.innerHTML = `
      <section class="ac-bot-modal-card ac-bot-result-card" role="dialog" aria-modal="true">
        <div class="ac-bot-result-symbol">${result === "win" ? "♛" : result === "loss" ? "♟" : "½"}</div>
        <h2>${title}</h2>
        <p>${detail}</p>
        <div class="ac-bot-actions">
          <button type="button" data-copy-pgn>کپی PGN</button>
          <button type="button" class="ac-bot-primary" data-restart>بازی دوباره</button>
          <button type="button" data-home>بازگشت به خانه</button>
        </div>
      </section>`;
    document.body.appendChild(overlay);
    overlay.querySelector("[data-copy-pgn]")?.addEventListener("click", async (event) => {
      const button = event.currentTarget;
      const pgn = game.pgn();
      try {
        await navigator.clipboard.writeText(pgn);
        button.textContent = "کپی شد";
        window.showToast?.("PGN بازی کپی شد.", "success");
      } catch {
        const field = document.createElement("textarea");
        field.value = pgn;
        field.style.position = "fixed";
        field.style.opacity = "0";
        document.body.appendChild(field);
        field.select();
        const copied = document.execCommand("copy");
        field.remove();
        button.textContent = copied ? "کپی شد" : "کپی PGN";
        window.showToast?.(copied ? "PGN بازی کپی شد." : "کپی PGN انجام نشد.", copied ? "success" : "error");
      }
    });
    overlay.querySelector("[data-restart]")?.addEventListener("click", () => {
      cancelPendingBotTurn();
      game.reset();
      game.header("White", "You", "Black", "Atomic Chess Bot");
      history = []; selected = null; lastMove = null; botBusy = false; botHistorySaved = false;
      cancelPendingBotTurn();
      overlay.remove(); render();
    });
    overlay.querySelector("[data-home]")?.addEventListener("click", () => { window.location.href = "/"; });
  }

  async function submitTournamentBotResult() {
    const params = new URLSearchParams(window.location.search);
    const matchId = params.get("tournamentMatchId");
    const tournamentId = params.get("tournamentId");
    if (!matchId || !tournamentId || tournamentResultSent || !game?.isGameOver()) return;
    tournamentResultSent = true;
    let result = "draw";
    if (game.isCheckmate()) result = game.turn() === "b" ? "user_win" : "bot_win";
    try {
      const response = await fetch("/api/tournaments/" + encodeURIComponent(tournamentId) + "/bot-matches/" + encodeURIComponent(matchId) + "/result", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ result })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "ثبت نتیجه مسابقه انجام نشد.");
      const status = $("ac-bot-status");
      if (status) status.textContent += " · نتیجه مسابقه ثبت شد.";
    } catch (error) {
      tournamentResultSent = false;
      window.showToast?.(error.message, "error");
    }
  }

  function render() {
    const board = $("ac-bot-board");
    if (!board || !game) return;
    const position = game.board();
    const legal = game.moves({verbose:true});
    const targets = selected ? legal.filter(m=>m.from===selected).map(m=>m.to) : [];

    // Reuse the existing 64 buttons and piece images instead of destroying
    // and recreating the board after every click or engine move.
    if (!board._squareNodes) {
      board._squareNodes = new Map();
      const fragment = document.createDocumentFragment();
      for (let r=0;r<8;r++) for (let f=0;f<8;f++) {
        const square = String.fromCharCode(97+f)+(8-r);
        const button = document.createElement("button");
        button.type = "button";
        button.dataset.square = square;
        button.addEventListener("click",()=>onSquare(square));
        board._squareNodes.set(square,button);
        fragment.appendChild(button);
      }
      board.appendChild(fragment);
    }

    for (let r=0;r<8;r++) for (let f=0;f<8;f++) {
      const square = String.fromCharCode(97+f)+(8-r);
      const piece = position[r][f];
      const button = board._squareNodes.get(square);
      if (!button) continue;
      button.className = "ac-bot-square "+((r+f)%2===0?"ac-bot-light":"ac-bot-dark");
      if (selected===square) button.classList.add("ac-selected");
      if (lastMove && (lastMove.from===square || lastMove.to===square)) button.classList.add("ac-last");
      if (targets.includes(square)) button.classList.add("ac-target");
      if (game.isCheck() && piece && piece.type==="k" && piece.color===game.turn()) button.classList.add("ac-king-check");
      button.setAttribute("aria-label",square+(piece?" "+piece.color+" "+piece.type:""));

      const pieceKey = piece ? piece.color + piece.type : "";
      if (button.dataset.pieceKey !== pieceKey) {
        const oldImage = button.querySelector(".ac-bot-piece-image");
        if (oldImage) oldImage.remove();
        if (pieceKey) {
          const image = document.createElement("img");
          image.className = "ac-bot-piece-image";
          image.src = PIECE_ASSET_BASE + (PIECES[pieceKey] || "") + ".svg";
          image.alt = "";
          image.draggable = false;
          image.loading = "eager";
          image.decoding = "sync";
          button.appendChild(image);
        }
        button.dataset.pieceKey = pieceKey;
      }
    }

    const status = finishText() || (botBusy ? "بات در حال فکر کردن است..." : game.turn()==="w" ? (game.isCheck()?"کیش! نوبت توست.":"نوبت توست؛ سفید بازی می‌کند.") : "نوبت بات است.");
    if (game.isCheck() && !render._checkWasActive) playFeedbackTone(660, 0.16);
    if (game.isCheckmate() && !render._mateWasActive) playFeedbackTone(330, 0.32);
    render._checkWasActive = game.isCheck();
    render._mateWasActive = game.isCheckmate();
    $("ac-bot-status").textContent = status;
    $("ac-bot-turn").textContent = status;
    $("ac-bot-moves").textContent = history.length ? history.join("   ") : "هنوز حرکتی انجام نشده.";
    $("ac-bot-level-label").textContent = "سطح: "+level.name;
    if (game.isGameOver()) {
      showBotResultOverlay();
      saveBotGameHistory();
      submitTournamentBotResult();
    }
    else $("ac-bot-result-overlay")?.remove();
  }

  function annotateBotMove(beforeFen, afterFen, move, historyIndex) {
    if (!window.AtomicMoveAnalysis?.analyzeMove) return;
    const uci = move.from + move.to + (move.promotion || "");
    window.AtomicMoveAnalysis.analyzeMove(beforeFen, afterFen, uci, 9)
      .then((annotation) => {
        if (!annotation || !history[historyIndex]) return;
        history[historyIndex] += " " + annotation;
        render();
      });
  }

  function onSquare(square) {
    if (botBusy || game.isGameOver() || game.turn()!=="w") return;
    const piece = game.get(square);
    if (selected && game.moves({verbose:true}).some(m=>m.from===selected&&m.to===square)) {
      let promotion;
      const movingPiece = game.get(selected);
      if (movingPiece?.type === "p" && (square[1] === "8" || square[1] === "1")) {
        const answer = window.prompt("ارتقای سرباز: q وزیر، r رخ، b فیل، n اسب", "q");
        if (answer === null) return;
        promotion = answer.trim().toLowerCase();
        if (!["q","r","b","n"].includes(promotion)) {
          window.alert("انتخاب نامعتبر است؛ یکی از q، r، b یا n را وارد کن.");
          return;
        }
      }
      const movingVisual = captureBotPiece(selected);
      const beforeFen = game.fen();
      const move = game.move({from:selected,to:square,...(promotion ? {promotion} : {})});
      const afterFen = game.fen();
      lastMove = {from:move.from,to:move.to};
      history.push(move.san);
      const historyIndex = history.length - 1;
      annotateBotMove(beforeFen, afterFen, move, historyIndex);
      selected = null;
      render();
      animateBotPiece(movingVisual, move.to);
      if (!game.isGameOver()) scheduleBotTurn();
      return;
    }
    if (piece && piece.color==="w") selected = selected===square ? null : square;
    else selected = null;
    render();
  }

  function cancelPendingBotTurn() {
    botTurnGuard.cancel();
    if (botTimer !== null) window.clearTimeout(botTimer);
    botTimer = null;
    botBusy = false;
  }

  function scheduleBotTurn() {
    if (!game || game.isGameOver() || game.turn() !== "b") return;
    const position = game.fen();
    const ticket = botTurnGuard.schedule(position);
    if (!ticket) return;

    botTimer = window.setTimeout(() => {
      botTimer = null;
      if (!game || game.isGameOver() || game.turn() !== "b" ||
          game.fen() !== ticket.position || !botTurnGuard.begin(ticket)) return;
      playBot(ticket);
    }, 80);
  }

  function playBot(ticket) {
    if (!ticket || botBusy || !game || game.isGameOver() ||
        game.turn() !== "b" || game.fen() !== ticket.position) {
      botTurnGuard.fail(ticket);
      return;
    }

    botBusy = true;
    render();
    botTimer = window.setTimeout(() => {
      botTimer = null;
      if (!botTurnGuard.isCurrent(ticket) || !game || game.isGameOver() ||
          game.turn() !== "b" || game.fen() !== ticket.position) {
        botTurnGuard.fail(ticket);
        botBusy = false;
        return;
      }

      try {
        const move = chooseBotMove();
        if (!botTurnGuard.isCurrent(ticket) || !game || game.isGameOver() ||
            game.turn() !== "b" || game.fen() !== ticket.position) {
          botTurnGuard.fail(ticket);
          botBusy = false;
          return;
        }

        if (!move) {
          botTurnGuard.complete(ticket);
          botBusy = false;
          render();
          return;
        }

        const movingVisual = captureBotPiece(move.from);
        const beforeFen = game.fen();
        const played = game.move({
          from: move.from,
          to: move.to,
          promotion: move.promotion || "q"
        });
        if (!played) throw new Error("Bot selected a move that is no longer legal.");

        const afterFen = game.fen();
        lastMove = { from: played.from, to: played.to };
        history.push(played.san);
        annotateBotMove(beforeFen, afterFen, played, history.length - 1);
        botTurnGuard.complete(ticket);
        botBusy = false;
        render();
        animateBotPiece(movingVisual, played.to);
      } catch (error) {
        botTurnGuard.fail(ticket);
        botBusy = false;
        console.error("Atomic Chess bot turn failed:", error);
        render();
        const status = $("ac-bot-status");
        if (status) status.textContent = window.AtomicLanguage?.get?.() === "en" ? "The bot could not move. Please restart the game." : "حرکت بات انجام نشد. بازی را دوباره شروع کن.";
      }
    }, 30);
  }

  function startGame() {
    const params = new URLSearchParams(window.location.search);
    const chosen = Number(params.get("level")) || 1;
    level = levels.find(item=>item.id===chosen) || levels[0];
    game = new Chess();
    cancelPendingBotTurn();
    selected = null;
    history = [];
    lastMove = null;
    botBusy = false;
    tournamentResultSent = false;
    botHistorySaved = false;
    game.header("White", "You", "Black", "Atomic Chess Bot");
    document.body.classList.add("ac-bot-active");
    const shell = document.querySelector(".app-shell") || document.body;
    let screen = $("ac-bot-screen");
    if (!screen) {
      screen = document.createElement("main");
      screen.id = "ac-bot-screen";
      screen.className = "ac-bot-screen";
      screen.innerHTML = `
        <header class="ac-bot-head">
          <div><h1>Atomic Chess · بازی با بات</h1><p id="ac-bot-level-label"></p></div>
          <div class="ac-bot-actions">
            <button type="button" id="ac-bot-new-level">تغییر سختی</button>
            <button type="button" id="ac-bot-home">بازگشت به خانه</button>
          </div>
        </header>
        <div class="ac-bot-layout">
          <section class="ac-bot-panel">
            <div id="ac-bot-board" class="ac-bot-board" aria-label="صفحه شطرنج"></div>
            <div id="ac-bot-status" class="ac-bot-status" aria-live="polite"></div>
          </section>
          <aside class="ac-bot-side">
            <section class="ac-bot-panel">
              <h3>وضعیت بازی</h3>
              <p id="ac-bot-turn" class="ac-bot-muted"></p>
              <p class="ac-bot-muted">تو سفید هستی؛ بات سیاه بازی می‌کند.</p>
              <div class="ac-bot-actions">
                <button type="button" class="ac-bot-primary" id="ac-bot-restart">شروع دوباره</button>
                <button type="button" id="ac-bot-undo">برگشت دو حرکت</button>
              </div>
            </section>
            <section class="ac-bot-panel">
              <h3>حرکت‌ها</h3>
              <div id="ac-bot-moves" class="ac-bot-moves">هنوز حرکتی انجام نشده.</div>
            </section>
          </aside>
        </div>`;
      shell.appendChild(screen);
      $("ac-bot-new-level").addEventListener("click",showLevelPicker);
      $("ac-bot-home").addEventListener("click",()=>window.location.href="/");
      $("ac-bot-restart").addEventListener("click",()=>{cancelPendingBotTurn();game.reset();history=[];selected=null;lastMove=null;render();});
      $("ac-bot-undo").addEventListener("click",()=>{
        cancelPendingBotTurn();
        if (game.history().length) game.undo();
        if (game.history().length && game.turn()==="b") game.undo();
        history=game.history();
        selected=null;lastMove=null;render();
      });
    }
    render();
  }

  function init() {
    addStyles();
    $("play-bot-button")?.addEventListener("click",showLevelPicker);
    if (new URLSearchParams(window.location.search).get("bot")==="1") startGame();
  }

  if (document.readyState==="loading") document.addEventListener("DOMContentLoaded",init);
  else init();
})();
