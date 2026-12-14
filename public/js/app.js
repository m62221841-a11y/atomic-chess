"use strict";

(() => {
  const API = "/api";
  const $ = (selector, parent = document) => parent.querySelector(selector);
  const $$ = (selector, parent = document) =>
    [...parent.querySelectorAll(selector)];

  const state = {
    rooms: [],
    currentUser: null,
    loadingRooms: false
  };

  // -----------------------------
  // API
  // -----------------------------

  async function apiRequest(path, options = {}) {
    const response = await fetch(`${API}${path}`, {
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        ...(options.headers || {})
      },
      ...options
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(data.message || data.error || "درخواست ناموفق بود");
    }

    return data;
  }

  // -----------------------------
  // Notifications
  // -----------------------------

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

  // -----------------------------
  // Modal management
  // -----------------------------

  function openModal(modal) {
    if (!modal) return;
    modal.classList.add("active");
    modal.setAttribute("aria-hidden", "false");
  }

  function closeModal(modal) {
    if (!modal) return;
    modal.classList.remove("active");
    modal.setAttribute("aria-hidden", "true");
  }

  function closeAllModals() {
    $$(".modal").forEach(closeModal);
  }

  document.addEventListener("click", (event) => {
    const openButton = event.target.closest("[data-open-modal]");
    const closeButton = event.target.closest("[data-close-modal]");

    if (openButton) {
      const modalId = openButton.dataset.openModal;
      openModal(document.getElementById(modalId));
    }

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

  // -----------------------------
  // Room helpers
  // -----------------------------

  function getRoomCode(room) {
    return room.room_code || room.code || "";
  }

  function getRoomPlayers(room) {
    if (typeof room.players === "number") return room.players;

    let count = 0;
    if (room.white_player_id) count++;
    if (room.black_player_id) count++;

    return count;
  }

  function roomStatusText(room) {
    const status = room.status || "waiting";

    if (status === "playing") return "در حال بازی";
    if (status === "finished") return "پایان‌یافته";

    return "منتظر بازیکن";
  }

  function createRoomCard(room) {
    const card = document.createElement("article");
    card.className = "room-card";

    const code = getRoomCode(room);
    const players = getRoomPlayers(room);
    const status = roomStatusText(room);

    const title = document.createElement("h3");
    title.textContent = `اتاق ${code}`;

    const details = document.createElement("p");
    details.textContent = `${players}/2 بازیکن · ${status}`;

    const button = document.createElement("button");
    button.className = "btn btn-primary";
    button.textContent = "ورود به اتاق";
    button.type = "button";
    button.addEventListener("click", () => joinRoom(code));

    card.append(title, details, button);
    return card;
  }

  // -----------------------------
  // Load public rooms
  // -----------------------------

  async function loadPublicRooms() {
    const container =
      $("#public-rooms-list") ||
      $("#rooms-list") ||
      $("#public-rooms");

    if (!container || state.loadingRooms) return;

    state.loadingRooms = true;
    container.innerHTML = "<p>در حال دریافت اتاق‌ها...</p>";

    try {
      const data = await apiRequest("/rooms/public");

      state.rooms = Array.isArray(data)
        ? data
        : data.rooms || [];

      container.innerHTML = "";

      if (state.rooms.length === 0) {
        container.textContent = "هنوز اتاق عمومی‌ای ساخته نشده است";
        return;
      }

      state.rooms.forEach((room) => {
        container.appendChild(createRoomCard(room));
      });
    } catch (error) {
      container.textContent = "دریافت اتاق‌ها با خطا مواجه شد";
      console.error("Rooms error:", error);
    } finally {
      state.loadingRooms = false;
    }
  }

  // -----------------------------
  // Create room
  // -----------------------------

  async function createRoom() {
    const button =
      $("#create-room-submit") ||
      $("#create-room-form button[type='submit']");

    const form = $("#create-room-form");

    if (!form) {
      window.showToast("فرم ساخت اتاق پیدا نشد", "error");
      return;
    }

    const formData = new FormData(form);

    const settings = {
      visibility:
        formData.get("visibility") ||
        formData.get("roomVisibility") ||
        "private",

      timeControl:
        formData.get("timeControl") ||
        "10+0"
    };

    try {
      if (button) button.disabled = true;

      const result = await apiRequest("/rooms", {
        method: "POST",
        body: JSON.stringify(settings)
      });

      const room = result.room || result;
      const code = getRoomCode(room);

      if (!code) {
        throw new Error("کد اتاق از سرور دریافت نشد");
      }

      window.showToast("اتاق با موفقیت ساخته شد", "success");

      const inviteLink =
        room.inviteLink ||
        room.invite_link ||
        `${window.location.origin}/?room=${encodeURIComponent(code)}`;

      closeAllModals();

      window.location.href = `/game.html?room=${encodeURIComponent(code)}`;
    } catch (error) {
      window.showToast(error.message, "error");
    } finally {
      if (button) button.disabled = false;
    }
  }

  // -----------------------------
  // Join room
  // -----------------------------

  async function joinRoom(code) {
    if (!code) {
      window.showToast("کد اتاق معتبر نیست", "error");
      return;
    }

    try {
      await apiRequest(`/rooms/${encodeURIComponent(code)}/join`, {
        method: "POST"
      });

      window.location.href =
        `/game.html?room=${encodeURIComponent(code)}`;
    } catch (error) {
      window.showToast(error.message, "error");
    }
  }

  // -----------------------------
  // Join by room code
  // -----------------------------

  function setupJoinRoom() {
    const form =
      $("#join-room-form") ||
      $("#room-code-form");

    if (form) {
      form.addEventListener("submit", (event) => {
        event.preventDefault();

        const input =
          $("#room-code") ||
          $("#room-code-input") ||
          $("input[name='roomCode']", form);

        if (!input) return;

        joinRoom(input.value.trim());
      });
    }

    const url = new URL(window.location.href);
    const inviteCode = url.searchParams.get("room");

    if (inviteCode) {
      const input =
        $("#room-code") ||
        $("#room-code-input");

      if (input) input.value = inviteCode;
    }
  }

  // -----------------------------
  // Leaderboard
  // -----------------------------

  async function loadLeaderboard() {
    const container =
      $("#leaderboard-list") ||
      $("#leaderboard");

    if (!container) return;

    try {
      const data = await apiRequest("/users/leaderboard");
      const users = Array.isArray(data)
        ? data
        : data.users || [];

      container.innerHTML = "";

      if (users.length === 0) {
        container.textContent = "هنوز بازیکنی در جدول امتیازات نیست";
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
        rating.textContent = `${user.rating || 1000} امتیاز`;

        item.append(rank, name, rating);
        container.appendChild(item);
      });
    } catch (error) {
      console.error("Leaderboard error:", error);
      container.textContent = "جدول امتیازات فعلاً در دسترس نیست";
    }
  }

  // -----------------------------
  // Copy invite link
  // -----------------------------

  async function copyInviteLink(code) {
    const link =
      `${window.location.origin}/?room=${encodeURIComponent(code)}`;

    try {
      await navigator.clipboard.writeText(link);
      window.showToast("لینک دعوت کپی شد", "success");
    } catch {
      window.showToast("کپی لینک انجام نشد", "error");
    }
  }

  // -----------------------------
  // Buttons and events
  // -----------------------------

  function setupEvents() {
    const createButton =
      $("#create-room-button") ||
      $("#create-room-btn");

    if (createButton) {
      createButton.addEventListener("click", () => {
        openModal(
          $("#create-room-modal") ||
          $("#create-modal")
        );
      });
    }

    const createForm = $("#create-room-form");

    if (createForm) {
      createForm.addEventListener("submit", (event) => {
        event.preventDefault();
        createRoom();
      });
    }

    const refreshButton = $("#refresh-rooms");

    if (refreshButton) {
      refreshButton.addEventListener("click", loadPublicRooms);
    }

    $$("[data-copy-room]").forEach((button) => {
      button.addEventListener("click", () => {
        copyInviteLink(button.dataset.copyRoom);
      });
    });
  }

  // -----------------------------
  // Initialize
  // -----------------------------

  async function initialize() {
    setupEvents();
    setupJoinRoom();

    loadPublicRooms();
    loadLeaderboard();

    if (window.AtomicAuth && window.AtomicAuth.init) {
      await window.AtomicAuth.init();
    }

    console.log("Atomic Chess application initialized");
  }

  document.addEventListener("DOMContentLoaded", initialize);

  // Public functions for other scripts
  window.AtomicApp = {
    loadPublicRooms,
    loadLeaderboard,
    joinRoom,
    createRoom,
    openModal,
    closeModal,
    copyInviteLink
  };
})();
