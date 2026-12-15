"use strict";

(() => {
  const $ = (id) => document.getElementById(id);

  function notify(message, type = "info") {
    if (typeof window.showToast === "function") {
      window.showToast(message, type);
    } else {
      console.log(`[${type}] ${message}`);
    }
  }

  async function request(path, body) {
    const response = await fetch(`/api/auth/${path}`, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body || {})
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data.error || data.message || "درخواست ناموفق بود.");
    }
    return data;
  }

  function showResetModal(token) {
    $("reset-password-token").value = token;
    $("reset-password-modal").classList.remove("hidden");
    $("reset-password-modal").classList.add("active");
    $("reset-password-modal").setAttribute("aria-hidden", "false");
    $("reset-password-value")?.focus();
  }

  function updateVerificationState(user) {
    const button = $("resend-verification-button");
    const note = $("email-verification-note");

    if (!button || !note) return;

    const needsVerification = Boolean(user?.email && !user?.is_verified);
    button.classList.toggle("hidden", !needsVerification);
    note.classList.toggle("hidden", !needsVerification);

    if (needsVerification) {
      note.textContent = `ایمیل ${user.email} هنوز تأیید نشده است.`;
    } else if (user?.is_verified) {
      note.textContent = "ایمیل حساب شما تأیید شده است.";
      note.classList.remove("hidden");
    } else {
      note.textContent = "";
    }
  }

  async function submitForgotPassword(event) {
    event.preventDefault();

    const email = $("forgot-password-email")?.value.trim();
    const button = $("forgot-password-form")?.querySelector("button[type='submit']");

    if (!email) {
      notify("آدرس ایمیل را وارد کنید.", "error");
      return;
    }

    if (button) button.disabled = true;

    try {
      const result = await request("forgot-password", { email });
      notify(result.message, "success");
      $("forgot-password-form")?.reset();
      $("forgot-password-panel")?.classList.add("hidden");
    } catch (error) {
      notify(error.message, "error");
    } finally {
      if (button) button.disabled = false;
    }
  }

  async function submitPasswordReset(event) {
    event.preventDefault();

    const token = $("reset-password-token")?.value || "";
    const password = $("reset-password-value")?.value || "";
    const confirmPassword = $("reset-password-confirm")?.value || "";
    const button = $("reset-password-form")?.querySelector("button[type='submit']");

    if (password !== confirmPassword) {
      notify("رمز عبور و تکرار آن یکسان نیستند.", "error");
      return;
    }

    if (button) button.disabled = true;

    try {
      const result = await request("reset-password", { token, password });
      notify(result.message, "success");
      $("reset-password-form")?.reset();
      $("reset-password-modal")?.classList.add("hidden");
      $("reset-password-modal")?.classList.remove("active");
      window.AtomicAuth?.openAuthModal("login");
    } catch (error) {
      notify(error.message, "error");
    } finally {
      if (button) button.disabled = false;
    }
  }

  async function resendVerification() {
    const button = $("resend-verification-button");
    if (button) button.disabled = true;

    try {
      const result = await request("resend-verification", {});
      notify(result.message, "success");
    } catch (error) {
      notify(error.message, "error");
    } finally {
      if (button) button.disabled = false;
    }
  }

  async function initialize() {
    $("forgot-password-button")?.addEventListener("click", () => {
      $("forgot-password-panel")?.classList.toggle("hidden");
      $("forgot-password-email")?.focus();
    });

    $("forgot-password-form")?.addEventListener("submit", submitForgotPassword);
    $("reset-password-form")?.addEventListener("submit", submitPasswordReset);
    $("resend-verification-button")?.addEventListener("click", resendVerification);

    window.addEventListener("atomic:auth-changed", (event) => {
      updateVerificationState(event.detail?.user || null);
    });

    const params = new URLSearchParams(window.location.search);
    if (params.has("verified")) {
      notify(
        params.get("verified") === "1"
          ? "آدرس ایمیل با موفقیت تأیید شد."
          : "پیوند تأیید ایمیل معتبر نیست یا منقضی شده است.",
        params.get("verified") === "1" ? "success" : "error"
      );
      params.delete("verified");
    }

    if (params.has("reset")) {
      const token = params.get("reset") || "";
      params.delete("reset");

      if (/^[a-f0-9]{64}$/i.test(token)) {
        showResetModal(token);
      } else {
        notify("پیوند بازیابی رمز معتبر نیست.", "error");
      }
    }

    if (
      window.location.search.includes("verified=") ||
      window.location.search.includes("reset=")
    ) {
      const query = params.toString();
      const nextUrl =
        window.location.pathname +
        (query ? `?${query}` : "") +
        window.location.hash;
      window.history.replaceState({}, "", nextUrl);
    }

    try {
      const user = await window.AtomicAuth?.loadCurrentUser?.();
      updateVerificationState(user || null);
    } catch {
      updateVerificationState(null);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initialize);
  } else {
    initialize();
  }
})();
