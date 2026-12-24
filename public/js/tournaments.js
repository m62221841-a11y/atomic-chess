"use strict";

(() => {
  const API = "/api/tournaments";
  const $ = (id) => document.getElementById(id);

  const state = {
    currentUser: null,
    tournaments: [],
    activeTournamentId: null,
    loading: false
  };

  function notify(message, type = "info") {
    if (typeof window.showToast === "function") {
      window.showToast(message, type);
    } else {
      console.log(`[${type}] ${message}`);
    }
  }

  async function request(path = "", options = {}) {
    const url = path ? `${API}${path}` : `${API}?type=league`;
    const response = await fetch(url, {
      method: options.method || "GET",
      credentials: "same-origin",
      headers: options.body
        ? { "Content-Type": "application/json" }
        : undefined,
      body: options.body ? JSON.stringify(options.body) : undefined
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(data.error || data.message || "درخواست لیگ ناموفق بود.");
    }

    return data;
  }

  function requireLogin() {
    if (window.AtomicAuth?.isLoggedIn) return true;
    notify("برای این کار ابتدا وارد حساب شوید.", "error");
    window.AtomicAuth?.openAuthModal("login");
    return false;
  }

  function statusLabel(status) {
    return {
      registration: "در حال ثبت‌نام",
      in_progress: "در حال برگزاری",
      completed: "پایان‌یافته",
      cancelled: "لغوشده"
    }[status] || "نامشخص";
  }

  function makeButton(label, className, onClick) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = className || "button button-outline";
    button.textContent = label;
    button.addEventListener("click", onClick);
    return button;
  }

  function renderTournamentCard(tournament) {
    const card = document.createElement("article");
    card.className = "tournament-card";

    const heading = document.createElement("div");
    heading.className = "tournament-card-heading";

    const title = document.createElement("h3");
    title.textContent = tournament.name;

    const status = document.createElement("span");
    status.className = `tournament-status status-${tournament.status}`;
    status.textContent = statusLabel(tournament.status);

    heading.append(title, status);

    const description = document.createElement("p");
    description.textContent = tournament.description || "لیگ دوره‌ای شطرنج";

    const meta = document.createElement("p");
    meta.className = "tournament-meta";
    meta.textContent =
      `سازنده: ${tournament.owner_display_name || tournament.owner_username} · ` +
      `${tournament.participant_count}/${tournament.max_players} شرکت‌کننده · ` +
      `زمان: ${tournament.time_control} · ` +
      `قالب: ${tournament.format === "single_elimination" ? "حذفی" : tournament.format === "groups" ? "گروهی" : "دوره‌ای"} · کاملاً رایگان`;

    const actions = document.createElement("div");
    actions.className = "tournament-card-actions";

    actions.appendChild(
      makeButton("جزئیات و جدول", "button button-outline", () => {
        loadTournamentDetails(tournament.id);
      })
    );

    if (tournament.status === "registration") {
      const isOwner =
        state.currentUser &&
        String(state.currentUser.id) === String(tournament.owner_id);

      if (isOwner) {
        const ownerNote = document.createElement("span");
        ownerNote.className = "tournament-owner-note";
        ownerNote.textContent = "شما سازنده و عضو این لیگ هستید";
        actions.appendChild(ownerNote);

        const startButton = makeButton("شروع لیگ", "button button-primary", async () => {
          if (!requireLogin()) return;
          const confirmed = window.confirm(
            "با شروع لیگ، ثبت‌نام بسته می‌شود و برنامه تمام مسابقات ساخته می‌شود. ادامه می‌دهید؟"
          );
          if (!confirmed) return;

          startButton.disabled = true;
          try {
            const result = await request(`/${tournament.id}/start`, {
              method: "POST",
              body: {}
            });
            notify(
              `لیگ آغاز شد؛ ${result.matches} مسابقه در ${result.rounds} دور ساخته شد.`,
              "success"
            );
            await loadTournaments();
            await loadTournamentDetails(tournament.id);
          } catch (error) {
            notify(error.message, "error");
          } finally {
            startButton.disabled = false;
          }
        });
        actions.appendChild(startButton);
      } else {
        actions.appendChild(
          makeButton("عضویت در لیگ", "button button-primary", async () => {
            if (!requireLogin()) return;
            try {
              const result = await request(`/${tournament.id}/join`, {
                method: "POST",
                body: {}
              });
              notify(result.message, "success");
              await loadTournaments();
              await loadTournamentDetails(tournament.id);
            } catch (error) {
              notify(error.message, "error");
            }
          })
        );
      }
    }

    card.append(heading, description, meta, actions);
    return card;
  }

  async function loadTournaments() {
    const container = $("tournaments-list");
    if (!container || state.loading) return;

    state.loading = true;
    container.textContent = "در حال دریافت لیگ‌ها...";

    try {
      const data = await request();
      state.tournaments = Array.isArray(data.tournaments)
        ? data.tournaments
        : [];

      container.innerHTML = "";

      if (state.tournaments.length === 0) {
        container.textContent = "هنوز لیگی ساخته نشده است؛ اولین لیگ را بسازید.";
        return;
      }

      state.tournaments.forEach((tournament) => {
        container.appendChild(renderTournamentCard(tournament));
      });
    } catch (error) {
      container.textContent = error.message;
    } finally {
      state.loading = false;
    }
  }

  function renderStandings(standings) {
    const container = $("tournament-standings");
    if (!container) return;

    container.innerHTML = "";

    if (!standings.length) {
      container.textContent = "هنوز بازیکنی ثبت‌نام نکرده است.";
      return;
    }

    const table = document.createElement("table");
    table.className = "tournament-table";

    const head = document.createElement("thead");
    const headerRow = document.createElement("tr");

    ["رتبه", "بازیکن", "بازی", "برد", "مساوی", "باخت", "امتیاز"].forEach((label) => {
      const cell = document.createElement("th");
      cell.textContent = label;
      headerRow.appendChild(cell);
    });

    head.appendChild(headerRow);

    const body = document.createElement("tbody");

    standings.forEach((player, index) => {
      const row = document.createElement("tr");
      const values = [
        String(index + 1),
        player.display_name || player.username,
        String(player.played),
        String(player.wins),
        String(player.draws),
        String(player.losses),
        String(player.points)
      ];

      values.forEach((value) => {
        const cell = document.createElement("td");
        cell.textContent = value;
        row.appendChild(cell);
      });

      body.appendChild(row);
    });

    table.append(head, body);
    container.appendChild(table);
  }

  function renderMatches(matches) {
    const container = $("tournament-matches");
    if (!container) return;

    container.innerHTML = "";

    if (!matches.length) {
      container.textContent = "برنامه مسابقات پس از شروع لیگ ساخته می‌شود.";
      return;
    }

    const currentUserId = state.currentUser?.id;

    matches.forEach((match) => {
      const item = document.createElement("article");
      item.className = "tournament-match";

      const round = document.createElement("strong");
      round.textContent = match.group_number ? `گروه ${match.group_number} · دور ${match.round_number}` : `دور ${match.round_number}`;

      const players = document.createElement("span");
      players.textContent =
        `${match.white_display_name || match.white_username}  مقابل  ` +
        `${match.black_display_name || match.black_username}`;

      const result = document.createElement("span");
      result.className = "tournament-match-result";
      result.textContent = match.status === "finished"
        ? (match.result === "draw"
            ? "مساوی"
            : match.result === "white_win"
              ? "برد سفید"
              : match.result === "black_win"
                ? "برد سیاه"
                : "پایان‌یافته")
        : "در انتظار بازی";

      item.append(round, players, result);

      const isPlayer =
        String(currentUserId) === String(match.white_player_id) ||
        String(currentUserId) === String(match.black_player_id);

      if (match.status !== "finished" && !isPlayer && match.room_code && match.is_live) {
        item.appendChild(makeButton("تماشای زنده", "button button-outline", () => {
          window.location.assign("/?room=" + encodeURIComponent(match.room_code) + "&spectator=1");
        }));
      }

      if (match.status !== "finished" && isPlayer && match.room_code) {
        item.appendChild(
          makeButton("ورود به مسابقه", "button button-primary", () => {
            window.location.assign(
              `/?room=${encodeURIComponent(match.room_code)}&joined=1`
            );
          })
        );
      }

      container.appendChild(item);
    });
  }

  function renderTournamentRoster(tournament, standings, bots) {
    const box = $("tournament-roster");
    const tools = $("tournament-owner-tools");
    if (!box || !tools) return;
    const isOwner = state.currentUser && String(state.currentUser.id) === String(tournament.owner_id);
    tools.classList.toggle("hidden", !isOwner || tournament.status !== "registration");
    box.replaceChildren();
    (standings || []).forEach((player) => {
      const row = document.createElement("article"); row.className = "tournament-match";
      const label = document.createElement("span"); label.textContent = player.display_name + " (@" + player.username + ")"; row.append(label);
      if (isOwner && tournament.status === "registration" && String(player.user_id) !== String(tournament.owner_id)) {
        row.append(makeButton("حذف", "button button-outline", async () => {
          try { await request("/" + tournament.id + "/players/" + player.user_id, {method:"DELETE"}); notify("بازیکن حذف شد.","success"); await loadTournamentDetails(tournament.id); await loadTournaments(); }
          catch (error) { notify(error.message,"error"); }
        }));
      }
      box.append(row);
    });
    (bots || []).forEach((bot) => {
      const row = document.createElement("article"); row.className = "tournament-match";
      const label = document.createElement("span"); label.textContent = bot.display_name + " · سطح " + bot.difficulty; row.append(label);
      if (isOwner && tournament.status === "registration") {
        const select = document.createElement("select");
        [1,2,3,4].forEach((level) => { const option = document.createElement("option"); option.value = String(level); option.textContent = ["آسان","متوسط","سخت","حرفه‌ای"][level-1]; option.selected = level === Number(bot.difficulty); select.append(option); });
        select.addEventListener("change", async () => { try { await request("/"+tournament.id+"/bots/"+bot.id,{method:"PATCH",body:{difficulty:Number(select.value)}}); await loadTournamentDetails(tournament.id); } catch(error) { notify(error.message,"error"); } });
        row.append(select, makeButton("حذف بات", "button button-outline", async () => { try { await request("/"+tournament.id+"/bots/"+bot.id,{method:"DELETE"}); await loadTournamentDetails(tournament.id); } catch(error) { notify(error.message,"error"); } }));
      }
      box.append(row);
    });
    const code = $("tournament-invite-code");
    if (code) code.textContent = isOwner && tournament.is_private ? "کد دعوت خصوصی: " + tournament.invite_code : "";
  }

  async function manageTournamentRoster(kind) {
    const id = state.activeTournamentId; if (!id) return;
    try {
      if (kind === "bot") await request("/"+id+"/bots",{method:"POST",body:{difficulty:Number($("tournament-bot-difficulty").value)}});
      if (kind === "player") { await request("/"+id+"/players",{method:"POST",body:{username:$("tournament-add-player-name").value.trim()}}); $("tournament-add-player-name").value=""; }
      if (kind === "invite") { await request("/"+id+"/invite",{method:"POST",body:{username:$("tournament-invite-player-name").value.trim()}}); $("tournament-invite-player-name").value=""; }
      notify("فهرست لیگ به‌روزرسانی شد.","success"); await loadTournamentDetails(id); await loadTournaments();
    } catch(error) { notify(error.message,"error"); }
  }
  function renderBotTournamentMatches(tournament, matches) {
    const box = $("tournament-bot-matches");
    if (!box) return;
    box.replaceChildren();
    const currentUserId = state.currentUser?.id;
    (matches || []).forEach((match) => {
      const row = document.createElement("article"); row.className = "tournament-match";
      const label = document.createElement("span");
      label.textContent = "دور " + match.round_number + " · " + (match.display_name || match.username) + " مقابل " + match.bot_name + " (سطح " + match.difficulty + ")";
      const result = document.createElement("span"); result.className = "tournament-match-result";
      result.textContent = match.status === "finished" ? (match.result === "user_win" ? "برد بازیکن" : match.result === "bot_win" ? "برد بات" : "مساوی") : "در انتظار بازی";
      row.append(label,result);
      if (match.status !== "finished" && String(currentUserId) === String(match.user_id)) {
        row.append(makeButton("شروع بازی با بات","button button-primary",()=>{
          window.location.assign("/?bot=1&level="+encodeURIComponent(match.difficulty)+"&tournamentId="+encodeURIComponent(tournament.id)+"&tournamentMatchId="+encodeURIComponent(match.id));
        }));
      }
      box.append(row);
    });
    if (!(matches || []).length) box.textContent = "مسابقه‌ای با بات برنامه‌ریزی نشده است.";
  }
  async function loadTournamentDetails(id, quiet = false) {
    try {
      const data = await request(`/${id}`);
      const tournament = data.tournament;
      state.activeTournamentId = String(id);

      $("tournament-detail-title").textContent = tournament.name;
      $("tournament-detail-meta").textContent =
        `${statusLabel(tournament.status)} · ` +
        `${tournament.participant_count}/${tournament.max_players} شرکت‌کننده · ` +
        `قالب: ${tournament.format === "single_elimination" ? "حذفی" : tournament.format === "groups" ? "گروهی" : "دوره‌ای"} · ` +
        `زمان بازی ${tournament.time_control}`;

      renderStandings(data.standings || []);
      renderMatches(data.matches || []);
      renderTournamentRoster(tournament, data.standings || [], data.bots || []);
      renderBotTournamentMatches(tournament, data.botMatches || []);

      $("tournament-details").classList.remove("hidden");
      if (!quiet) $("tournament-details").scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (error) {
      notify(error.message, "error");
    }
  }

  async function createTournament(event) {
    event.preventDefault();
    if (!requireLogin()) return;

    const form = $("create-tournament-form");
    const submit = form?.querySelector("button[type='submit']");
    if (submit) submit.disabled = true;

    const formData = new FormData(form);

    try {
      const result = await request("", {
        method: "POST",
        body: {
          name: formData.get("name"),
          description: formData.get("description"),
          maxPlayers: Number(formData.get("maxPlayers")),
          timeControl: formData.get("timeControl"),
          format: formData.get("format"),
          isPrivate: formData.get("privacy") === "private",
          category: "league"
        }
      });

      form.reset();
      notify(result.message, "success");
      await loadTournaments();
      await loadTournamentDetails(result.tournament.id);
    } catch (error) {
      notify(error.message, "error");
    } finally {
      if (submit) submit.disabled = false;
    }
  }

  async function joinPrivateTournament(event) {
    event.preventDefault();
    if (!requireLogin()) return;
    const inviteCode = $("private-tournament-code")?.value.trim().toUpperCase();
    try {
      const result = await request("/join-by-code", {method:"POST",body:{inviteCode}});
      notify(result.message,"success");
      $("private-tournament-code").value = "";
      await loadTournaments();
      await loadTournamentDetails(result.tournamentId);
    } catch(error) { notify(error.message,"error"); }
  }
  async function loadTournamentInvites() {
    const box = $("tournament-invites-inbox");
    if (!box) return;
    if (!window.AtomicAuth?.isLoggedIn) {
      box.textContent = "برای دیدن دعوت‌های لیگ وارد حساب شو.";
      return;
    }
    box.textContent = "در حال دریافت دعوت‌های لیگ...";
    try {
      const response = await fetch(API + "/invites/inbox", { credentials: "same-origin" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "دریافت دعوت‌ها ناموفق بود.");
      const invites = data.invites || [];
      box.replaceChildren();
      if (!invites.length) {
        box.textContent = "دعوت لیگ جدیدی نداری.";
        return;
      }
      invites.forEach(invite => {
        const row = document.createElement("article");
        row.className = "tournament-match";
        const label = document.createElement("strong");
        label.textContent = invite.name;
        const respond = async action => {
          try {
            const result = await fetch(API + "/invites/" + invite.id + "/respond", {
              method: "POST",
              credentials: "same-origin",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ action })
            });
            const payload = await result.json().catch(() => ({}));
            if (!result.ok) throw new Error(payload.error || "عملیات ناموفق بود.");
            notify(payload.message || "دعوت به‌روزرسانی شد.", "success");
            await loadTournamentInvites();
            await loadTournaments();
          } catch (error) {
            notify(error.message, "error");
          }
        };
        row.append(
          label,
          makeButton("قبول دعوت", "button button-primary", () => respond("accept")),
          makeButton("رد دعوت", "button button-outline", () => respond("reject"))
        );
        box.append(row);
      });
    } catch (error) {
      box.textContent = error.message;
    }
  }

  async function initialize() {
    $("create-tournament-form")?.addEventListener("submit", createTournament);
    $("join-private-tournament-form")?.addEventListener("submit", joinPrivateTournament);
    $("tournament-add-bot")?.addEventListener("click", () => manageTournamentRoster("bot"));
    $("tournament-add-player-form")?.addEventListener("submit", (event) => { event.preventDefault(); manageTournamentRoster("player"); });
    $("tournament-invite-player-form")?.addEventListener("submit", (event) => { event.preventDefault(); manageTournamentRoster("invite"); });
    $("refresh-tournaments-button")?.addEventListener("click", loadTournaments);
    $("close-tournament-details")?.addEventListener("click", () => {
      $("tournament-details")?.classList.add("hidden");
    });

    window.addEventListener("atomic:auth-changed", async (event) => {
      state.currentUser = event.detail?.user || null;
      await loadTournaments();
      await loadTournamentInvites();
      if (state.activeTournamentId) {
        await loadTournamentDetails(state.activeTournamentId);
      }
    });

    if (window.AtomicAuth?.loadCurrentUser) {
      state.currentUser = await window.AtomicAuth.loadCurrentUser();
    }

    await loadTournaments();
    await loadTournamentInvites();
    window.setInterval(() => {
      if (state.activeTournamentId && document.visibilityState === "visible") {
        loadTournamentDetails(state.activeTournamentId, true);
      }
    }, 15000);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initialize);
  } else {
    initialize();
  }

  window.AtomicTournaments = {
    refresh: loadTournaments,
    refreshInvites: loadTournamentInvites,
    open: loadTournamentDetails
  };
})();
