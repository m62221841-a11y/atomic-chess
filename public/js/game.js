```javascript
  function squareName(row, col) {
    return "abcdefgh"[col] + (8 - row);
  }

  function renderBoard() {
    if (!currentGame?.fen) return;

    const boardElement = document.getElementById("ag-board");
    const board = parseFen(currentGame.fen);

    if (board.length !== 8) return;

    boardElement.innerHTML = "";

    const flipped = playerColor === "black";
    const lastMove = currentGame.history?.length
      ? currentGame.history[currentGame.history.length - 1]
      : null;

    for (let displayRow = 0; displayRow < 8; displayRow++) {
      for (let displayCol = 0; displayCol < 8; displayCol++) {
        const row = flipped ? 7 - displayRow : displayRow;
        const col = flipped ? 7 - displayCol : displayCol;
        const square = squareName(row, col);
        const piece = board[row]?.[col];

        const button = document.createElement("button");
        button.type = "button";
        button.className = "ag-square " +
          ((row + col) % 2 === 0 ? "ag-light" : "ag-dark");

        button.dataset.square = square;
        button.setAttribute("aria-label", square);

        if (piece) {
          const color = piece === piece.toUpperCase() ? "w" : "b";
          const key = color + piece.toLowerCase();
          button.textContent = PIECES[key] || "";
        }

        if (selectedSquare === square) {
          button.classList.add("ag-selected");
        }

        if (legalMoves.some((move) => move.to === square)) {
          button.classList.add(piece ? "ag-capture" : "ag-legal");
        }

        if (
          lastMove &&
          (lastMove.from === square || lastMove.to === square)
        ) {
          button.classList.add("ag-last");
        }

        button.addEventListener("click", () => selectSquare(square));
        boardElement.appendChild(button);
      }
    }
  }

  async function selectSquare(square) {
    if (!currentGame || currentGame.result?.finished) return;

    const turn = currentGame.turn === "w" || currentGame.turn === "white"
      ? "white"
      : "black";

    if (turn !== playerColor) {
      showError("الان نوبت حریف است.");
      return;
    }

    if (selectedSquare) {
      const targetMove = legalMoves.find((move) => move.to === square);

      if (targetMove) {
        await makeMove(selectedSquare, square, targetMove);
        return;
      }
    }

    const piece = parseFen(currentGame.fen)
      [8 - Number(square[1])]?.["abcdefgh".indexOf(square[0])];

    if (!piece) {
      selectedSquare = null;
      legalMoves = [];
      renderBoard();
      return;
    }

    const pieceIsWhite = piece === piece.toUpperCase();

    if ((pieceIsWhite && playerColor !== "white") ||
        (!pieceIsWhite && playerColor !== "black")) {
      selectedSquare = null;
      legalMoves = [];
      renderBoard();
      return;
    }

    selectedSquare = square;

    const response = await emitWithAck("game:legal-moves", {
      roomCode,
      square
    });

    if (!response.success) {
      showError(response.message || "دریافت حرکت‌های مجاز ناموفق بود.");
      legalMoves = [];
    } else {
      legalMoves = response.moves || [];
    }

    renderBoard();
  }

  async function makeMove(from, to, move) {
    let promotion = move.promotion;

    const isPawnPromotion =
      move.flags?.includes("p") ||
      (from[1] === "7" && to[1] === "8") ||
      (from[1] === "2" && to[1] === "1");

    if (isPawnPromotion) {
      promotion = window.prompt(
        "مهره ارتقا را انتخاب کن: q (وزیر)، r (رخ)، b (فیل)، n (اسب)",
        "q"
      );

      if (!promotion) return;

      promotion = promotion.toLowerCase();

      if (!["q", "r", "b", "n"].includes(promotion)) {
        showError("انتخاب مهره معتبر نیست.");
        return;
      }
    }

    const response = await emitWithAck("game:move", {
      roomCode,
      from,
      to,
      promotion
    });

    if (!response.success) {
      showError(response.message || "حرکت انجام نشد.");
      return;
    }

    selectedSquare = null;
    legalMoves = [];
  }

  function renderMoves() {
    const element = document.getElementById("ag-move-list");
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

      lines.push(`${Math.floor(i / 2) + 1}. ${white} ${black}`);
    }

    element.textContent = lines.join(" | ");
  }

  function updateGame(state) {
    if (!state) return;

    currentGame = state;
    selectedSquare = null;
    legalMoves = [];

    renderBoard();
    renderMoves();

    const status = document.getElementById("ag-status");
    const turn = state.turn === "w" || state.turn === "white"
      ? "white"
      : "black";

    if (state.result?.finished) {
      status.textContent = "بازی به پایان رسید.";
    } else if (turn === playerColor) {
      status.textContent = "نوبت شماست.";
    } else {
      status.textContent = "نوبت حریف است.";
    }

    if (state.isCheck) {
      status.textContent += " شاه در کیش است!";
    }
  }

  async function offerDraw() {
    const response = await emitWithAck("game:offer-draw", { roomCode });
    showError(response.success ? "پیشنهاد مساوی ارسال شد." : response.message);
  }

  async function resign() {
    if (!window.confirm("مطمئنی می‌خوای تسلیم بشی؟")) return;

    const response = await emitWithAck("game:resign", { roomCode });

    if (!response.success) {
      showError(response.message || "تسلیم شدن انجام نشد.");
    }
  }

  function finishGame(data) {
    const status = document.getElementById("ag-status");
    if (!status) return;

    const messages = {
      "1-0": "بازی تمام شد؛ سفید برنده شد.",
      "0-1": "بازی تمام شد؛ سیاه برنده شد.",
      "1/2-1/2": "بازی با نتیجه مساوی تمام شد.",
      white_win: "بازی تمام شد؛ سفید برنده شد.",
      black_win: "بازی تمام شد؛ سیاه برنده شد.",
      draw: "بازی با نتیجه مساوی تمام شد."
    };

    status.textContent = messages[data?.result] || "بازی به پایان رسید.";
    document.getElementById("ag-draw").disabled = true;
    document.getElementById("ag-resign").disabled = true;
  }

  function appendChatMessage(data) {
    if (!data || !data.message) return;

    if (chatMessages.some((item) => String(item.id) === String(data.id))) {
      return;
    }

    chatMessages.push(data);

    const list = document.getElementById("ag-chat-list");
    if (!list) return;

    const message = document.createElement("div");
    message.className = "ag-chat-message";

    const name = document.createElement("div");
    name.className = "ag-chat-name";
    name.textContent = data.displayName || data.username || "بازیکن";

    const text = document.createElement("div");
    text.textContent = data.message;

    message.append(name, text);
    list.appendChild(message);
    list.scrollTop = list.scrollHeight;
  }

  async function loadChatHistory() {
    const response = await emitWithAck("chat:history", { roomCode });

    if (response.success && Array.isArray(response.messages)) {
      chatMessages = [];
      document.getElementById("ag-chat-list").innerHTML = "";

      response.messages.forEach(appendChatMessage);
    }
  }

  async function sendChat(event) {
    event.preventDefault();

    const input = document.getElementById("ag-chat-input");
    const message = input.value.trim();

    if (!message) return;

    const response = await emitWithAck("chat:send", {
      roomCode,
      message
    });

    if (!response.success) {
      showError(response.message || "ارسال پیام انجام نشد.");
      return;
    }

    // پیام را برای فرستنده هم نمایش بده؛ پیام حریف از رویداد chat:message می‌آید.
    if (response.message) {
      appendChatMessage(response.message);
    }

    input.value = "";
  }
      for (const row of rows) {
      const squares = [];

      for (const char of row) {
        if (/\d/.test(char)) {
          for (let i = 0; i < Number(char); i++) squares.push(null);
        } else {
          squares.push(char);
        }
      }

      board.push(squares);
    }

    return board;
  }

  function squareName(row, col) {
    return "abcdefgh"[col] + (8 - row);
  }

  function renderBoard() {
    if (!currentGame?.fen) return;

    const boardElement = document.getElementById("ag-board");
    const board = parseFen(currentGame.fen);

    if (board.length !== 8) return;

    boardElement.innerHTML = "";

    const flipped = playerColor === "black";
    const lastMove = currentGame.history?.length
      ? currentGame.history[currentGame.history.length - 1]
      : null;

    for (let displayRow = 0; displayRow < 8; displayRow++) {
      for (let displayCol = 0; displayCol < 8; displayCol++) {
        const row = flipped ? 7 - displayRow : displayRow;
        const col = flipped ? 7 - displayCol : displayCol;
        const square = squareName(row, col);
        const piece = board[row]?.[col];

        const button = document.createElement("button");
        button.type = "button";
        button.className = "ag-square " +
          ((row + col) % 2 === 0 ? "ag-light" : "ag-dark");

        button.dataset.square = square;
        button.setAttribute("aria-label", square);

        if (piece) {
          const color = piece === piece.toUpperCase() ? "w" : "b";
          const key = color + piece.toLowerCase();
          button.textContent = PIECES[key] || "";
        }

        if (selectedSquare === square) {
          button.classList.add("ag-selected");
        }

        if (legalMoves.some((move) => move.to === square)) {
          button.classList.add(piece ? "ag-capture" : "ag-legal");
        }

        if (
          lastMove &&
          (lastMove.from === square || lastMove.to === square)
        ) {
          button.classList.add("ag-last");
        }

        button.addEventListener("click", () => selectSquare(square));
        boardElement.appendChild(button);
      }
    }
  }

  async function selectSquare(square) {
    if (!currentGame || currentGame.result?.finished) return;

    const turn = currentGame.turn === "w" || currentGame.turn === "white"
      ? "white"
      : "black";

    if (turn !== playerColor) {
      showError("الان نوبت حریف است.");
      return;
    }

    if (selectedSquare) {
      const targetMove = legalMoves.find((move) => move.to === square);

      if (targetMove) {
        await makeMove(selectedSquare, square, targetMove);
        return;
      }
    }

    const piece = parseFen(currentGame.fen)
      [8 - Number(square[1])]?.["abcdefgh".indexOf(square[0])];

    if (!piece) {
      selectedSquare = null;
      legalMoves = [];
      renderBoard();
      return;
    }

    const pieceIsWhite = piece === piece.toUpperCase();

    if ((pieceIsWhite && playerColor !== "white") ||
        (!pieceIsWhite && playerColor !== "black")) {
      selectedSquare = null;
      legalMoves = [];
      renderBoard();
      return;
    }

    selectedSquare = square;

    const response = await emitWithAck("game:legal-moves", {
      roomCode,
      square
    });

    if (!response.success) {
      showError(response.message || "دریافت حرکت‌های مجاز ناموفق بود.");
      legalMoves = [];
    } else {
      legalMoves = response.moves || [];
    }

    renderBoard();
  }

  async function makeMove(from, to, move) {
    let promotion = move.promotion;

    const isPawnPromotion =
      move.flags?.includes("p") ||
      (from[1] === "7" && to[1] === "8") ||
      (from[1] === "2" && to[1] === "1");

    if (isPawnPromotion) {
      promotion = window.prompt(
        "مهره ارتقا را انتخاب کن: q (وزیر)، r (رخ)، b (فیل)، n (اسب)",
        "q"
      );

      if (!promotion) return;

      promotion = promotion.toLowerCase();

      if (!["q", "r", "b", "n"].includes(promotion)) {
        showError("انتخاب مهره معتبر نیست.");
        return;
      }
    }

    const response = await emitWithAck("game:move", {
      roomCode,
      from,
      to,
      promotion
    });

    if (!response.success) {
      showError(response.message || "حرکت انجام نشد.");
      return;
    }

    selectedSquare = null;
    legalMoves = [];
  }

  function renderMoves() {
    const element = document.getElementById("ag-move-list");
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

      lines.push(`${Math.floor(i / 2) + 1}. ${white} ${black}`);
    }

    element.textContent = lines.join(" | ");
  }

  function updateGame(state) {
    if (!state) return;

    currentGame = state;
    selectedSquare = null;
    legalMoves = [];

    renderBoard();
    renderMoves();

    const status = document.getElementById("ag-status");
    const turn = state.turn === "w" || state.turn === "white"
      ? "white"
      : "black";

    if (state.result?.finished) {
      status.textContent = "بازی به پایان رسید.";
    } else if (turn === playerColor) {
      status.textContent = "نوبت شماست.";
    } else {
      status.textContent = "نوبت حریف است.";
    }

    if (state.isCheck) {
      status.textContent += " شاه در کیش است!";
    }
  }

  async function offerDraw() {
    const response = await emitWithAck("game:offer-draw", { roomCode });
    showError(response.success ? "پیشنهاد مساوی ارسال شد." : response.message);
  }

  async function resign() {
    if (!window.confirm("مطمئنی می‌خوای تسلیم بشی؟")) return;

    const response = await emitWithAck("game:resign", { roomCode });

    if (!response.success) {
      showError(response.message || "تسلیم شدن انجام نشد.");
    }
  }

  function finishGame(data) {
    const status = document.getElementById("ag-status");
    if (!status) return;

    const messages = {
      "1-0": "بازی تمام شد؛ سفید برنده شد.",
      "0-1": "بازی تمام شد؛ سیاه برنده شد.",
      "1/2-1/2": "بازی با نتیجه مساوی تمام شد.",
      white_win: "بازی تمام شد؛ سفید برنده شد.",
      black_win: "بازی تمام شد؛ سیاه برنده شد.",
      draw: "بازی با نتیجه مساوی تمام شد."
    };

    status.textContent = messages[data?.result] || "بازی به پایان رسید.";
    document.getElementById("ag-draw").disabled = true;
    document.getElementById("ag-resign").disabled = true;
  }

  function appendChatMessage(data) {
    if (!data || !data.message) return;

    if (chatMessages.some((item) => String(item.id) === String(data.id))) {
      return;
    }

    chatMessages.push(data);

    const list = document.getElementById("ag-chat-list");
    if (!list) return;

    const message = document.createElement("div");
    message.className = "ag-chat-message";

    const name = document.createElement("div");
    name.className = "ag-chat-name";
    name.textContent = data.displayName || data.username || "بازیکن";

    const text = document.createElement("div");
    text.textContent = data.message;

    message.append(name, text);
    list.appendChild(message);
    list.scrollTop = list.scrollHeight;
  }

  async function loadChatHistory() {
    const response = await emitWithAck("chat:history", { roomCode });

    if (response.success && Array.isArray(response.messages)) {
      chatMessages = [];
      document.getElementById("ag-chat-list").innerHTML = "";

      response.messages.forEach(appendChatMessage);
    }
  }

  async function sendChat(event) {
    event.preventDefault();

    const input = document.getElementById("ag-chat-input");
    const message = input.value.trim();

    if (!message) return;

    const response = await emitWithAck("chat:send", {
      roomCode,
      message
    });

    if (!response.success) {
      showError(response.message || "ارسال پیام انجام نشد.");
      return;
    }

    // پیام را برای فرستنده هم نمایش بده؛ پیام حریف از رویداد chat:message می‌آید.
    if (response.message) {
      appendChatMessage(response.message);
    }

    input.value = "";
  }
    function setVoiceStatus(message) {
    const element = document.getElementById("ag-voice-status");
    if (element) element.textContent = message;
  }

  async function getMicrophone() {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error("مرورگر از دسترسی میکروفون پشتیبانی نمی‌کند.");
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
      iceServers: [
        { urls: "stun:stun.l.google.com:19302" }
      ]
    });

    if (localStream) {
      localStream.getTracks().forEach((track) => {
        peer.addTrack(track, localStream);
      });
    }

    peer.onicecandidate = (event) => {
      if (event.candidate) {
        socket.emit("voice:signal", {
          target: targetSocketId,
          signal: {
            candidate: event.candidate
          }
        });
      }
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
      audio.play().catch(() => {});
    };

    peer.onconnectionstatechange = () => {
      if (peer.connectionState === "failed" ||
          peer.connectionState === "closed") {
        closePeer(targetSocketId);
      }
    };

    peers.set(targetSocketId, peer);
    return peer;
  }

  async function sendOffer(targetSocketId) {
    const peer = createPeerConnection(targetSocketId);
    const offer = await peer.createOffer();

    await peer.setLocalDescription(offer);

    socket.emit("voice:signal", {
      target: targetSocketId,
      signal: { description: peer.localDescription }
    });
  }

  async function handleVoiceSignal(data) {
    if (!data?.from || !data.signal) return;

    try {
      const peer = createPeerConnection(data.from);
      const signal = data.signal;

      if (signal.description) {
        await peer.setRemoteDescription(signal.description);

        if (signal.description.type === "offer") {
          const answer = await peer.createAnswer();
          await peer.setLocalDescription(answer);

          socket.emit("voice:signal", {
            target: data.from,
            signal: { description: peer.localDescription }
          });
        }
      }

      if (signal.candidate) {
        await peer.addIceCandidate(signal.candidate);
      }
    } catch (error) {
      console.error("Voice signal error:", error);
    }
  }

  async function joinVoice() {
    try {
      if (!localStream) {
        localStream = await getMicrophone();
      }

      localStream.getAudioTracks().forEach((track) => {
        track.enabled = true;
      });

      const response = await emitWithAck("voice:join", { roomCode });

      if (!response.success) {
        throw new Error(response.message || "ورود به گفت‌وگوی صوتی ناموفق بود.");
      }

      voiceJoined = true;
      microphoneEnabled = true;

      document.getElementById("ag-mic").textContent = "خاموش کردن میکروفون";
      setVoiceStatus("میکروفون روشن است.");

      for (const participant of response.participants || []) {
        if (participant.socketId) {
          await sendOffer(participant.socketId);
        }
      }
    } catch (error) {
      if (localStream) {
        localStream.getTracks().forEach((track) => track.stop());
        localStream = null;
      }

      setVoiceStatus(error.message || "فعال‌سازی میکروفون ناموفق بود.");
    }
  }

  async function leaveVoice() {
    if (socket && voiceJoined) {
      await emitWithAck("voice:leave", {});
    }

    peers.forEach((peer) => peer.close());
    peers.clear();

    audioElements.forEach((audio) => {
      audio.srcObject = null;
      audio.remove();
    });
    audioElements.clear();

    if (localStream) {
      localStream.getTracks().forEach((track) => track.stop());
      localStream = null;
    }

    voiceJoined = false;
    microphoneEnabled = false;

    const button = document.getElementById("ag-mic");
    if (button) button.textContent = "روشن کردن میکروفون";

    setVoiceStatus("گفت‌وگوی صوتی خاموش است.");
  }

  function closePeer(socketId) {
    const peer = peers.get(socketId);

    if (peer) {
      peer.close();
      peers.delete(socketId);
    }

    const audio = audioElements.get(socketId);

    if (audio) {
      audio.srcObject = null;
      audio.remove();
      audioElements.delete(socketId);
    }
  }

  async function toggleMicrophone() {
    if (!voiceJoined) {
      await joinVoice();
      return;
    }

    microphoneEnabled = !microphoneEnabled;

    localStream?.getAudioTracks().forEach((track) => {
      track.enabled = microphoneEnabled;
    });

    await emitWithAck("voice:mute", {
      muted: !microphoneEnabled
    });

    document.getElementById("ag-mic").textContent =
      microphoneEnabled ? "خاموش کردن میکروفون" : "روشن کردن میکروفون";

    setVoiceStatus(
      microphoneEnabled ? "میکروفون روشن است." : "میکروفون خاموش است."
    );
  }

  function setupSocketEvents() {
    socket.on("game:updated", (data) => {
      updateGame(data.game);
    });

    socket.on("game:finished", finishGame);

    socket.on("game:draw-offered", async () => {
      const accept = window.confirm("حریف پیشنهاد مساوی داده است. قبول می‌کنی؟");

      const response = await emitWithAck("game:respond-draw", {
        roomCode,
        accept
      });

      if (!response.success) showError(response.message);
    });

    socket.on("game:draw-declined", () => {
      showError("حریف پیشنهاد مساوی را رد کرد.");
    });

    socket.on("game:player-connected", () => {
      showError("حریف به بازی متصل شد.");
    });

    socket.on("game:player-disconnected", () => {
      showError("اتصال حریف قطع شد.");
    });

    socket.on("chat:message", appendChatMessage);

    socket.on("chat:history", (data) => {
      if (Array.isArray(data.messages)) {
        chatMessages = [];
        document.getElementById("ag-chat-list").innerHTML = "";
        data.messages.forEach(appendChatMessage);
      }
    });

    socket.on("voice:signal", handleVoiceSignal);

    socket.on("voice:participant-joined", () => {
      setVoiceStatus("بازیکن دیگری وارد گفت‌وگوی صوتی شد.");
    });

    socket.on("voice:participant-left", () => {
      setVoiceStatus("یکی از بازیکنان از گفت‌وگوی صوتی خارج شد.");
    });

    socket.on("voice:mute-changed", (data) => {
      if (data.userId !== undefined) {
        setVoiceStatus(
          data.muted
            ? "میکروفون یکی از بازیکنان خاموش شد."
            : "میکروفون یکی از بازیکنان روشن شد."
        );
      }
    });
  }

  async function startGame() {
    if (typeof window.io !== "function") {
      showError("کتابخانه اتصال به سرور بارگذاری نشده است.");
      return;
    }

    socket = window.io();
    setupSocketEvents();

    socket.on("connect", async () => {
      const response = await emitWithAck("game:join", { roomCode });

      if (!response.success) {
        showError(response.message || "ورود به بازی انجام نشد.");
        return;
      }

      playerColor = response.color;
      updateGame(response.game);

      document.getElementById("ag-my-color").textContent =
        playerColor === "white" ? "مهره سفید" : "مهره سیاه";

      document.getElementById("ag-opponent-color").textContent =
        playerColor === "white" ? "مهره سیاه" : "مهره سفید";

      loadChatHistory();
    });

    socket.on("connect_error", () => {
      showError("اتصال به سرور برقرار نشد. صفحه را دوباره بارگذاری کن.");
    });

    socket.on("disconnect", () => {
      showError("اتصال به سرور قطع شد. در حال تلاش برای اتصال مجدد...");
    });
  }

  createScreen();
  startGame();

  window.addEventListener("beforeunload", () => {
    if (socket && voiceJoined) {
      socket.emit("voice:leave");
    }

    if (localStream) {
      localStream.getTracks().forEach((track) => track.stop());
    }

    peers.forEach((peer) => peer.close());
  });
})();
