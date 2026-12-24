
(() => {
  "use strict";

  const API = "/api";

  const $ = (selector, parent = document) =>
    parent.querySelector(selector);

  const $$ = (selector, parent = document) =>
    [...parent.querySelectorAll(selector)];

  const state = {
    rooms: [],
    currentUser: null,
    loadingRooms: false,
    pendingInvitationCode: null,
    joiningInvitation: false,
    activeProfileUsername: null,
    profileSocialStatus: null
  };

  async function apiRequest(path, options = {}) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    let response;
    try {
      response = await fetch(`${API}${path}`, {
        credentials: "same-origin",
        ...options,
        signal: controller.signal,
        headers: {
          "Content-Type": "application/json",
          ...(options.headers || {})
        }
      });
    } catch (error) {
      if (error.name === "AbortError") {
        throw new Error("پاسخ سرور بیش از ۱۲ ثانیه طول کشید. دوباره تلاش کن.");
      }
      throw error;
    } finally {
      clearTimeout(timeout);
    }

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(
        data.message || data.error || "درخواست ناموفق بود."
      );
    }

    return data;
  }

  function showRetry(container, message, retry) {
    container.replaceChildren();
    const text = document.createElement("p");
    text.textContent = message;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "button button-secondary";
    button.textContent = "تلاش دوباره";
    button.addEventListener("click", retry, { once: true });
    container.append(text, button);
  }

  window.showToast = function (message, type = "info") {
    const container = $("#toast-container");

    if (!container) {
      console.log(message);
      return;
    }

    const toast = document.createElement("div");
    toast.className = `toast toast-${type}`;
    toast.textContent = message;

    container.appendChild(toast);

    setTimeout(() => {
      toast.classList.add("toast-hide");
      setTimeout(() => toast.remove(), 300);
    }, 3500);
  };

  function openModal(modal) {
    if (!modal) return;

    modal.classList.remove("hidden");
    modal.classList.add("active");
    modal.setAttribute("aria-hidden", "false");
    document.body.classList.add("modal-open");
  }

  function closeModal(modal) {
    if (!modal) return;

    modal.classList.remove("active");
    modal.classList.add("hidden");
    modal.setAttribute("aria-hidden", "true");
    if (!document.querySelector(".modal.active")) {
      document.body.classList.remove("modal-open");
    }
  }

  function closeAllModals() {
    $$(".modal").forEach(closeModal);
  }

  document.addEventListener("click", (event) => {
    const closeButton = event.target.closest("[data-close-modal]");

    if (closeButton) {
      closeModal(closeButton.closest(".modal"));
    }

    if (event.target.classList.contains("modal")) {
      closeModal(event.target);
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      closeAllModals();
    }
  });

  async function loadCurrentUser() {
    if (window.AtomicAuth?.loadCurrentUser) {
      state.currentUser =
        await window.AtomicAuth.loadCurrentUser();

      return state.currentUser;
    }

    return null;
  }

  function requireLogin() {
    if (window.AtomicAuth?.isLoggedIn) {
      return true;
    }

    window.showToast(
      "برای ادامه ابتدا وارد حساب کاربری شو.",
      "error"
    );

    window.AtomicAuth?.openAuthModal("login");

    return false;
  }

  function getRoomCode(room) {
    return String(room?.room_code || room?.code || "")
      .trim()
      .toUpperCase();
  }

  function getRoomPlayers(room) {
    let count = 0;

    if (room?.white_player_id || room?.owner_username) {
      count++;
    }

    if (room?.black_player_id) {
      count++;
    }

    return count;
  }

  function roomStatusText(room) {
    if (room.status === "playing") return "در حال بازی";
    if (room.status === "finished") return "پایان‌یافته";

    return "منتظر بازیکن";
  }

  function createRoomCard(room) {
    const card = document.createElement("article");
    card.className = "room-card";

    const code = getRoomCode(room);

    const title = document.createElement("h3");
    title.textContent = `اتاق ${code}`;

    const details = document.createElement("p");
    details.textContent =
      `${getRoomPlayers(room)}/2 بازیکن · ` +
      `${roomStatusText(room)} · ` +
      `${room.time_control || "10+0"}`;

    const button = document.createElement("button");
    button.type = "button";
    button.className = "button button-primary";
    button.textContent = "ورود به اتاق";

    button.addEventListener("click", () => joinRoom(code));

    card.append(title, details, button);

    return card;
  }

  async function loadPublicRooms() {
    const container = $("#public-rooms");

    if (!container || state.loadingRooms) return;

    if (!window.AtomicAuth?.isLoggedIn) {
      state.rooms = [];
      container.textContent =
        "برای مشاهده اتاق‌های عمومی ابتدا وارد حساب شو.";
      return;
    }

    state.loadingRooms = true;
    container.textContent = "در حال دریافت اتاق‌ها...";

    try {
      const data = await apiRequest("/rooms/public");

      state.rooms = Array.isArray(data.rooms)
        ? data.rooms
        : [];

      container.innerHTML = "";

      if (state.rooms.length === 0) {
        container.textContent =
          "هنوز اتاق عمومی‌ای ساخته نشده است.";
        return;
      }

      state.rooms.forEach((room) => {
        container.appendChild(createRoomCard(room));
      });

    } catch (error) {
      showRetry(container, error.message || "دریافت اتاق‌های عمومی ناموفق بود.", loadPublicRooms);
    } finally {
      state.loadingRooms = false;
    }
  }

  async function copyTextToClipboard(value) {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
        return true;
      }
    } catch {
      // Continue with the selection-based fallback for mobile and insecure contexts.
    }

    const field = document.createElement("textarea");
    field.value = value;
    field.setAttribute("readonly", "");
    field.style.position = "fixed";
    field.style.left = "0";
    field.style.top = "0";
    field.style.width = "2px";
    field.style.height = "2px";
    field.style.padding = "0";
    field.style.border = "0";
    field.style.opacity = "0.01";
    document.body.appendChild(field);

    let copied = false;
    try {
      field.focus();
      field.select();
      field.setSelectionRange(0, field.value.length);
      copied = document.execCommand("copy");
    } catch {
      copied = false;
    } finally {
      field.remove();
    }
    return copied;
  }

  async function createRoom() {
    if (!requireLogin()) return;

    const form = $("#create-room-form");
    if (!form) return;

    const button = $("button[type='submit']", form);
    const formData = new FormData(form);

    const settings = {
      visibility: formData.get("visibility") || "private",
      timeControl: formData.get("timeControl") || "10+0"
    };

    try {
      if (button) button.disabled = true;

      const result = await apiRequest("/rooms", {
        method: "POST",
        body: JSON.stringify(settings)
      });

      const code = getRoomCode(result.room);

      if (!code) {
        throw new Error("کد اتاق از سرور دریافت نشد.");
      }

      const inviteLink = new URL(
        result.inviteLink || `/?room=${encodeURIComponent(code)}`,
        window.location.origin
      ).toString();

      await copyTextToClipboard(inviteLink);

      closeAllModals();

      window.location.href =
        `/?room=${encodeURIComponent(code)}&joined=1`;

    } catch (error) {
      window.showToast(error.message, "error");
    } finally {
      if (button) button.disabled = false;
    }
  }

  async function joinRoom(code) {
    if (!requireLogin()) return;

    code = String(code || "").trim().toUpperCase();

    if (!/^[A-F0-9]{6,8}$/.test(code)) {
      window.showToast("کد اتاق معتبر نیست.", "error");
      return;
    }

    try {
      await apiRequest(
        `/rooms/${encodeURIComponent(code)}/join`,
        { method: "POST" }
      );

      window.location.href =
        `/?room=${encodeURIComponent(code)}&joined=1`;

    } catch (error) {
      window.showToast(error.message, "error");
    }
  }

  function setupJoinRoom() {
    const input = $("#room-code-input");
    const button = $("#join-room-button");

    if (!input || !button) return;

    button.addEventListener("click", () => {
      joinRoom(input.value);
    });

    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        joinRoom(input.value);
      }
    });

    input.addEventListener("input", () => {
      input.value = input.value
        .toUpperCase()
        .replace(/[^A-F0-9]/g, "")
        .slice(0, 8);
    });
  }

  async function joinInvitationRoom() {
    const code = state.pendingInvitationCode;

    if (!code || state.joiningInvitation) return;

    if (!window.AtomicAuth?.isLoggedIn) {
      window.AtomicAuth?.openAuthModal("login");
      return;
    }

    state.joiningInvitation = true;

    try {
      await apiRequest(
        `/rooms/${encodeURIComponent(code)}/join`,
        { method: "POST" }
      );

      state.pendingInvitationCode = null;

      window.location.replace(
        `/?room=${encodeURIComponent(code)}&joined=1`
      );

    } catch (error) {
      state.joiningInvitation = false;
      document.documentElement.classList.remove("ac-room-route");
      window.showToast(error.message, "error");
    }
  }

  async function handleInvitation() {
    const url = new URL(window.location.href);
    const code = url.searchParams.get("room");
    const alreadyJoined = url.searchParams.get("joined") === "1";

    if (!code) return false;

    const normalizedCode = code.trim().toUpperCase();

    if (!/^[A-F0-9]{6,8}$/.test(normalizedCode)) {
      document.documentElement.classList.remove("ac-room-route");
      window.showToast("لینک دعوت معتبر نیست.", "error");
      return true;
    }

    if (alreadyJoined) return true;

    state.pendingInvitationCode = normalizedCode;

    try {
      await loadCurrentUser();

      if (state.currentUser || window.AtomicAuth?.isLoggedIn) {
        await joinInvitationRoom();
      } else {
        document.documentElement.classList.remove("ac-room-route");
        window.showToast(
          "برای ورود به اتاق ابتدا وارد حساب کاربری شو.",
          "info"
        );

        window.AtomicAuth?.openAuthModal("login");
      }
    } catch (error) {
      document.documentElement.classList.remove("ac-room-route");
      window.showToast(error.message, "error");
    }

    return true;
  }

  async function loadLeaderboard() {
    const container = $("#leaderboard-list");
    if (!container) return;

    try {
      const data = await apiRequest("/users/leaderboard");
      const users = Array.isArray(data.users)
        ? data.users
        : [];

      container.innerHTML = "";

      if (users.length === 0) {
        container.textContent =
          "هنوز بازیکنی در جدول امتیازات نیست.";
        return;
      }

      users.forEach((user, index) => {
        const item = document.createElement("div");
        item.className = "leaderboard-row";

        const rank = document.createElement("span");
        rank.className = "leaderboard-rank";
        rank.textContent = `#${index + 1}`;

        const name = document.createElement("button");
        name.type = "button";
        name.className = "leaderboard-name leaderboard-profile-link";
        name.addEventListener("click", () => openPlayerProfile(user.username));
        name.textContent =
          user.display_name || user.username || "بازیکن";

        const rating = document.createElement("span");
        rating.className = "leaderboard-rating";
        rating.textContent = `${user.rating ?? 1200} امتیاز`;

        item.append(rank, name, rating);
        container.appendChild(item);
      });

    } catch (error) {
      showRetry(container, error.message || "دریافت جدول رتبه‌بندی ناموفق بود.", loadLeaderboard);
    }
  }

  async function loadLiveGames() {
    const container = $("#live-games-list");
    if (!container) return;
    if (!window.AtomicAuth?.isLoggedIn) {
      container.textContent = "برای تماشای مسابقات زنده، ابتدا وارد حساب کاربری شو.";
      return;
    }
    container.textContent = "در حال دریافت مسابقات زنده...";
    try {
      const data = await apiRequest("/rooms/live");
      const games = data.games || [];
      container.replaceChildren();
      if (!games.length) {
        container.textContent = "در حال حاضر مسابقهٔ عمومی زنده‌ای برای تماشا وجود ندارد.";
        return;
      }
      games.forEach(game => {
        const card = document.createElement("article");
        card.className = "tournament-card live-game-card";
        const title = document.createElement("h3");
        title.textContent = (game.white_display_name || game.white_username) + " در برابر " +
          (game.black_display_name || game.black_username);
        const meta = document.createElement("p");
        meta.className = "tournament-meta";
        meta.textContent = "زمان بازی: " + game.time_control +
          " · امتیازها: " + game.white_rating + " / " + game.black_rating;
        const watch = document.createElement("button");
        watch.type = "button";
        watch.className = "button button-primary";
        watch.textContent = "تماشای زنده";
        watch.addEventListener("click", () => {
          if (!requireLogin()) return;
          window.location.assign("/?room=" + encodeURIComponent(game.room_code) + "&joined=1&spectator=1");
        });
        card.append(title, meta, watch);
        container.append(card);
      });
    } catch (error) {
      showRetry(container, error.message || "دریافت مسابقات زنده ناموفق بود.", loadLiveGames);
    }
  }

  function setProfileAvatar(user) {
    const avatar = $("#profile-avatar");
    if (!avatar) return;
    avatar.textContent = user.avatar_url ? "" : (user.display_name || user.username || "A").charAt(0).toUpperCase();
    avatar.style.backgroundImage = user.avatar_url ? "url(\"" + user.avatar_url.replace(/['()\\\\]/g, "") + "\")" : "";
    avatar.style.backgroundSize = "cover";
    avatar.style.backgroundPosition = "center";
  }

  function translateLabel(value) {
    return window.AtomicLanguage?.t?.(value) || value;
  }

  function renderProfileExperience(user) {
    const points = Math.max(0, Number(user.experience_points || 0));
    const level = Math.floor(points / 100) + 1;
    const progress = points % 100;
    const locale = window.AtomicLanguage?.get?.() === "en" ? "en-US" : "fa-IR";
    $("#profile-level").textContent = translateLabel("سطح ") + level.toLocaleString(locale);
    $("#profile-xp-total").textContent = points.toLocaleString(locale) + " " + translateLabel("امتیاز تجربه");
    $("#profile-xp-progress").style.width = progress + "%";
    $("#profile-xp-next").textContent = (100 - progress).toLocaleString(locale) + translateLabel(" XP تا سطح بعدی");
    $("#profile-xp-card .profile-xp-track")?.setAttribute("aria-valuenow", String(progress));
  }

  async function refreshProfileSocialActions(username = state.activeProfileUsername) {
    if (!username || !window.AtomicAuth?.isLoggedIn) return;
    try {
      const data = await apiRequest("/social/players/" + encodeURIComponent(username) + "/status");
      state.profileSocialStatus = data;
      const follow = $("#profile-follow-button");
      const block = $("#profile-block-button");
      const report = $("#profile-report-button");
      if (follow) {
        follow.textContent = translateLabel(data.following ? "لغو دنبال‌کردن" : "دنبال کردن");
        follow.disabled = data.blocked || data.blockedByThem;
      }
      if (block) {
        block.textContent = translateLabel(data.blocked ? "رفع مسدودی" : "مسدود کردن");
        block.disabled = data.blockedByThem;
      }
      if (report) report.disabled = data.blockedByThem;
      const locale = window.AtomicLanguage?.get?.() === "en" ? "en-US" : "fa-IR";
      $("#profile-follow-count").textContent =
        translateLabel("دنبال‌کنندگان: ") + Number(data.followers || 0).toLocaleString(locale) +
        " · " + translateLabel("دنبال‌شده‌ها: ") + Number(data.followingCount || 0).toLocaleString(locale);
    } catch (error) {
      window.showToast?.(translateLabel(error.message || "دریافت اطلاعات اجتماعی ناموفق بود."), "error");
    }
  }

  async function toggleProfileFollow() {
    const username = state.activeProfileUsername;
    if (!username || !requireLogin()) return;
    const currentlyFollowing = Boolean(state.profileSocialStatus?.following);
    try {
      await apiRequest("/social/players/" + encodeURIComponent(username) + "/follow", {
        method: currentlyFollowing ? "DELETE" : "POST"
      });
      await refreshProfileSocialActions(username);
    } catch (error) {
      window.showToast?.(translateLabel(error.message || "عملیات ناموفق بود."), "error");
    }
  }

  async function toggleProfileBlock() {
    const username = state.activeProfileUsername;
    if (!username || !requireLogin()) return;
    const blocked = Boolean(state.profileSocialStatus?.blocked);
    const question = translateLabel(blocked ? "مسدودسازی این بازیکن برداشته شود؟" : "آیا این بازیکن را مسدود می‌کنی؟");
    if (!window.confirm(question)) return;
    try {
      await apiRequest("/social/players/" + encodeURIComponent(username) + "/block", {
        method: blocked ? "DELETE" : "POST"
      });
      await refreshProfileSocialActions(username);
    } catch (error) {
      window.showToast?.(translateLabel(error.message || "عملیات ناموفق بود."), "error");
    }
  }

  async function reportProfilePlayer() {
    const username = state.activeProfileUsername;
    if (!username || !requireLogin()) return;
    const details = window.prompt(translateLabel("جزئیات گزارش را بنویس (اختیاری):"), "");
    if (details === null) return;
    try {
      const data = await apiRequest("/social/players/" + encodeURIComponent(username) + "/report", {
        method: "POST",
        body: { reason: $("#profile-report-reason")?.value || "other", details }
      });
      window.showToast?.(translateLabel(data.message || "گزارش ثبت شد و برای بررسی نگهداری می‌شود."), "success");
    } catch (error) {
      window.showToast?.(translateLabel(error.message || "ثبت گزارش ناموفق بود."), "error");
    }
  }

  async function openPlayerProfile(username) {
    if (!username) return;
    try {
      const own = window.AtomicAuth?.currentUser;
      const isOwn = Boolean(own && own.username.toLowerCase() === username.toLowerCase());
      const data = await apiRequest("/users/" + encodeURIComponent(username));
      const user = data.user;
      state.activeProfileUsername = user.username;
      renderProfileExperience(user);
      openModal($("#profile-modal"));

      $("#profile-display-name").textContent = user.display_name || user.username;
      $("#profile-username").textContent = "@" + user.username;
      $("#profile-rating").textContent = user.rating ?? 1200;
      $("#profile-games").textContent = user.games_played ?? 0;
      $("#profile-wins").textContent = user.games_won ?? 0;
      $("#profile-bio").textContent = user.bio || "هنوز معرفی‌ای ثبت نشده است.";
      setProfileAvatar(user);

      const editForm = $("#profile-edit-form");
      const preferenceSection = $("#profile-preferences-section");
      const logoutButton = $("#logout-button");
      const verifyNote = $("#email-verification-note");
      const resendButton = $("#resend-verification-button");
      const socialActions = $("#profile-social-actions");
      socialActions?.classList.toggle("hidden", isOwn || !own);
      [editForm, preferenceSection].forEach(node => node?.classList.toggle("hidden", !isOwn));
      logoutButton?.classList.toggle("hidden", !isOwn);
      if (!isOwn) {
        verifyNote?.classList.add("hidden");
        resendButton?.classList.add("hidden");
      }

      if (isOwn) {
        state.profileSocialStatus = null;
        $("#profile-edit-name").value = user.display_name || "";
        $("#profile-edit-bio").value = user.bio || "";
        $("#profile-edit-avatar").value = user.avatar_url || "";
      } else if (own) {
        await refreshProfileSocialActions(username);
      }

      const [gamesData, achievementsData] = await Promise.all([
        apiRequest("/users/" + encodeURIComponent(username) + "/games"),
        apiRequest("/users/" + encodeURIComponent(username) + "/achievements")
      ]);

      const achievementBox = $("#profile-achievements");
      achievementBox.replaceChildren();
      const achievements = achievementsData.achievements || [];
      const earned = achievements.filter(item => item.earned);
      if (!earned.length) {
        achievementBox.textContent = "هنوز مدالی دریافت نشده؛ با بازی کردن اولین دستاوردت را بگیر.";
      } else {
        earned.forEach(item => {
          const badge = document.createElement("div");
          badge.className = "profile-achievement";
          const icon = document.createElement("strong");
          icon.textContent = item.icon;
          const text = document.createElement("span");
          text.textContent = item.title;
          badge.append(icon, text);
          badge.title = item.description;
          achievementBox.append(badge);
        });
      }

      $("#profile-game-analysis")?.classList.add("hidden");
      $("#profile-game-analysis")?.replaceChildren();
      const historyBox = $("#profile-games-history");
      const history = gamesData.games || [];
      historyBox.replaceChildren();
      if (!history.length) {
        historyBox.textContent = "هنوز بازی پایان‌یافته‌ای ثبت نشده است.";
      } else {
        history.forEach(game => {
          const row = document.createElement("article");
          row.className = "profile-game-row";
          const opponent = document.createElement("strong");
          opponent.textContent = game.game_type === "bot"
            ? "مقابل " + (game.opponent_username || "Atomic Chess Bot")
            : "مقابل @" + (game.opponent_username || "بازیکن ناشناس");
          const result = document.createElement("span");
          const playerWon = (game.player_color === "white" && ["white_win", "1-0"].includes(game.result)) ||
            (game.player_color === "black" && ["black_win", "0-1"].includes(game.result));
          const draw = ["draw", "1/2-1/2"].includes(game.result);
          result.textContent = draw ? "مساوی" : playerWon ? "برد" : "باخت";
          result.className = draw ? "profile-result-draw" : playerWon ? "profile-result-win" : "profile-result-loss";
          const date = document.createElement("small");
          const activeLanguage = window.AtomicLanguage?.get?.() || "fa";
          date.textContent = game.ended_at
            ? new Date(game.ended_at).toLocaleDateString(activeLanguage === "en" ? "en-US" : "fa-IR")
            : "";
          const review = document.createElement("button");
          review.type = "button";
          review.className = "button button-outline";
          review.textContent = "تحلیل بازی";
          review.disabled = !game.pgn;
          review.addEventListener("click", async () => {
            const output = $("#profile-game-analysis");
            output.classList.remove("hidden");
            output.textContent = "در حال تحلیل آخرین حرکت‌ها با موتور شطرنج...";
            try {
              const annotations = await window.AtomicMoveAnalysis?.annotateRecentHistory(
                game.pgn, new Array(999).fill(null), 12
              );
              output.replaceChildren();
              const heading = document.createElement("strong");
              heading.textContent = "نتیجهٔ بررسی ۱۲ حرکت پایانی";
              output.append(heading);
              const labels = { "!!": "حرکت درخشان", "!": "حرکت خوب", "?": "اشتباه", "??": "اشتباه بزرگ", "": "بدون علامت ویژه" };
              if (!annotations || !annotations.length) {
                const msg = document.createElement("p");
                msg.textContent = "تحلیل برای این بازی در دسترس نبود.";
                output.append(msg);
              } else {
                annotations.forEach(item => {
                  const line = document.createElement("p");
                  line.textContent = "حرکت " + (item.index + 1) + ": " + (labels[item.annotation] || labels[""]);
                  output.append(line);
                });
              }
            } catch {
              output.textContent = "موتور تحلیل در دسترس نیست.";
            }
          });
          const copyPgn = document.createElement("button");
          copyPgn.type = "button";
          copyPgn.className = "button button-outline";
          copyPgn.textContent = "کپی PGN";
          copyPgn.disabled = !game.pgn;
          copyPgn.addEventListener("click", async () => {
            try {
              await navigator.clipboard.writeText(game.pgn);
              window.showToast("PGN بازی کپی شد.", "success");
            } catch {
              const field = document.createElement("textarea");
              field.value = game.pgn || "";
              field.style.position = "fixed";
              field.style.opacity = "0";
              document.body.appendChild(field);
              field.select();
              const copied = document.execCommand("copy");
              field.remove();
              window.showToast(copied ? "PGN بازی کپی شد." : "کپی PGN انجام نشد.", copied ? "success" : "error");
            }
          });
          row.append(opponent, result, date, review, copyPgn);
          historyBox.append(row);
        });
      }

      if (isOwn) await loadProfilePreferences();
      else $("#profile-game-analysis")?.classList.add("hidden");
    } catch (error) {
      window.showToast(error.message || "باز کردن پروفایل ناموفق بود.", "error");
    }
  }

  async function loadProfilePreferences() {
    try {
      const data = await apiRequest("/users/me/preferences");
      $("#profile-board-theme").value = data.preferences?.board_theme || "green";
      $("#profile-piece-style").value = data.preferences?.piece_style || "classic";
    } catch (error) {
      window.showToast(error.message || "دریافت تنظیمات ظاهری ناموفق بود.", "error");
    }
  }

  async function saveProfilePreferences() {
    try {
      const data = await apiRequest("/users/me/preferences", {
        method: "PUT",
        body: {
          boardTheme: $("#profile-board-theme").value,
          pieceStyle: $("#profile-piece-style").value
        }
      });
      window.showToast(data.message || "ظاهر ذخیره شد.", "success");
      document.body.dataset.acBoard = data.preferences.board_theme;
      document.body.dataset.acPieces = data.preferences.piece_style;
    } catch (error) {
      window.showToast(error.message || "ذخیره تنظیمات ناموفق بود.", "error");
    }
  }

  async function saveProfileEdits(event) {
    event.preventDefault();
    try {
      const data = await apiRequest("/users/me/profile", {
        method: "PUT",
        body: {
          displayName: $("#profile-edit-name").value,
          bio: $("#profile-edit-bio").value,
          avatarUrl: $("#profile-edit-avatar").value
        }
      });
      await window.AtomicAuth?.loadCurrentUser();
      await openPlayerProfile(data.user.username);
      window.showToast(data.message || "پروفایل ذخیره شد.", "success");
    } catch (error) {
      window.showToast(error.message || "ذخیره پروفایل ناموفق بود.", "error");
    }
  }

  async function quickPlay() {
    if (!requireLogin()) return;

    // Reveal the rooms section before trying to scroll to it; inactive
    // sections are hidden by the single-section navigation.
    const roomsNavigation = $('[data-section="rooms"]');
    if (roomsNavigation) {
      roomsNavigation.click();
    } else {
      $("#rooms")?.scrollIntoView({
        behavior: "smooth",
        block: "start"
      });
    }

    if (state.rooms.length === 0) {
      await loadPublicRooms();
    }

    if (state.rooms.length > 0) {
      joinRoom(getRoomCode(state.rooms[0]));
    } else {
      window.showToast(
        "فعلاً اتاق عمومی آماده‌ای وجود ندارد. می‌تونی اتاق بسازی.",
        "info"
      );
    }
  }

  function setupSectionNavigation() {
    const main = $("#home");
    const sidebar = $("#app-sidebar");
    if (!main || !sidebar) return;

    const sections = [
      ...main.querySelectorAll(":scope > section")
    ];

    function showSection(target) {
      const exists = target === "home" ||
        sections.some((section) => section.id === target);
      if (!exists) return;

      sections.forEach((section) => {
        section.hidden = target === "home"
          ? !section.matches(".hero-section, .quick-actions-section")
          : section.id !== target;
      });

      sidebar.querySelectorAll(".sidebar-link").forEach((item) => {
        item.classList.toggle("active", item.dataset.section === target);
      });

      $$(".main-nav .nav-link").forEach((item) => {
        item.classList.toggle(
          "active",
          item.getAttribute("href") === (target === "home" ? "#home" : `#${target}`)
        );
      });

      window.scrollTo({ top: 0, behavior: "smooth" });
    }

    sidebar.addEventListener("click", (event) => {
      const button = event.target.closest("[data-section]");
      if (!button) return;
      showSection(button.dataset.section);
    });

    $$(".main-nav .nav-link").forEach((link) => {
      link.addEventListener("click", (event) => {
        const target = link.getAttribute("href")?.slice(1);
        if (!target) return;
        event.preventDefault();
        showSection(target);
      });
    });

    // Start on the home view instead of rendering every section as one
    // long page before the visitor touches the navigation.
    showSection("home");
  }

  function setupEvents() {
    [
      $("#create-room-button"),
      $("#create-room-card")
    ].forEach((button) => {
      button?.addEventListener("click", () => {
        if (!requireLogin()) return;
        openModal($("#create-room-modal"));
      });
    });

    $("#create-room-form")?.addEventListener(
      "submit",
      (event) => {
        event.preventDefault();
        createRoom();
      }
    );

    $("#refresh-rooms-button")?.addEventListener("click", loadPublicRooms);
    $("#refresh-live-games")?.addEventListener("click", loadLiveGames);
    $("#profile-edit-form")?.addEventListener("submit", saveProfileEdits);
    $("#save-profile-preferences")?.addEventListener("click", saveProfilePreferences);
    $("#profile-follow-button")?.addEventListener("click", toggleProfileFollow);
    $("#profile-block-button")?.addEventListener("click", toggleProfileBlock);
    $("#profile-report-button")?.addEventListener("click", reportProfilePlayer);

    window.addEventListener("atomic:open-profile", event => {
      const username = event.detail?.username || event.detail?.user?.username;
      if (username) openPlayerProfile(username);
    });

    $("#quick-play-button")?.addEventListener(
      "click",
      quickPlay
    );

    $("#quick-play-card")?.addEventListener(
      "click",
      quickPlay
    );
  }

  function setupAuthListener() {
    // auth.js رویداد را روی window ارسال می‌کند.
    window.addEventListener("atomic:auth-changed", async (event) => {
      state.currentUser = event.detail?.user || null;

      if (state.pendingInvitationCode && state.currentUser) {
        await joinInvitationRoom();
        return;
      }

      await Promise.all([
        loadPublicRooms(),
        loadLeaderboard(),
        loadLiveGames()
      ]);
    });
  }

  async function initialize() {
    setupAuthListener();
    setupSectionNavigation();

    const url = new URL(window.location.href);

    if (url.searchParams.has("room")) {
      await handleInvitation();
      return;
    }

    setupEvents();
    setupJoinRoom();

    await loadCurrentUser();

    await Promise.all([
      loadPublicRooms(),
      loadLeaderboard(),
      loadLiveGames()
    ]);

    console.log("Atomic Chess initialized.");
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initialize);
  } else {
    initialize();
  }

  window.AtomicApp = {
    loadPublicRooms,
    loadLeaderboard,
    joinRoom,
    createRoom,
    openModal,
    closeModal,
    closeAllModals
  };
})();
