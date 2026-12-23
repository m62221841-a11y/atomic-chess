"use strict";

(() => {
  const $ = (id) => document.getElementById(id);
  const t = (value) => window.AtomicLanguage?.t?.(value) || value;
  let seasonData = null;
  let clubData = null;

  async function getJson(url) {
    const response = await fetch(url, { credentials: "same-origin", cache: "no-store" });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "دریافت اطلاعات ناموفق بود.");
    return data;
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
    titleNode.textContent = title;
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
    const standings = seasonData.standings || [];
    if (!standings.length) {
      box.textContent = t("هنوز امتیازی در این فصل ثبت نشده است.");
      return;
    }
    standings.forEach((player, index) => {
      const title = player.display_name || player.username;
      const meta = number(player.points) + " " + t("امتیاز لیگ") + " · " +
        number(player.played) + " " + t("بازی‌ها");
      box.append(makeRow(index + 1, title, meta));
    });
  }

  function renderClubs() {
    const box = $("club-leaderboard");
    if (!box || !clubData) return;
    box.replaceChildren();
    const clubs = clubData.clubs || [];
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
    const box = $("current-season-standings");
    if (!box) return;
    box.textContent = t("در حال دریافت جدول فصل...");
    try {
      seasonData = await getJson("/api/tournaments/seasons/current/standings");
      renderSeason();
    } catch (error) {
      box.textContent = t(error.message || "دریافت جدول فصل ناموفق بود.");
    }
  }

  async function loadClubs() {
    const box = $("club-leaderboard");
    if (!box) return;
    box.textContent = t("در حال دریافت رتبه‌بندی کلن‌ها...");
    try {
      clubData = await getJson("/api/social/clubs/leaderboard");
      renderClubs();
    } catch (error) {
      box.textContent = t(error.message || "دریافت رتبه‌بندی کلن‌ها ناموفق بود.");
    }
  }

  function prepareAtomicCup() {
    const form = $("create-competition-form");
    if (!form) return;
    const current = new Date();
    const season = current.getUTCFullYear() + " Q" + (Math.floor(current.getUTCMonth() / 3) + 1);
    const english = window.AtomicLanguage?.get?.() === "en";
    $("competition-name").value = (english ? "Atomic Cup" : "جام Atomic") + " · " + season;
    $("competition-description").value = english
      ? "Free seasonal Atomic Chess knockout cup."
      : "جام حذفی رایگان فصل جاری Atomic Chess.";
    $("competition-capacity").value = "8";
    $("competition-format").value = "single_elimination";
    $("competition-entry").value = "0";
    $("competition-prize").value = "0";
    $("competition-prize-description").value = "";
    $("competition-privacy").value = "public";
    $("competition-time-control").value = "3+2";
    form.scrollIntoView({ behavior: "smooth", block: "center" });
    $("competition-name")?.focus({ preventScroll: true });
  }

  function init() {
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
