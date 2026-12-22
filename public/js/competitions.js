"use strict";
(() => {
  const API = "/api/tournaments";
  const PAYMENT_API = "/api/demo-payments";
  const $ = (id) => document.getElementById(id);
  const money = (n) => Number(n || 0).toLocaleString("fa-IR");

  async function request(url, options = {}) {
    const response = await fetch(url, {
      method: options.method || "GET",
      credentials: "same-origin",
      headers: options.body ? { "Content-Type": "application/json" } : undefined,
      body: options.body ? JSON.stringify(options.body) : undefined
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || data.message || "درخواست ناموفق بود.");
    return data;
  }

  function toast(message, type = "info") {
    if (window.showToast) window.showToast(message, type);
    else alert(message);
  }

  function requireLogin() {
    if (window.AtomicAuth?.isLoggedIn) return true;
    window.AtomicAuth?.openAuthModal("login");
    toast("برای ادامه ابتدا وارد حساب شو.", "error");
    return false;
  }

  async function simulatePayment(tournamentId, outcome, button) {
    if (!requireLogin()) return;
    button.disabled = true;
    try {
      const result = await request(PAYMENT_API + "/" + encodeURIComponent(tournamentId), {
        method: "POST",
        body: { outcome }
      });
      if (outcome === "success") {
        toast(result.message || "پرداخت آزمایشی موفق بود و ثبت‌نام انجام شد.", "success");
      } else {
        toast(result.message || "پرداخت آزمایشی ناموفق بود؛ ثبت‌نام انجام نشد.", "error");
      }
      await load();
    } catch (error) {
      toast(error.message, "error");
    } finally {
      button.disabled = false;
    }
  }

  async function load() {
    const box = $("competitions-list");
    if (!box) return;
    box.textContent = "در حال دریافت تورنمنت‌ها...";
    try {
      const data = await request(API + "?type=competition");
      box.replaceChildren();
      if (!data.tournaments?.length) {
        box.textContent = "هنوز تورنمنتی ساخته نشده است.";
        return;
      }

      data.tournaments.forEach((tournament) => {
        const card = document.createElement("article");
        card.className = "tournament-card";

        const title = document.createElement("h3");
        title.textContent = tournament.name;

        const description = document.createElement("p");
        description.textContent = tournament.description || "تورنمنت شطرنج";

        const meta = document.createElement("p");
        meta.className = "tournament-meta";
        meta.textContent =
          "مبلغ نمایشی: " + money(tournament.entry_amount) +
          " تومان · جایزهٔ نمایشی: " + money(tournament.prize_amount) +
          " تومان · " + tournament.participant_count + "/" + tournament.max_players + " نفر";

        const status = document.createElement("p");
        status.className = "tournament-meta";
        status.textContent = tournament.status === "registration"
          ? "در حال ثبت‌نام"
          : tournament.status === "in_progress"
            ? "در حال برگزاری"
            : tournament.status === "completed" ? "پایان‌یافته" : "لغوشده";

        card.append(title, description, meta, status);

        if (tournament.status === "registration") {
          const isOwner = window.AtomicAuth?.currentUser &&
            String(window.AtomicAuth.currentUser.id) === String(tournament.owner_id);

          if (isOwner) {
            const start = document.createElement("button");
            start.type = "button";
            start.className = "button button-primary";
            start.textContent = "شروع تورنمنت";
            start.addEventListener("click", async () => {
              if (!requireLogin()) return;
              if (!confirm("ثبت‌نام بسته و مسابقات ساخته می‌شود. ادامه می‌دهی؟")) return;
              start.disabled = true;
              try {
                const result = await request(API + "/" + tournament.id + "/start", {
                  method: "POST",
                  body: {}
                });
                toast("تورنمنت شروع شد؛ " + result.matches + " مسابقه ساخته شد.", "success");
                await load();
              } catch (error) {
                toast(error.message, "error");
              } finally {
                start.disabled = false;
              }
            });
            card.append(start);
          } else {
            const actions = document.createElement("div");
            actions.className = "tournament-card-actions";

            if (Number(tournament.entry_amount || 0) <= 0) {
              const joinFree = document.createElement("button");
              joinFree.type = "button";
              joinFree.className = "button button-primary";
              joinFree.textContent = "ثبت‌نام رایگان";
              joinFree.addEventListener("click", async () => {
                if (!requireLogin()) return;
                joinFree.disabled = true;
                try {
                  const result = await request(API + "/" + tournament.id + "/join", { method: "POST", body: {} });
                  toast(result.message || "ثبت‌نام با موفقیت انجام شد.", "success");
                  await load();
                } catch (error) {
                  toast(error.message, "error");
                } finally {
                  joinFree.disabled = false;
                }
              });
              actions.append(joinFree);
              card.append(actions);
              box.append(card);
              return;
            }

            const success = document.createElement("button");
            success.type = "button";
            success.className = "button button-primary";
            success.textContent = "شبیه‌سازی پرداخت موفق";
            success.addEventListener("click", () =>
              simulatePayment(tournament.id, "success", success)
            );

            const failure = document.createElement("button");
            failure.type = "button";
            failure.className = "button button-outline";
            failure.textContent = "شبیه‌سازی پرداخت ناموفق";
            failure.addEventListener("click", () =>
              simulatePayment(tournament.id, "failed", failure)
            );

            actions.append(success, failure);
            card.append(actions);
          }
        }
        box.append(card);
      });
    } catch (error) {
      box.textContent = error.message;
    }
  }

  async function create(event) {
    event.preventDefault();
    if (!requireLogin()) return;
    const form = $("create-competition-form");
    const data = new FormData(form);
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
      const result = await request(API, {
        method: "POST",
        body: {
          category: "competition",
          name: data.get("name"),
          description: data.get("description"),
          maxPlayers: Number(data.get("maxPlayers")),
          format: data.get("format"),
          isPrivate: data.get("privacy") === "private",
          timeControl: data.get("timeControl"),
          entryAmount: Number(data.get("entryAmount")),
          prizeAmount: Number(data.get("prizeAmount")),
          prizeDescription: data.get("prizeDescription")
        }
      });
      form.reset();
      toast(result.message || "تورنمنت ساخته شد.", "success");
      await load();
    } catch (error) {
      toast(error.message, "error");
    } finally {
      button.disabled = false;
    }
  }

  $("create-competition-form")?.addEventListener("submit", create);
  $("refresh-competitions-button")?.addEventListener("click", load);
  window.addEventListener("atomic:auth-changed", load);
  load();
})();
