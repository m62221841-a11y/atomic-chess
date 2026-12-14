
(() => {
  "use strict";

  const API_BASE = "/api/auth";

  const state = {
    user: null,
    loading: false,
    mode: "login"
  };

  const elements = {};

  function getElement(id) {
    return document.getElementById(id);
  }

  function cacheElements() {
    elements.loginButton = getElement("login-button");
    elements.registerButton = getElement("register-button");
    elements.profileButton = getElement("profile-button");

    elements.authModal = getElement("auth-modal");
    elements.authForm = getElement("auth-form");
    elements.authTitle = getElement("auth-title");
    elements.authDescription = getElement("auth-description");
    elements.authSubmit = getElement("auth-submit-button");
    elements.authSwitch = getElement("auth-switch-button");
    elements.authSwitchText = getElement("auth-switch-text");

    elements.registerFields = getElement("register-fields");
    elements.registerEmailField = getElement("register-email-field");

    elements.headerUsername = getElement("header-username");
    elements.headerAvatar = getElement("header-avatar");

    elements.profileModal = getElement("profile-modal");
    elements.profileDisplayName = getElement("profile-display-name");
    elements.profileUsername = getElement("profile-username");
    elements.profileAvatar = getElement("profile-avatar");
    elements.profileRating = getElement("profile-rating");
    elements.profileGames = getElement("profile-games");
    elements.profileWins = getElement("profile-wins");

    elements.logoutButton = getElement("logout-button");
  }

  function showToast(message, type = "info") {
    if (typeof window.showToast === "function") {
      window.showToast(message, type);
      return;
    }

    const container = getElement("toast-container");

    if (!container) {
      console.log(message);
      return;
    }

    const toast = document.createElement("div");

    toast.className = `toast ${type}`;
    toast.textContent = message;

    container.appendChild(toast);

    setTimeout(() => {
      toast.remove();
    }, 3500);
  }

  async function apiRequest(endpoint, options = {}) {
    const response = await fetch(`${API_BASE}${endpoint}`, {
      ...options,
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        ...options.headers
      }
    });

    let data = {};

    try {
      data = await response.json();
    } catch {
      throw new Error("پاسخ سرور معتبر نیست.");
    }

    if (!response.ok) {
      throw new Error(data.message || "درخواست ناموفق بود.");
    }

    return data;
  }

  function setLoading(loading) {
    state.loading = loading;

    if (elements.authSubmit) {
      elements.authSubmit.disabled = loading;
      elements.authSubmit.textContent = loading
        ? "لطفاً صبر کن..."
        : state.mode === "login"
          ? "ورود"
          : "ساخت حساب";
    }
  }

  function openAuthModal(mode = "login") {
    state.mode = mode;

    if (!elements.authModal) return;

    updateAuthModal();

    elements.authModal.classList.remove("hidden");
  }

  function closeAuthModal() {
    elements.authModal?.classList.add("hidden");
  }

  function updateAuthModal() {
    const isRegister = state.mode === "register";

    elements.authTitle.textContent = isRegister
      ? "ساخت حساب جدید"
      : "ورود به حساب";

    elements.authDescription.textContent = isRegister
      ? "به خانواده Atomic Chess بپیوند."
      : "برای ادامه وارد حساب خود شو.";

    elements.authSwitchText.textContent = isRegister
      ? "قبلاً حساب داری؟"
      : "حساب نداری؟";

    elements.authSwitch.textContent = isRegister
      ? "ورود"
      : "ثبت‌نام";

    elements.registerFields.classList.toggle(
      "hidden",
      !isRegister
    );

    elements.registerEmailField.classList.toggle(
      "hidden",
      !isRegister
    );

    elements.authSubmit.textContent = isRegister
      ? "ساخت حساب"
      : "ورود";

    const passwordInput = getElement("auth-password");

    if (passwordInput) {
      passwordInput.autocomplete = isRegister
        ? "new-password"
        : "current-password";

      passwordInput.value = "";
    }
  }

  function renderUser(user) {
    state.user = user || null;

    const loggedIn = Boolean(user);

    elements.loginButton?.classList.toggle("hidden", loggedIn);
    elements.registerButton?.classList.toggle("hidden", loggedIn);
    elements.profileButton?.classList.toggle("hidden", !loggedIn);

    if (!loggedIn) return;

    const displayName = user.displayName || user.username;

    if (elements.headerUsername) {
      elements.headerUsername.textContent = displayName;
    }

    if (elements.headerAvatar) {
      elements.headerAvatar.textContent = "♟";
    }

    if (elements.profileDisplayName) {
      elements.profileDisplayName.textContent = displayName;
    }

    if (elements.profileUsername) {
      elements.profileUsername.textContent = `@${user.username}`;
    }

    if (elements.profileRating) {
      elements.profileRating.textContent = user.rating ?? 1000;
    }

    if (elements.profileGames) {
      elements.profileGames.textContent = user.games_played ?? 0;
    }

    if (elements.profileWins) {
      elements.profileWins.textContent = user.wins ?? 0;
    }

    if (elements.profileAvatar) {
      elements.profileAvatar.textContent = "♟";
    }
  }

  async function loadCurrentUser() {
    try {
      const data = await apiRequest("/me");

      renderUser(data.user || null);

      return state.user;
    } catch (error) {
      renderUser(null);
      return null;
    }
  }

  async function login(username, password) {
    const data = await apiRequest("/login", {
      method: "POST",
      body: JSON.stringify({
        username,
        password
      })
    });

    renderUser(data.user);
    closeAuthModal();

    showToast("با موفقیت وارد شدی.", "success");

    return data.user;
  }

  async function register(formData) {
    const data = await apiRequest("/register", {
      method: "POST",
      body: JSON.stringify(formData)
    });

    renderUser(data.user);
    closeAuthModal();

    showToast("حساب کاربری ساخته شد.", "success");

    return data.user;
  }

  async function logout() {
    try {
      await apiRequest("/logout", {
        method: "POST"
      });

      renderUser(null);

      elements.profileModal?.classList.add("hidden");

      showToast("از حساب خارج شدی.", "success");
    } catch (error) {
      showToast(error.message, "error");
    }
  }

  async function handleAuthSubmit(event) {
    event.preventDefault();

    if (state.loading) return;

    const formData = new FormData(elements.authForm);

    const username = String(
      formData.get("username") || ""
    ).trim();

    const password = String(
      formData.get("password") || ""
    );

    try {
      setLoading(true);

      if (state.mode === "register") {
        await register({
          username,
          password,
          displayName: String(
            formData.get("displayName") || ""
          ).trim(),
          email: String(
            formData.get("email") || ""
          ).trim() || null
        });
      } else {
        await login(username, password);
      }
    } catch (error) {
      showToast(error.message, "error");
    } finally {
      setLoading(false);
    }
  }

  function setupEvents() {
    elements.loginButton?.addEventListener("click", () => {
      openAuthModal("login");
    });

    elements.registerButton?.addEventListener("click", () => {
      openAuthModal("register");
    });

    elements.authSwitch?.addEventListener("click", () => {
      openAuthModal(
        state.mode === "login" ? "register" : "login"
      );
    });

    elements.authForm?.addEventListener(
      "submit",
      handleAuthSubmit
    );

    elements.logoutButton?.addEventListener("click", logout);

    elements.profileButton?.addEventListener("click", () => {
      elements.profileModal?.classList.remove("hidden");
    });
  }

  function init() {
    cacheElements();
    setupEvents();
    loadCurrentUser();
  }

  window.AtomicAuth = {
    get user() {
      return state.user;
    },

    get isLoggedIn() {
      return Boolean(state.user);
    },

    login,
    register,
    logout,
    loadCurrentUser,
    openAuthModal,
    closeAuthModal
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
