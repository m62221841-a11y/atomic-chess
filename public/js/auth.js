
(() => {
  "use strict";

  const API = "/api/auth";

  const state = {
    currentUser: null,
    isLoggedIn: false,
    mode: "login"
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
      body: options.body ? JSON.stringify(options.body) : undefined
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(data.message || data.error || "درخواست ناموفق بود");
    }

    return data;
  }

  function notify(message, type = "info") {
    if (typeof window.showToast === "function") {
      window.showToast(message, type);
      return;
    }

    console.log(`[${type}] ${message}`);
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
  }

  function openAuthModal(mode = "login") {
    state.mode = mode === "register" ? "register" : "login";

    const modal = $("auth-modal");
    const title = $("auth-title");
    const description = $("auth-description");
    const submit = $("auth-submit-button");
    const switchText = $("auth-switch-text");
    const switchButton = $("auth-switch-button");
    const registerFields = $("register-fields");
    const emailField = $("register-email-field");

    if (title) {
      title.textContent =
        state.mode === "login" ? "ورود به حساب" : "ساخت حساب کاربری";
    }

    if (description) {
      description.textContent =
        state.mode === "login"
          ? "برای ادامه وارد حساب خود شوید"
          : "اطلاعات خود را برای ساخت حساب وارد کنید";
    }

    if (submit) {
      submit.textContent =
        state.mode === "login" ? "ورود" : "ثبت‌نام";
    }

    if (switchText) {
      switchText.textContent =
        state.mode === "login"
          ? "حساب کاربری ندارید؟"
          : "قبلاً حساب ساخته‌اید؟";
    }

    if (switchButton) {
      switchButton.textContent =
        state.mode === "login" ? "ثبت‌نام" : "ورود";
    }

    setVisible(registerFields, state.mode === "register");
    setVisible(emailField, state.mode === "register");

    if (modal) {
      modal.classList.remove("hidden");
      modal.classList.add("active");
    }
  }

  function renderUser(user) {
    state.currentUser = user || null;
    state.isLoggedIn = Boolean(user);

    const loginButton = $("login-button");
    const registerButton = $("register-button");
    const profileButton = $("profile-button");
    const username = $("header-username");
    const avatar = $("header-avatar");

    setVisible(loginButton, !user);
    setVisible(registerButton, !user);
    setVisible(profileButton, Boolean(user));

    if (user) {
      if (username) {
        username.textContent =
          user.display_name || user.username || "بازیکن";
      }

      if (avatar) {
        avatar.textContent = (
          user.display_name ||
          user.username ||
          "A"
        ).charAt(0).toUpperCase();
      }
    }

    renderProfile(user);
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
      displayName.textContent = user.display_name || user.username || "بازیکن";
    }

    if (username) {
      username.textContent = `@${user.username || ""}`;
    }

    if (avatar) {
      avatar.textContent = (
        user.display_name ||
        user.username ||
        "A"
      ).charAt(0).toUpperCase();
    }

    if (rating) {
      rating.textContent = user.rating ?? 1200;
    }

    if (games) {
      games.textContent = user.games_played ?? 0;
    }

    if (wins) {
      wins.textContent = user.games_won ?? 0;
    }
  }

  async function loadCurrentUser() {
    try {
      const data = await apiRequest("/me");
      const user = data.user || null;

      renderUser(user);
      return user;
    } catch (error) {
      renderUser(null);
      return null;
    }
  }

  async function handleAuthSubmit(event) {
    event.preventDefault();

    const submit = $("auth-submit-button");
    const username = $("auth-username")?.value.trim();
    const password = $("auth-password")?.value || "";
    const displayName = $("auth-display-name")?.value.trim();
    const email = $("auth-email")?.value.trim();

    if (!username || !password) {
      notify("نام کاربری و رمز عبور را وارد کنید", "error");
      return;
    }

    const originalText = submit?.textContent;

    if (submit) {
      submit.disabled = true;
      submit.textContent = "لطفاً صبر کنید...";
    }

    try {
      let data;

      if (state.mode === "login") {
        data = await apiRequest("/login", {
          method: "POST",
          body: { username, password }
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

      const user = data.user || await loadCurrentUser();

      if (user) {
        renderUser(user);
      }

      closeAuthModal();
      $("auth-form")?.reset();

      notify(
        state.mode === "login"
          ? "با موفقیت وارد حساب شدید"
          : "حساب کاربری با موفقیت ساخته شد",
        "success"
      );

      window.dispatchEvent(
        new CustomEvent("atomic:auth-changed", {
          detail: { user: state.currentUser }
        })
      );
    } catch (error) {
      notify(error.message || "خطا در ورود یا ثبت‌نام", "error");
    } finally {
      if (submit) {
        submit.disabled = false;
        submit.textContent = originalText || (
          state.mode === "login" ? "ورود" : "ثبت‌نام"
        );
      }
    }
  }

  async function logout() {
    try {
      await apiRequest("/logout", { method: "POST" });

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
  }

  function initialize() {
    $("login-button")?.addEventListener("click", () => {
      openAuthModal("login");
    });

    $("register-button")?.addEventListener("click", () => {
      openAuthModal("register");
    });

    $("profile-button")?.addEventListener("click", openProfile);

    $("auth-form")?.addEventListener("submit", handleAuthSubmit);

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
