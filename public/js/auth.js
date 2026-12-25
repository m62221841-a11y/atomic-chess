
(() => {
  "use strict";

  const API = "/api/auth";

  const state = {
    currentUser: null,
    isLoggedIn: false,
    mode: "login",
    submitting: false,
    currentUserRequest: null
  };

  const $ = (id) => document.getElementById(id);

  async function apiRequest(path, options = {}) {
    const response = await fetch(`${API}${path}`, {
      method: options.method || "GET",
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        ...(options.headers || {})
      },
      body: options.body
        ? JSON.stringify(options.body)
        : undefined
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(
        data.message || data.error || "درخواست ناموفق بود"
      );
    }

    return data;
  }

  function notify(message, type = "info") {
    if (typeof window.showToast === "function") {
      window.showToast(message, type);
    } else {
      console.log(`[${type}] ${message}`);
    }
  }

  function setVisible(element, visible) {
    if (!element) return;
    element.classList.toggle("hidden", !visible);
  }

  function closeAuthModal() {
    const modal = $("auth-modal");
    if (!modal) return;

    modal.classList.remove("active");
    modal.classList.add("hidden");
    modal.setAttribute("aria-hidden", "true");
  }

  function openAuthModal(mode = "login") {
    state.mode = mode === "register" ? "register" : "login";

    const modal = $("auth-modal");

    if ($("auth-title")) {
      $("auth-title").textContent =
        state.mode === "login"
          ? "ورود به حساب"
          : "ساخت حساب کاربری";
    }

    if ($("auth-description")) {
      $("auth-description").textContent =
        state.mode === "login"
          ? "برای ادامه وارد حساب خود شوید"
          : "اطلاعات خود را برای ساخت حساب وارد کنید";
    }

    if ($("auth-submit-button")) {
      $("auth-submit-button").textContent =
        state.mode === "login" ? "ورود" : "ثبت‌نام";
    }

    if ($("auth-switch-text")) {
      $("auth-switch-text").textContent =
        state.mode === "login"
          ? "حساب کاربری ندارید؟"
          : "قبلاً حساب ساخته‌اید؟";
    }

    if ($("auth-switch-button")) {
      $("auth-switch-button").textContent =
        state.mode === "login" ? "ثبت‌نام" : "ورود";
    }

    setVisible(
      $("register-fields"),
      state.mode === "register"
    );

    setVisible(
      $("register-email-field"),
      state.mode === "register"
    );

    if (modal) {
      modal.classList.remove("hidden");
      modal.classList.add("active");
      modal.setAttribute("aria-hidden", "false");
    }
  }

  function renderProfile(user) {
    if (!user) return;

    const displayName = $("profile-display-name");
    const username = $("profile-username");
    const avatar = $("profile-avatar");
    const rating = $("profile-rating");
    const games = $("profile-games");
    const wins = $("profile-wins");

    if (displayName) {
      displayName.textContent =
        user.display_name || user.username || "بازیکن";
    }

    if (username) {
      username.textContent = `@${user.username || ""}`;
    }

    if (avatar) {
      avatar.textContent = (
        user.display_name || user.username || "A"
      ).charAt(0).toUpperCase();
    }

    if (rating) rating.textContent = user.rating ?? 1200;
    if (games) games.textContent = user.games_played ?? 0;
    if (wins) wins.textContent = user.games_won ?? 0;
  }

  function renderUser(user) {
    state.currentUser = user || null;
    state.isLoggedIn = Boolean(user);
    try {
      if (user) {
        const safeCache = {
          id: user.id,
          username: user.username,
          display_name: user.display_name,
          avatar_url: user.avatar_url,
          rating: user.rating,
          games_played: user.games_played,
          games_won: user.games_won
        };
        localStorage.setItem("atomic-chess-user-cache", JSON.stringify(safeCache));
      } else {
        localStorage.removeItem("atomic-chess-user-cache");
      }
    } catch {}

    setVisible($("login-button"), !user);
    setVisible($("register-button"), !user);
    setVisible($("profile-button"), Boolean(user));

    if (user) {
      if ($("header-username")) {
        $("header-username").textContent =
          user.display_name || user.username || "بازیکن";
      }

      if ($("header-avatar")) {
        $("header-avatar").textContent = (
          user.display_name || user.username || "A"
        ).charAt(0).toUpperCase();
      }

      renderProfile(user);
    }

    window.dispatchEvent(new CustomEvent("atomic:user-rendered", { detail: { user: user || null } }));
  }

  async function loadCurrentUser() {
    if (state.currentUserRequest) return state.currentUserRequest;
    state.currentUserRequest = (async () => {
      try {
        const data = await apiRequest("/me");
        const user = data.user || null;
        renderUser(user);
        return user;
      } catch {
        renderUser(null);
        return null;
      } finally {
        state.currentUserRequest = null;
      }
    })();
    return state.currentUserRequest;
  }

  async function handleAuthSubmit(event) {
    event.preventDefault();

    if (state.submitting) return;

    const submit = $("auth-submit-button");
    const username = $("auth-username")?.value.trim();
    const password = $("auth-password")?.value || "";
    const displayName = $("auth-display-name")?.value.trim();
    const email = $("auth-email")?.value.trim();

    if (!username || !password) {
      notify("نام کاربری و رمز عبور را وارد کنید", "error");
      return;
    }

    const submittedMode = state.mode;

    state.submitting = true;

    if (submit) {
      submit.disabled = true;
      submit.textContent = "لطفاً صبر کنید...";
    }

    try {
      let data;

      if (submittedMode === "login") {
        data = await apiRequest("/login", {
          method: "POST",
          body: {
            identifier: username,
            password
          }
        });
      } else {
        data = await apiRequest("/register", {
          method: "POST",
          body: {
            username,
            password,
            displayName,
            email: email || null
          }
        });
      }

      let user = data.user || null;

      if (!user) {
        user = await loadCurrentUser();
      } else {
        renderUser(user);
      }

      if (!user) {
        throw new Error(
          "ورود انجام شد اما اطلاعات کاربر دریافت نشد"
        );
      }

      closeAuthModal();
      $("auth-form")?.reset();

      notify(
        submittedMode === "login"
          ? "با موفقیت وارد حساب شدید"
          : data.verificationEmailSent
            ? "حساب ساخته شد؛ پیوند تأیید ایمیل را بررسی کنید."
            : "حساب کاربری با موفقیت ساخته شد",
        "success"
      );

      window.dispatchEvent(
        new CustomEvent("atomic:auth-changed", {
          detail: { user }
        })
      );

    } catch (error) {
      notify(error.message || "خطا در ورود یا ثبت‌نام", "error");
    } finally {
      state.submitting = false;

      if (submit) {
        submit.disabled = false;
        submit.textContent =
          state.mode === "login" ? "ورود" : "ثبت‌نام";
      }
    }
  }

  async function logout() {
    try {
      await apiRequest("/logout", {
        method: "POST"
      });

      renderUser(null);

      const profileModal = $("profile-modal");

      if (profileModal) {
        profileModal.classList.remove("active");
        profileModal.classList.add("hidden");
      }

      notify("از حساب خود خارج شدید", "success");

      window.dispatchEvent(
        new CustomEvent("atomic:auth-changed", {
          detail: { user: null }
        })
      );

      // خروج از صفحه بازی و بازگشت به صفحه اصلی
      if ($("ag-game-screen")) {
        window.location.assign("/");
      }

    } catch (error) {
      notify(error.message || "خروج از حساب ناموفق بود", "error");
    }
  }

  function openProfile() {
    if (!state.currentUser) {
      openAuthModal("login");
      return;
    }

    renderProfile(state.currentUser);

    const modal = $("profile-modal");

    if (modal) {
      modal.classList.remove("hidden");
      modal.classList.add("active");
    }
    window.dispatchEvent(new CustomEvent("atomic:open-profile", {
      detail: { user: state.currentUser }
    }));
  }

  function initialize() {
    // Paint the last known public profile immediately; /me below remains
    // authoritative and clears this cache if the session has expired.
    try {
      const cached = JSON.parse(localStorage.getItem("atomic-chess-user-cache") || "null");
      if (cached?.username) renderUser(cached);
    } catch {}

    $("login-button")?.addEventListener("click", () => {
      openAuthModal("login");
    });

    $("register-button")?.addEventListener("click", () => {
      openAuthModal("register");
    });

    $("profile-button")?.addEventListener("click", openProfile);

    $("auth-form")?.addEventListener(
      "submit",
      handleAuthSubmit
    );

    $("auth-switch-button")?.addEventListener("click", () => {
      openAuthModal(
        state.mode === "login" ? "register" : "login"
      );
    });

    $("logout-button")?.addEventListener("click", logout);

    $("auth-modal")?.addEventListener("click", (event) => {
      if (event.target.id === "auth-modal") {
        closeAuthModal();
      }
    });

    $("profile-modal")?.addEventListener("click", (event) => {
      if (event.target.id === "profile-modal") {
        event.target.classList.remove("active");
        event.target.classList.add("hidden");
      }
    });

    loadCurrentUser();
  }

  window.AtomicAuth = {
    get currentUser() {
      return state.currentUser;
    },

    get isLoggedIn() {
      return state.isLoggedIn;
    },

    loadCurrentUser,
    openAuthModal,
    closeAuthModal,
    logout,
    openProfile
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initialize);
  } else {
    initialize();
  }
})();
