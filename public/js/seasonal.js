"use strict";

(() => {
  if (window.__atomicSeasonalStandingsInitialized) return;
  window.__atomicSeasonalStandingsInitialized = true;

  const $ = (id) => document.getElementById(id);
  const t = (value) => window.AtomicLanguage?.t?.(value) || value;
  let seasonData = null;
  let clubData = null;

  function createStandingsCard(options) {
    const section = $(options.sectionId);
    if (!section) return null;

    let card = $(options.cardId);
    if (!card) {
      card = document.createElement("section");
      card.id = options.cardId;
      card.className = "tournament-create-card " + options.cardClass + " feature-standings-card";
      card.setAttribute("aria-labelledby", options.titleId);

      const heading = document.createElement("div");
      heading.className = "section-heading";
      const titleWrap = document.createElement("div");
      const title = document.createElement("h3");
      title.id = options.titleId;
      title.textContent = t(options.title);
      titleWrap.appendChild(title);

      if (options.labelId) {
        const label = document.createElement("p");
        label.className = "section-note";
        label.id = options.labelId;
        titleWrap.appendChild(label);
      } else if (options.description) {
        const description = document.createElement("p");
        description.className = "section-note";
        description.textContent = t(options.description);
        titleWrap.appendChild(description);
      }

      const refresh = document.createElement("button");
      refresh.type = "button";
      refresh.className = "text-button";
      refresh.id = options.refreshId;
      refresh.textContent = t("بروزرسانی ↻");
      heading.append(titleWrap, refresh);

      const output = document.createElement("div");
      output.id = options.outputId;
      output.className = "season-standings-list";
      output.setAttribute("aria-live", "polite");
      output.textContent = t(options.loadingText);
      card.append(heading, output);

      const anchor = options.before();
      if (anchor && anchor.parentElement === section) section.insertBefore(card, anchor);
      else section.appendChild(card);
    }

    const anchor = options.before();
    if (anchor && anchor.parentElement === section && card.nextElementSibling !== anchor) {
      section.insertBefore(card, anchor);
    } else if (card.parentElement !== section) {
      section.appendChild(card);
    }

    card.hidden = false;
    card.classList.remove("hidden");
    card.removeAttribute("aria-hidden");
    card.style.setProperty("display", "block", "important");
    card.style.setProperty("visibility", "visible", "important");
    card.style.setProperty("opacity", "1", "important");
    return card;
  }

  function ensureStandingsCards() {
    createStandingsCard({
      sectionId: "tournaments",
      cardId: "season-standings-card",
      cardClass: "season-standings-card",
      titleId: "current-season-title",
      labelId: "current-season-label",
      outputId: "current-season-standings",
      refreshId: "refresh-season-standings",
      title: "رتبه‌بندی فصل جاری",
      loadingText: "در حال دریافت جدول فصل...",
      before: () => $("tournament-create-card")
    });

    createStandingsCard({
      sectionId: "clubs",
      cardId: "club-standings-card",
      cardClass: "clan-standings-card",
      titleId: "club-standings-title",
      outputId: "club-leaderboard",
      refreshId: "refresh-club-standings",
      title: "رقابت کلن‌ها",
      description: "رتبه‌بندی کلن‌های عمومی بر اساس میانگین امتیاز اعضا",
      loadingText: "در حال دریافت رتبه‌بندی کلن‌ها...",
      before: () => $("create-club-form")?.closest(".tournament-create-card")
    });
  }

  async function getJson(url) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    try {
      const response = await fetch(url, {
        credentials: "same-origin",
        cache: "no-store",
        signal: controller.signal,
        headers: { Accept: "application/json" }
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "دریافت اطلاعات ناموفق بود.");
      return data;
    } catch (error) {
      if (error.name === "AbortError") {
        throw new Error("پاسخ سرور بیش از ۱۲ ثانیه طول کشید. دوباره تلاش کن.");
      }
      throw error;
    } finally {
      clearTimeout(timeout);
    }
  }

  function showRetry(box, message, retry) {
    box.replaceChildren();
    const text = document.createElement("p");
    text.textContent = t(message);
    const button = document.createElement("button");
    button.type = "button";
    button.className = "text-button";
    button.textContent = t("تلاش دوباره");
    button.addEventListener("click", retry, { once: true });
    box.append(text, button);
  }

  function number(value) {
    const locale = window.AtomicLanguage?.get?.() === "en" ? "en-US" : "fa-IR";
    return Number(value || 0).toLocaleString(locale);
  }

  function makeRow(rank, title, meta, className = "") {
    const row = document.createElement("article");
    row.className = "season-standing-row " + className;
    const rankNode = document.createElement("strong");
    rankNode.className = "season-standing-rank";
    rankNode.textContent = number(rank);
    const titleNode = document.createElement("span");
    titleNode.className = "season-standing-name";
    titleNode.textContent = String(title || "");
    const metaNode = document.createElement("span");
    metaNode.className = "season-standing-meta";
    metaNode.textContent = meta;
    row.append(rankNode, titleNode, metaNode);
    return row;
  }

  function renderSeason() {
    const box = $("current-season-standings");
    const label = $("current-season-label");
    if (!box || !seasonData) return;
    if (label) label.textContent = t("فصل ") + String(seasonData.seasonKey || "");
    box.replaceChildren();
    const standings = Array.isArray(seasonData.standings) ? seasonData.standings : [];
    if (!standings.length) {
      box.textContent = t("هنوز امتیازی در این فصل ثبت نشده است.");
      return;
    }
    standings.forEach((player, index) => {
      const title = player.display_name || player.username || t("بازیکن");
      const meta = number(player.points) + " " + t("امتیاز لیگ") + " · " +
        number(player.played) + " " + t("بازی‌ها");
      box.append(makeRow(index + 1, title, meta));
    });
  }

  function renderClubs() {
    const box = $("club-leaderboard");
    if (!box || !clubData) return;
    box.replaceChildren();
    const clubs = Array.isArray(clubData.clubs) ? clubData.clubs : [];
    if (!clubs.length) {
      box.textContent = t("رتبه‌بندی کلن‌ها هنوز موجود نیست.");
      return;
    }
    clubs.forEach((club, index) => {
      const meta = t("میانگین امتیاز: ") + number(club.average_rating) +
        " · " + t("اعضا: ") + number(club.member_count) +
        " · " + t("بردها: ") + number(club.total_wins);
      box.append(makeRow(index + 1, club.name, meta, "clan-standing-row"));
    });
  }

  async function loadSeason() {
    ensureStandingsCards();
    const box = $("current-season-standings");
    if (!box) return;
    box.textContent = t("در حال دریافت جدول فصل...");
    try {
      seasonData = await getJson("/api/tournaments/seasons/current/standings");
      renderSeason();
    } catch (error) {
      showRetry(box, error.message || "دریافت جدول فصل ناموفق بود.", loadSeason);
    }
  }

  async function loadClubs() {
    ensureStandingsCards();
    const box = $("club-leaderboard");
    if (!box) return;
    box.textContent = t("در حال دریافت رتبه‌بندی کلن‌ها...");
    try {
      clubData = await getJson("/api/social/clubs/leaderboard");
      renderClubs();
    } catch (error) {
      showRetry(box, error.message || "دریافت رتبه‌بندی کلن‌ها ناموفق بود.", loadClubs);
    }
  }

  function prepareAtomicCup() {
    const form = $("create-competition-form");
    if (!form) return;
    const current = new Date();
    const season = current.getUTCFullYear() + " Q" + (Math.floor(current.getUTCMonth() / 3) + 1);
    const english = window.AtomicLanguage?.get?.() === "en";
    const setValue = (id, value) => {
      const field = $(id);
      if (field) field.value = value;
    };
    setValue("competition-name", (english ? "Atomic Cup" : "جام Atomic") + " · " + season);
    setValue("competition-description", english
      ? "Free seasonal Atomic Chess knockout cup."
      : "جام حذفی رایگان فصل جاری Atomic Chess.");
    setValue("competition-capacity", "8");
    setValue("competition-format", "single_elimination");
    setValue("competition-entry", "0");
    setValue("competition-prize", "0");
    setValue("competition-prize-description", "");
    setValue("competition-privacy", "public");
    setValue("competition-time-control", "3+2");
    form.scrollIntoView({ behavior: "smooth", block: "center" });
    $("competition-name")?.focus({ preventScroll: true });
  }

  function init() {
    ensureStandingsCards();
    $("create-atomic-cup")?.addEventListener("click", prepareAtomicCup);
    $("refresh-season-standings")?.addEventListener("click", loadSeason);
    $("refresh-club-standings")?.addEventListener("click", loadClubs);
    loadSeason();
    loadClubs();
    window.addEventListener("atomic:auth-changed", () => {
      loadSeason();
      loadClubs();
    });
    window.addEventListener("atomic:language-changed", () => {
      renderSeason();
      renderClubs();
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();
