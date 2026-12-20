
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
    joiningInvitation: false
  };

  async function apiRequest(path, options = {}) {
    const response = await fetch(`${API}${path}`, {
      credentials: "same-origin",
      ...options,
      headers: {
        "Content-Type": "application/json",
        ...(options.headers || {})
      }
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(
        data.message || data.error || "درخواست ناموفق بود."
      );
    }

    return data;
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
  }

  function closeModal(modal) {
    if (!modal) return;

    modal.classList.remove("active");
    modal.classList.add("hidden");
    modal.setAttribute("aria-hidden", "true");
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

    if (room.status === "playing") {
      button.textContent = "تماشای بازی";
      button.addEventListener("click", () => {
        window.location.assign(
          `/?room=${encodeURIComponent(code)}&spectate=1`
        );
      });
    } else {
      button.textContent = "ورود به اتاق";
      button.addEventListener("click", () => joinRoom(code));
    }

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
      container.textContent = error.message;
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
        window.showToast(
          "برای ورود به اتاق ابتدا وارد حساب کاربری شو.",
          "info"
        );

        window.AtomicAuth?.openAuthModal("login");
      }
    } catch (error) {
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
        item.className = "leaderboard-item";

        const rank = document.createElement("span");
        rank.className = "leaderboard-rank";
        rank.textContent = `#${index + 1}`;

        const name = document.createElement("span");
        name.className = "leaderboard-name";
        name.textContent =
          user.display_name || user.username || "بازیکن";

        const rating = document.createElement("span");
        rating.className = "leaderboard-rating";
        rating.textContent = `${user.rating ?? 1200} امتیاز`;

        item.append(rank, name, rating);
        container.appendChild(item);
      });

    } catch {
      container.textContent =
        "جدول رتبه‌بندی هنوز در سرور فعال نشده است.";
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

    function showSection(target, updateUrl = true) {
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

      $(".main-nav .nav-link").forEach((item) => {
        item.classList.toggle(
          "active",
          item.getAttribute("href") === (target === "home" ? "#home" : `#${target}`)
        );
      });

      // Keep each app section addressable and make browser Back/Forward work.
      const nextHash = target === "home" ? "" : `#${target}`;
      if (updateUrl && window.location.hash !== nextHash) {
        window.history.pushState({ section: target }, "", nextHash || window.location.pathname);
      }

      window.scrollTo({ top: 0, behavior: "smooth" });
      window.dispatchEvent(new CustomEvent("atomic:section-changed", {
        detail: { section: target }
      }));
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

    // Restore direct links and browser history while keeping one section visible.
    window.addEventListener("popstate", () => {
      showSection(window.location.hash.slice(1) || "home", false);
    });
    window.addEventListener("hashchange", () => {
      showSection(window.location.hash.slice(1) || "home", false);
    });

    const initialSection = window.location.hash.slice(1) || "home";
    showSection(initialSection);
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

    $("#refresh-rooms-button")?.addEventListener(
      "click",
      loadPublicRooms
    );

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
        loadLeaderboard()
      ]);
    });
  }

  async function initialize() {
    setupAuthListener();
    setupSectionNavigation();

    const url = new URL(window.location.href);

    if (url.searchParams.has("room")) {
      // A watch URL must never consume a vacant player seat.
      if (url.searchParams.get("spectate") === "1") return;
      await handleInvitation();
      return;
    }

    setupEvents();
    setupJoinRoom();

    await loadCurrentUser();

    await Promise.all([
      loadPublicRooms(),
      loadLeaderboard()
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
