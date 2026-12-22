import { Chess } from "https://cdn.jsdelivr.net/npm/chess.js@1.4.0/dist/esm/chess.js";

(() => {
  "use strict";

  const ENGINE_URL = "/vendor/stockfish/stockfish-19-lite-single.js";
  let worker = null;
  let readyPromise = null;
  let active = null;
  let engineAvailable = true;
  let analysisQueue = Promise.resolve();

  function startEngine() {
    if (readyPromise) return readyPromise;
    readyPromise = new Promise((resolve, reject) => {
      try {
        worker = new Worker(ENGINE_URL);
        worker.onmessage = (event) => {
          const line = String(event.data || "");
          if (line === "uciok") worker.postMessage("isready");
          if (line === "readyok") resolve(true);
          if (!active) return;
          const scoreMatch = line.match(/\bscore (cp|mate) (-?\d+)/);
          if (scoreMatch) {
            const raw = Number(scoreMatch[2]);
            active.score = scoreMatch[1] === "mate" ? Math.sign(raw || 1) * 10000 : raw;
          }
          const best = line.match(/^bestmove\s+(\S+)/);
          if (best) {
            const done = active;
            active = null;
            done.resolve({ score: done.score ?? 0, bestMove: best[1] });
          }
        };
        worker.onerror = () => {
          engineAvailable = false;
          if (active) {
            active.reject(new Error("Stockfish failed to load"));
            active = null;
          }
          reject(new Error("Stockfish failed to load"));
        };
        worker.postMessage("uci");
      } catch (error) {
        engineAvailable = false;
        reject(error);
      }
    });
    return readyPromise;
  }

  async function evaluateFen(fen, depth) {
    await startEngine();
    if (!engineAvailable || !worker) throw new Error("Stockfish unavailable");
    if (active) {
      worker.postMessage("stop");
      active.resolve({ score: active.score ?? 0, bestMove: null });
      active = null;
    }
    return new Promise((resolve, reject) => {
      active = { resolve, reject, score: null };
      worker.postMessage("position fen " + fen);
      worker.postMessage("go depth " + depth);
    });
  }

  function classify(loss, bestPlayed, afterScore) {
    if (loss >= 180) return "??";
    if (loss >= 90) return "?";
    if (bestPlayed && loss <= 25) {
      return afterScore >= 450 ? "!!" : "!";
    }
    return "";
  }

  function analyzeMove(beforeFen, afterFen, move, depth = 9) {
    if (!beforeFen || !afterFen || !move) return Promise.resolve("");
    const task = analysisQueue.then(async () => {
      try {
        const before = await evaluateFen(beforeFen, depth);
        const after = await evaluateFen(afterFen, depth);
        const bestPlayed = before.bestMove === move;
        const loss = Math.max(0, before.score + after.score);
        // after.score is from the opponent's point of view.
        return classify(loss, bestPlayed, -after.score);
      } catch (error) {
        console.warn("Move analysis unavailable:", error.message);
        return "";
      }
    });
    analysisQueue = task.catch(() => "");
    return task;
  }

  async function annotateRecentHistory(pgn, history, maxMoves = 12) {
    if (!pgn || !Array.isArray(history) || !history.length) return [];
    try {
      const replay = new Chess();
      replay.loadPgn(pgn);
      const moves = replay.history({ verbose: true });
      while (replay.undo()) {}
      const start = Math.max(0, moves.length - maxMoves);
      const results = [];
      for (let i = start; i < moves.length; i++) {
        const move = moves[i];
        const beforeFen = replay.fen();
        const played = replay.move({ from: move.from, to: move.to, promotion: move.promotion });
        if (!played) continue;
        const mark = await analyzeMove(beforeFen, replay.fen(), move.from + move.to + (move.promotion || ""), 8);
        results.push({ index: i, annotation: mark });
      }
      return results;
    } catch (error) {
      console.warn("Could not replay PGN for analysis:", error.message);
      return [];
    }
  }

  window.AtomicMoveAnalysis = { analyzeMove, annotateRecentHistory };
})();
