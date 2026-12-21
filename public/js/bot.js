import { Chess } from "https://cdn.jsdelivr.net/npm/chess.js@1.4.0/dist/esm/chess.js";

(() => {
  "use strict";

  const levels = [
    { id: 1, name: "آسان", description: "برای شروع و تمرین", depth: 1, nodes: 1200, time: 180 },
    { id: 2, name: "متوسط", description: "کمی فکر می‌کند و اشتباه هم دارد", depth: 2, nodes: 6500, time: 350 },
    { id: 3, name: "سخت", description: "چند حرکت جلوتر را بررسی می‌کند", depth: 3, nodes: 18000, time: 650 },
    { id: 4, name: "حرفه‌ای", description: "قوی‌ترین سطح این نسخه", depth: 4, nodes: 42000, time: 1100 }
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
      .ac-bot-square { transition:filter .16s ease, background-color .16s ease; }
      .ac-bot-piece-image { transition:transform .16s ease, filter .16s ease; }
      .ac-bot-square:hover .ac-bot-piece-image { transform:scale(1.07); }
      .ac-bot-promotion-backdrop { position:fixed; inset:0; z-index:10000; display:grid; place-items:center; padding:18px; background:rgba(3,10,20,.72); backdrop-filter:blur(7px); animation:ac-bot-fade .18s ease; }
      .ac-bot-promotion-card { width:min(420px,100%); padding:22px; border:1px solid rgba(215,173,72,.4); border-radius:20px; background:linear-gradient(145deg,#142b47,#09182b); color:#f7f3e8; box-shadow:0 24px 80px rgba(0,0,0,.45); text-align:center; animation:ac-bot-card .22s ease; }
      .ac-bot-promotion-options { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:9px; margin-top:18px; }
      .ac-bot-promotion-choice { min-width:0; padding:12px 5px; border:1px solid rgba(215,173,72,.35); border-radius:13px; background:rgba(255,255,255,.06); color:inherit; cursor:pointer; transition:transform .16s ease,background .16s ease; }
      .ac-bot-promotion-choice:hover { transform:translateY(-3px); background:rgba(215,173,72,.18); }
      .ac-bot-promotion-choice img { display:block; width:clamp(38px,10vw,58px); height:clamp(38px,10vw,58px); margin:0 auto 6px; }
      @keyframes ac-bot-fade { from {opacity:0} to {opacity:1} }
      @keyframes ac-bot-card { from {opacity:0;transform:translateY(10px) scale(.97)} to {opacity:1;transform:translateY(0) scale(1)} }
      @keyframes ac-bot-piece-settle { from {opacity:.65;transform:scale(.88)} to {opacity:1;transform:scale(1)} }
      .ac-bot-square.ac-last .ac-bot-piece-image { animation:ac-bot-piece-settle .2s ease-out both; }
      @media (prefers-reduced-motion:reduce) { .ac-bot-square,.ac-bot-piece-image,.ac-bot-promotion-backdrop,.ac-bot-promotion-card { animation:none!important;transition:none!important; } }
      .ac-bot-light { background:#e5e7eb; }.ac-bot-dark { background:#737985; }
      .ac-bot-square.ac-selected { background:#d7ad48; }
      .ac-bot-square.ac-last { box-shadow:inset 0 0 0 4px rgba(255,215,80,.72); }
      .ac-bot-square.ac-target:after { content:""; width:22%; height:22%; border-radius:50%; background:#166534; opacity:.55; position:absolute; }
      .ac-bot-piece-image { display:block; width:88%; height:88%; object-fit:contain; pointer-events:none; user-select:none; -webkit-user-drag:none; }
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
      .ac-bot-modal-card p { color:#a8b5c8; font-size:13px; margin-bottom:14px; }
      @media(max-width:760px) {
        .ac-bot-layout { grid-template-columns:1fr; }
        .ac-bot-board { width:min(100%, min(56vh,560px)); }
        .ac-bot-screen { padding:8px 0; }
        .ac-bot-head { padding:12px; }
        .ac-bot-panel { padding:12px; }
        .ac-bot-moves { max-height:110px; }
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
    const deadline = Date.now()+cfg.time;
    const maxNodes = cfg.nodes;
    let nodes = 0;
    let stopped = false;
    const search = (depth, alpha, beta) => {
      nodes++;
      if (nodes >= maxNodes || Date.now() >= deadline) {
        stopped = true;
        return evaluate(game);
      }
      if (depth === 0 || game.isGameOver()) return evaluate(game);
      const maximizing = game.turn() === "w";
      let best = maximizing ? -Infinity : Infinity;
      const moves = orderedMoves(game);
      if (!moves.length) return evaluate(game);
      for (const move of moves) {
        game.move({from:move.from,to:move.to,promotion:move.promotion});
        const score = search(depth-1,alpha,beta);
        game.undo();
        if (maximizing) {
          best = Math.max(best,score);
          alpha = Math.max(alpha,best);
        } else {
          best = Math.min(best,score);
          beta = Math.min(beta,best);
        }
        if (beta <= alpha || stopped) break;
      }
      return best;
    };

    let chosen = null;
    let bestScore = Infinity;
    const roots = orderedMoves(game);
    for (const move of roots) {
      if (Date.now() >= deadline || nodes >= maxNodes) break;
      game.move({from:move.from,to:move.to,promotion:move.promotion});
      const score = search(cfg.depth-1,-Infinity,Infinity);
      game.undo();
      if (score < bestScore) {
        bestScore = score;
        chosen = move;
      }
      if (stopped) break;
    }
    if (!chosen) chosen = roots[0] || null;
    if (cfg.id === 1 && roots.length > 1) {
      const candidates = roots.slice(0,Math.min(5,roots.length));
      chosen = candidates[Math.floor(Math.random()*candidates.length)];
    }
    return chosen;
  }

  function finishText() {
    if (game.isCheckmate()) return game.turn() === "w" ? "کیش‌ومات شدی؛ بات برنده شد." : "آفرین! تو بات را مات کردی.";
    if (game.isStalemate()) return "مساوی؛ پات شد.";
    if (game.isThreefoldRepetition()) return "مساوی؛ تکرار سه‌باره.";
    if (game.isInsufficientMaterial()) return "مساوی؛ مهره کافی برای مات وجود ندارد.";
    if (game.isDraw()) return "بازی مساوی شد.";
    return "";
  }

  function render() {
    const board = $("ac-bot-board");
    if (!board || !game) return;
    const position = game.board();
    const legal = game.moves({verbose:true});
    const targets = selected ? legal.filter(m=>m.from===selected).map(m=>m.to) : [];
    board.innerHTML = "";
    for (let r=0;r<8;r++) for (let f=0;f<8;f++) {
      const square = String.fromCharCode(97+f)+(8-r);
      const piece = position[r][f];
      const button = document.createElement("button");
      button.type = "button";
      button.className = "ac-bot-square "+((r+f)%2===0?"ac-bot-light":"ac-bot-dark");
      if (selected===square) button.classList.add("ac-selected");
      if (lastMove && (lastMove.from===square || lastMove.to===square)) button.classList.add("ac-last");
      if (targets.includes(square)) button.classList.add("ac-target");
      button.setAttribute("aria-label",square+(piece?" "+piece.color+" "+piece.type:""));
      if (piece) {
        const image = document.createElement("img");
        const key = piece.color + piece.type;
        image.className = "ac-bot-piece-image";
        image.src = PIECE_ASSET_BASE + (PIECES[key] || "") + ".svg";
        image.alt = "";
        image.draggable = false;
        image.loading = "eager";
        button.appendChild(image);
      }
      button.addEventListener("click",()=>onSquare(square));
      board.appendChild(button);
    }
    const status = finishText() || (botBusy ? "بات در حال فکر کردن است..." : game.turn()==="w" ? (game.isCheck()?"کیش! نوبت توست.":"نوبت توست؛ سفید بازی می‌کند.") : "نوبت بات است.");
    $("ac-bot-status").textContent = status;
    $("ac-bot-turn").textContent = status;
    $("ac-bot-moves").textContent = history.length ? history.join("   ") : "هنوز حرکتی انجام نشده.";
    $("ac-bot-level-label").textContent = "سطح: "+level.name;
  }

  function choosePromotionPiece(color) {
    return new Promise((resolve) => {
      const backdrop = document.createElement("div");
      backdrop.className = "ac-bot-promotion-backdrop";
      backdrop.innerHTML = '<div class="ac-bot-promotion-card" role="dialog" aria-modal="true" aria-label="انتخاب مهره"><h2>سرباز ارتقا پیدا کرد!</h2><p>مهرهٔ دلخواهت را انتخاب کن</p><div class="ac-bot-promotion-options"></div></div>';
      const options = backdrop.querySelector(".ac-bot-promotion-options");
      const labels = { q:"وزیر", r:"رخ", b:"فیل", n:"اسب" };
      for (const type of ["q","r","b","n"]) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "ac-bot-promotion-choice";
        button.innerHTML = '<img src="' + PIECE_ASSET_BASE + color + type.toUpperCase() + '.svg" alt=""><span>' + labels[type] + '</span>';
        button.addEventListener("click", () => { backdrop.remove(); resolve(type); });
        options.appendChild(button);
      }
      document.body.appendChild(backdrop);
      options.querySelector("button")?.focus();
    });
  }

  async function onSquare(square) {
    if (botBusy || game.isGameOver() || game.turn()!=="w") return;
    const piece = game.get(square);
    if (selected && game.moves({verbose:true}).some(m=>m.from===selected&&m.to===square)) {
      const candidate = game.moves({verbose:true}).find(m=>m.from===selected&&m.to===square);
      let promotion = candidate?.promotion;
      if (candidate?.piece === "p" && (square[1] === "8" || square[1] === "1")) {
        promotion = await choosePromotionPiece("w");
      }
      const move = game.move({from:selected,to:square,...(promotion ? {promotion} : {})});
      if (!move) return;
      lastMove = {from:move.from,to:move.to};
      history.push(move.san);
      selected = null;
      render();
      if (!game.isGameOver()) window.setTimeout(playBot,80);
      return;
    }
    if (piece && piece.color==="w") selected = selected===square ? null : square;
    else selected = null;
    render();
  }

  function playBot() {
    if (botBusy || game.isGameOver() || game.turn()!=="b") return;
    botBusy = true;
    render();
    window.setTimeout(() => {
      const move = chooseBotMove();
      if (move) {
        const played = game.move({from:move.from,to:move.to,promotion:move.promotion||"q"});
        if (played) {
          lastMove = {from:played.from,to:played.to};
          history.push(played.san);
        }
      }
      botBusy = false;
      render();
    },30);
  }

  function startGame() {
    const params = new URLSearchParams(window.location.search);
    const chosen = Number(params.get("level")) || 1;
    level = levels.find(item=>item.id===chosen) || levels[0];
    game = new Chess();
    selected = null;
    history = [];
    lastMove = null;
    botBusy = false;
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
      $("ac-bot-restart").addEventListener("click",()=>{game.reset();history=[];selected=null;lastMove=null;render();});
      $("ac-bot-undo").addEventListener("click",()=>{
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
