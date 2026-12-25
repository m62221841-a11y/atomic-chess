"use strict";

(() => {
  const $ = (id, root = document) => root.getElementById(id);
  const API = "/api/admin";
  const root = $("admin-panel-content");
  const menu = $("admin-sidebar-link");
  const section = $("admin-panel");

  const state = {
    tab: "overview",
    selectedUser: null,
    selectedTournament: null,
    selectedClub: null,
    rankingKey: "global"
  };

  const tabs = [
    ["overview", "داشبورد"],
    ["users", "کاربران و بن"],
    ["news", "اخبار و اطلاعیه"],
    ["tournaments", "جام اتمیک"],
    ["rankings", "رتبه‌بندی"],
    ["clubs", "کلن‌ها"],
    ["reports", "گزارش کاربران"],
    ["club-reports", "گزارش کلن‌ها"],
    ["audit", "سوابق مدیران"]
  ];

  function toast(message, type = "info") {
    if (typeof window.showToast === "function") window.showToast(message, type);
    else console.log(message);
  }

  async function request(path, method = "GET", body) {
    const response = await fetch(API + path, {
      method,
      credentials: "same-origin",
      cache: "no-store",
      headers: body === undefined ? { Accept: "application/json" } :
        { "Content-Type": "application/json", Accept: "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || data.message || "درخواست ناموفق بود.");
    return data;
  }

  function el(tag, value = "", className = "") {
    const node = document.createElement(tag);
    if (value !== null && value !== undefined) node.textContent = String(value);
    if (className) node.className = className;
    return node;
  }

  function button(label, action, className = "button button-outline") {
    const node = el("button", label, className);
    node.type = "button";
    node.addEventListener("click", action);
    return node;
  }

  function panel(title, description = "") {
    const box = el("section", "", "admin-card");
    box.append(el("h3", title));
    if (description) box.append(el("p", description, "admin-muted"));
    return box;
  }

  function inputField(labelText, type = "text", value = "", placeholder = "") {
    const wrap = el("label", "", "admin-field");
    wrap.append(el("span", labelText));
    const input = document.createElement(type === "textarea" ? "textarea" : "input");
    if (type !== "textarea") input.type = type;
    input.value = value || "";
    input.placeholder = placeholder;
    if (type === "textarea") input.rows = 3;
    wrap.append(input);
    return { wrap, input };
  }

  function selectField(labelText, items, value) {
    const wrap = el("label", "", "admin-field");
    wrap.append(el("span", labelText));
    const select = document.createElement("select");
    items.forEach(item => {
      const option = document.createElement("option");
      option.value = item[0];
      option.textContent = item[1];
      select.append(option);
    });
    if (value !== undefined) select.value = value;
    wrap.append(select);
    return { wrap, input: select };
  }

  function grid(...nodes) {
    const box = el("div", "", "admin-form-grid");
    nodes.forEach(node => box.append(node.wrap || node));
    return box;
  }

  function table(headers, rows) {
    const wrap = el("div", "", "admin-table-wrap");
    const tableNode = document.createElement("table");
    tableNode.className = "admin-table";
    const thead = document.createElement("thead");
    const headRow = document.createElement("tr");
    headers.forEach(header => headRow.append(el("th", header)));
    thead.append(headRow);
    const tbody = document.createElement("tbody");
    rows.forEach(row => {
      const tr = document.createElement("tr");
      row.forEach(value => {
        const td = document.createElement("td");
        if (value instanceof Node) td.append(value);
        else td.textContent = value === null || value === undefined ? "—" : String(value);
        tr.append(td);
      });
      tbody.append(tr);
    });
    tableNode.append(thead, tbody);
    wrap.append(tableNode);
    return wrap;
  }

  function date(value) {
    if (!value) return "—";
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? String(value) : parsed.toLocaleString("fa-IR");
  }

  function statusLabel(value) {
    const labels = {
      pending: "در انتظار بررسی", reviewing: "در حال بررسی",
      resolved: "رسیدگی‌شده", rejected: "ردشده",
      registration: "ثبت‌نام", in_progress: "در حال برگزاری",
      completed: "پایان‌یافته", cancelled: "متوقف‌شده",
      banned: "بن‌شده", unbanned: "رفع بن", expired: "بن منقضی‌شده"
    };
    return labels[value] || value || "—";
  }

  function setStatus(message) {
    if (!root) return;
    root.replaceChildren(el("p", message, "admin-muted"));
  }

  function renderTabs() {
    const tabsNode = $("admin-tabs");
    if (!tabsNode) return;
    tabsNode.replaceChildren();
    tabs.forEach(([key, title]) => {
      const tab = button(title, () => openTab(key), "admin-tab" + (state.tab === key ? " active" : ""));
      tab.setAttribute("aria-pressed", state.tab === key ? "true" : "false");
      tabsNode.append(tab);
    });
  }

  function renderBase() {
    if (!root) return;
    root.replaceChildren();
    renderTabs();
  }

  async function openTab(key) {
    state.tab = key;
    renderBase();
    const loaders = {
      overview: loadOverview, users: loadUsers, news: loadNews,
      tournaments: loadTournaments, rankings: loadRankings, clubs: loadClubs,
      reports: () => loadReports("reports"), "club-reports": () => loadReports("club-reports"),
      audit: loadAudit
    };
    try {
      await (loaders[key] || loadOverview)();
    } catch (error) {
      setStatus(error.message);
    }
  }

  async function loadOverview() {
    setStatus("در حال دریافت آمار...");
    const data = await request("/overview");
    root.replaceChildren();
    const stats = data.stats || {};
    const metrics = [
      ["کاربران", stats.users], ["کاربران مجاز", stats.allowed_users],
      ["کاربران فعال ۳۰ روز", stats.active_players_30d], ["کل بازی‌ها", stats.games],
      ["بازی‌های زنده", stats.live_games], ["مسابقات", stats.tournaments],
      ["کلن‌ها", stats.clubs], ["گزارش‌های در انتظار", stats.pending_reports]
    ];
    const cards = el("div", "", "admin-stats-grid");
    metrics.forEach(([name, value]) => {
      const card = el("article", "", "admin-stat");
      card.append(el("span", name), el("strong", Number(value || 0).toLocaleString("fa-IR")));
      cards.append(card);
    });
    root.append(cards);
    const registrations = panel("ثبت‌نام‌های اخیر");
    registrations.append(table(["نام کاربری", "نام نمایشی", "تاریخ"], (data.recentRegistrations || []).map(user =>
      [user.username, user.display_name, date(user.created_at)])));
    root.append(registrations);
    const recentGames = panel("بازی‌های اخیر");
    recentGames.append(table(["سفید", "سیاه", "وضعیت", "نتیجه", "تاریخ"], (data.recentGames || []).map(game =>
      [game.white_username, game.black_username, statusLabel(game.status), game.result, date(game.created_at)])));
    root.append(recentGames);
    const actions = panel("آخرین اقدامات مدیریتی");
    actions.append(table(["مدیر", "اقدام", "موضوع", "دلیل", "زمان"], (data.recentAdminActions || []).map(item =>
      [item.admin_username, item.action, item.target_type + " " + (item.target_id || ""), item.reason, date(item.created_at)])));
    root.append(actions);
  }

  async function loadUsers(query = "") {
    setStatus("در حال دریافت کاربران...");
    const data = await request("/users?q=" + encodeURIComponent(query));
    root.replaceChildren();
    const search = inputField("جست‌وجوی نام کاربری، نام نمایشی یا ایمیل");
    search.input.value = query;
    const searchButton = button("جست‌وجو", () => loadUsers(search.input.value), "button button-primary");
    const searchCard = panel("جست‌وجوی کاربران");
    searchCard.append(grid(search, searchButton));
    root.append(searchCard);
    const list = panel("فهرست کاربران");
    const rows = (data.users || []).map(user => {
      const view = button("مشاهده", () => viewUser(user.id), "button button-outline admin-small-button");
      return [user.username, user.display_name, user.rating, statusLabel(user.is_banned ? "banned" : "active"), date(user.ban_expires_at), view];
    });
    list.append(table(["نام کاربری", "نام نمایشی", "امتیاز", "وضعیت", "پایان بن", "جزئیات"], rows));
    root.append(list);
    if (state.selectedUser) await viewUser(state.selectedUser, false);
  }

  async function viewUser(id, updateState = true) {
    const data = await request("/users/" + encodeURIComponent(id));
    if (updateState) state.selectedUser = id;
    const old = $("admin-selected-user");
    if (old) old.remove();
    const user = data.user;
    const box = panel("پرونده کاربر @" + user.username, "شناسه: " + user.id + " · عضویت: " + date(user.created_at));
    box.id = "admin-selected-user";
    box.append(el("p", "امتیاز: " + user.rating + " · بازی‌ها: " + user.games_played + " · برد: " + user.games_won));
    box.append(el("p", "وضعیت: " + (user.is_banned ? "بن‌شده" : "مجاز") +
      (user.ban_reason ? " · دلیل: " + user.ban_reason : "") +
      (user.ban_expires_at ? " · پایان: " + date(user.ban_expires_at) : "")));
    const duration = selectField("مدت بن", [["","دائم"],["1","۱ ساعت"],["24","۲۴ ساعت"],["168","۷ روز"],["720","۳۰ روز"],["8760","یک سال"]]);
    const reason = inputField("دلیل بن", "textarea", "");
    const ban = button("ثبت بن", async () => {
      if (!reason.input.value.trim()) return toast("دلیل بن را وارد کن.", "error");
      if (!confirm("بن این حساب ثبت شود؟")) return;
      await runAction(async () => {
        await request("/users/" + id + "/ban", "POST", {
          reason: reason.input.value.trim(),
          durationHours: duration.input.value === "" ? null : Number(duration.input.value)
        });
        toast("بن ثبت شد.", "success");
        await viewUser(id);
        await loadUsers();
      });
    }, "button button-danger");
    const unbanReason = inputField("دلیل رفع بن", "text", "رفع بن توسط مدیر");
    const unban = button("رفع بن", async () => {
      if (!confirm("بن این کاربر برداشته شود؟")) return;
      await runAction(async () => {
        await request("/users/" + id + "/ban", "DELETE", { reason: unbanReason.input.value });
        toast("بن برداشته شد.", "success");
        await viewUser(id);
        await loadUsers();
      });
    });
    const deleteUser = button("حذف کامل حساب کاربر", async () => {
      if (!confirm("این عملیات برگشت‌ناپذیر است و اطلاعات وابسته به حساب حذف می‌شوند. ادامه می‌دهی؟")) return;
      const typed = prompt("برای تأیید نهایی، نام کاربری دقیق را وارد کن: @" + user.username);
      if (typed === null) return;
      await runAction(async () => {
        await request("/users/" + id, "DELETE", {
          confirmUsername: typed.trim(), reason: "حذف حساب توسط مدیر سایت"
        });
        state.selectedUser = null;
        toast("حساب حذف شد.", "success");
        await loadUsers();
      });
    }, "button button-danger");
    box.append(grid(duration, reason, ban, unbanReason, unban, deleteUser));
    box.append(panelWithTable("بازی‌های اخیر", ["شناسه", "سفید", "سیاه", "نتیجه", "تاریخ"],
      (data.games || []).map(item => [item.id, item.white_username, item.black_username, item.result, date(item.created_at)])));
    box.append(panelWithTable("تاریخچه رده‌بندی", ["امتیاز قبلی", "امتیاز جدید", "تاریخ"],
      (data.ratingHistory || []).map(item => [item.old_rating, item.new_rating, date(item.created_at)])));
    box.append(panelWithTable("تاریخچه بن", ["عملیات", "دلیل", "پایان", "مدیر", "تاریخ"],
      (data.banHistory || []).map(item => [statusLabel(item.action), item.reason, date(item.expires_at), item.admin_username, date(item.created_at)])));
    root.append(box);
  }

  function panelWithTable(title, headers, rows) {
    const box = el("section", "", "admin-subcard");
    box.append(el("h4", title));
    box.append(table(headers, rows));
    return box;
  }

  async function runAction(action) {
    try { await action(); }
    catch (error) { toast(error.message, "error"); }
  }

  async function loadNews() {
    setStatus("در حال دریافت خبرها...");
    const data = await request("/news");
    root.replaceChildren();
    const title = inputField("عنوان خبر");
    const body = inputField("متن خبر", "textarea");
    const image = inputField("پیوند تصویر HTTPS (اختیاری)", "url");
    let editingId = null;
    const form = panel("ثبت یا ویرایش خبر");
    const save = button("انتشار خبر", async () => {
      if (!title.input.value.trim() || !body.input.value.trim()) return toast("عنوان و متن خبر لازم است.", "error");
      await runAction(async () => {
        await request(editingId ? "/news/" + editingId : "/news", editingId ? "PATCH" : "POST", {
          title: title.input.value.trim(), body: body.input.value.trim(), imageUrl: image.input.value.trim()
        });
        toast(editingId ? "خبر ویرایش شد." : "خبر منتشر شد.", "success");
        editingId = null; title.input.value = ""; body.input.value = ""; image.input.value = "";
        save.textContent = "انتشار خبر";
        await loadNews();
      });
    }, "button button-primary");
    form.append(grid(title, body, image, save));
    const announcementTitle = inputField("عنوان اطلاعیه برای همه کاربران");
    const announcementBody = inputField("متن اطلاعیه", "textarea");
    const sendAnnouncement = button("ارسال اطلاعیه برای همه", async () => {
      if (!confirm("این اطلاعیه برای همه کاربران ارسال شود؟")) return;
      await runAction(async () => {
        const result = await request("/announcements", "POST", {
          title: announcementTitle.input.value, body: announcementBody.input.value
        });
        toast("اطلاعیه برای " + result.recipientCount + " کاربر ارسال شد.", "success");
        announcementTitle.input.value = ""; announcementBody.input.value = "";
      });
    }, "button button-outline");
    const announcement = panel("اطلاعیه سراسری");
    announcement.append(grid(announcementTitle, announcementBody, sendAnnouncement));
    root.append(form, announcement);
    const list = panel("خبرهای منتشرشده");
    (data.posts || []).forEach(post => {
      const item = el("article", "", "admin-list-item");
      item.append(el("strong", post.title), el("p", post.body));
      if (post.image_url) {
        const link = document.createElement("a");
        link.href = post.image_url; link.target = "_blank"; link.rel = "noopener noreferrer";
        link.textContent = "مشاهده تصویر";
        item.append(link);
      }
      item.append(el("small", date(post.created_at)));
      const edit = button("ویرایش", () => {
        editingId = post.id; title.input.value = post.title; body.input.value = post.body;
        image.input.value = post.image_url || ""; save.textContent = "ذخیره ویرایش";
        form.scrollIntoView({ behavior: "smooth", block: "start" });
      });
      const remove = button("حذف", async () => {
        if (!confirm("این خبر حذف شود؟")) return;
        await runAction(async () => { await request("/news/" + post.id, "DELETE"); toast("خبر حذف شد."); await loadNews(); });
      }, "button button-danger");
      item.append(edit, remove);
      list.append(item);
    });
    root.append(list);
  }

  async function loadTournaments() {
    setStatus("در حال دریافت جام‌ها...");
    const data = await request("/tournaments");
    root.replaceChildren();
    const name = inputField("نام جام", "text", "جام اتمیک");
    const desc = inputField("توضیحات کوتاه");
    const capacity = selectField("ظرفیت", [["4","۴"],["6","۶"],["8","۸"],["10","۱۰"],["12","۱۲"]], "8");
    const time = selectField("زمان بازی", [["3+0","۳+۰"],["3+2","۳+۲"],["5+0","۵+۰"],["5+3","۵+۳"],["10+0","۱۰+۰"],["10+5","۱۰+۵"],["15+10","۱۵+۱۰"],["30+0","۳۰ دقیقه"]], "10+0");
    const format = selectField("قالب", [["round_robin","دوره‌ای"],["single_elimination","حذفی"],["groups","گروهی"]]);
    const scheduled = inputField("زمان شروع (اختیاری)", "datetime-local");
    const create = button("ساخت جام اتمیک", async () => {
      await runAction(async () => {
        const scheduledAt = scheduled.input.value ? new Date(scheduled.input.value).toISOString() : null;
        const result = await request("/tournaments/atomic-cup", "POST", {
          name: name.input.value, description: desc.input.value,
          maxPlayers: Number(capacity.input.value), timeControl: time.input.value,
          format: format.input.value, scheduledAt
        });
        toast(result.message || "جام ساخته شد.", "success");
        await loadTournaments();
      });
    }, "button button-primary");
    const form = panel("ساخت جام اتمیک ویژه @mannan", "جام‌ها در این پنل رایگان ساخته می‌شوند.");
    form.append(grid(name, desc, capacity, time, format, scheduled, create));
    root.append(form);
    const list = panel("فهرست جام‌ها و مسابقات");
    (data.tournaments || []).forEach(tournament => {
      const item = el("article", "", "admin-list-item");
      item.append(el("strong", tournament.name),
        el("p", statusLabel(tournament.status) + " · " +
          (tournament.participant_count || 0) + "/" + tournament.max_players + " نفر · " +
          tournament.time_control + " · " + date(tournament.scheduled_at)));
      item.append(button("مدیریت شرکت‌کنندگان و نتایج", () => viewTournament(tournament.id)));
      if (["registration", "in_progress"].includes(tournament.status)) {
        item.append(button("توقف جام", async () => {
          if (!confirm("جام متوقف شود؟")) return;
          await runAction(async () => { await request("/tournaments/" + tournament.id + "/status", "PATCH", { action: "stop", reason: "توقف توسط مدیر" }); await loadTournaments(); });
        }, "button button-danger"));
      }
      list.append(item);
    });
    root.append(list);
  }

  async function viewTournament(id) {
    state.selectedTournament = id;
    const data = await request("/tournaments/" + id);
    const old = $("admin-tournament-details");
    if (old) old.remove();
    const tournament = data.tournament;
    const box = panel("مدیریت جام: " + tournament.name, statusLabel(tournament.status));
    box.id = "admin-tournament-details";
    const playerName = inputField("نام کاربری برای افزودن شرکت‌کننده");
    const add = button("افزودن", async () => {
      await runAction(async () => { await request("/tournaments/" + id + "/players", "POST", { username: playerName.input.value }); await loadTournaments(); await viewTournament(id); });
    });
    box.append(grid(playerName, add));
    box.append(panelWithTable("شرکت‌کنندگان", ["نام کاربری", "نام نمایشی", "امتیاز", "عملیات"],
      (data.players || []).map(player => [player.username, player.display_name, player.rating,
        button("حذف", async () => {
          if (!confirm("این شرکت‌کننده از جام حذف شود؟")) return;
          await runAction(async () => { await request("/tournaments/" + id + "/players/" + player.user_id, "DELETE"); await loadTournaments(); await viewTournament(id); });
        }, "button button-danger admin-small-button")])));
    box.append(panelWithTable("نتایج مسابقات", ["دور", "بازیکن سفید", "بازیکن سیاه", "وضعیت", "نتیجه", "تغییر نتیجه"],
      (data.matches || []).map(match => {
        const resultSelect = selectField("",
          [["white_win","برد سفید"],["black_win","برد سیاه"],["draw","مساوی"]],
          match.result || "draw");
        const reason = inputField("دلیل", "text");
        const save = button("ثبت نتیجه", async () => {
          if (reason.input.value.trim().length < 3) return toast("دلیل تغییر نتیجه را وارد کن.", "error");
          if (!confirm("نتیجه این مسابقه تغییر کند؟")) return;
          await runAction(async () => {
            await request("/tournaments/" + id + "/matches/" + match.id + "/result", "PATCH",
              { result: resultSelect.input.value, reason: reason.input.value.trim() });
            await viewTournament(id);
          });
        }, "button button-primary admin-small-button");
        return [match.round_number, match.white_username, match.black_username,
          statusLabel(match.status), match.result || "—", grid(resultSelect, reason, save)];
      })));
    if (tournament.status === "registration") {
      const start = button("شروع جام", async () => {
        if (!confirm("با شروع جام ثبت‌نام بسته و مسابقات ساخته می‌شوند. ادامه؟")) return;
        await runAction(async () => {
          const result = await request("/tournaments/" + id + "/start", "POST", {});
          toast(result.message || "جام شروع شد.", "success");
          await loadTournaments(); await viewTournament(id);
        });
      }, "button button-primary");
      box.append(start);
    }
    root.append(box);
    box.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function loadRankings() {
    root.replaceChildren();
    const key = selectField("بخش رتبه‌بندی", [["global","رتبه‌بندی کلی"],["seasonal","فصل جاری"]], state.rankingKey);
    key.input.addEventListener("change", () => { state.rankingKey = key.input.value; loadRankings(); });
    const username = inputField("نام کاربری بازیکن");
    const reason = inputField("دلیل حذف از این بخش", "textarea");
    const add = button("حذف فقط از همین بخش", async () => {
      if (!reason.input.value.trim()) return toast("دلیل را وارد کن.", "error");
      await runAction(async () => {
        await request("/rankings/exclusions", "POST", {
          rankingKey: state.rankingKey, username: username.input.value.trim(), reason: reason.input.value.trim()
        });
        toast("بازیکن فقط از این بخش حذف شد.", "success"); await loadRankings();
      });
    }, "button button-primary");
    const form = panel("مدیریت حذف بازیکنان از رده‌بندی",
      "تغییر در رده‌بندی کلی روی فصل و سایر بخش‌ها اثر نمی‌گذارد و برعکس.");
    form.append(grid(key, username, reason, add));
    root.append(form);
    const rankingData = await request("/rankings/players?key=" + encodeURIComponent(state.rankingKey));
    const playersPanel = panel(
      state.rankingKey === "global" ? "جدول کامل رتبه‌بندی کلی" : "جدول کامل رتبه‌بندی فصل جاری",
      rankingData.seasonKey ? "فصل " + rankingData.seasonKey : "مرتب‌شده بر اساس امتیاز"
    );
    playersPanel.append(table(
      ["رتبه", "نام کاربری", "نام نمایشی", "امتیاز", "بازی‌ها", "بردها"],
      (rankingData.players || []).map((player, index) => [
        index + 1, player.username, player.display_name, player.rating,
        state.rankingKey === "global" ? player.games_played : player.played,
        state.rankingKey === "global" ? player.games_won : player.wins
      ])
    ));
    root.append(playersPanel);
    const data = await request("/rankings/exclusions?key=" + encodeURIComponent(state.rankingKey));
    const list = panel("بازیکنان حذف‌شده از " + (state.rankingKey === "global" ? "رتبه‌بندی کلی" : "فصل جاری"));
    list.append(table(["کاربر", "دلیل", "تاریخ", "عملیات"], (data.exclusions || []).map(item => [
      item.username, item.reason, date(item.created_at),
      button("بازگرداندن", async () => {
        await runAction(async () => { await request("/rankings/exclusions/" + state.rankingKey + "/" + item.user_id, "DELETE"); await loadRankings(); });
      }, "button button-outline admin-small-button")
    ])));
    root.append(list);
    const history = await request("/rankings/history?key=" + encodeURIComponent(state.rankingKey));
    const historyPanel = panel("سابقه تغییرات همین بخش");
    historyPanel.append(table(["عملیات", "شناسه بازیکن", "دلیل", "مدیر", "زمان"],
      (history.history || []).map(item => [
        item.action === "ranking_player_excluded" ? "حذف از رده‌بندی" : "بازگردانی",
        item.details?.userId || "—", item.reason, item.admin_username, date(item.created_at)
      ])));
    root.append(historyPanel);
  }

  async function loadClubs() {
    setStatus("در حال دریافت کلن‌ها...");
    const data = await request("/clubs");
    root.replaceChildren();
    const list = panel("همه کلن‌ها");
    (data.clubs || []).forEach(club => {
      const item = el("article", "", "admin-list-item");
      item.append(el("strong", club.name),
        el("p", club.description || "بدون توضیحات"),
        el("small", "رهبر: @" + (club.owner_username || "—") + " · اعضا: " + club.member_count + " · " + club.visibility));
      item.append(button("مدیریت اعضا", () => viewClub(club.id)));
      item.append(button("حذف کلن", async () => {
        const typed = prompt("برای تأیید حذف، نام دقیق کلن را وارد کن: " + club.name);
        if (typed === null) return;
        await runAction(async () => { await request("/clubs/" + club.id, "DELETE", { confirmName: typed }); toast("کلن حذف شد."); await loadClubs(); });
      }, "button button-danger"));
      list.append(item);
    });
    root.append(list);
  }

  async function viewClub(id) {
    state.selectedClub = id;
    const data = await request("/clubs/" + id + "/members");
    const old = $("admin-club-details");
    if (old) old.remove();
    const box = panel("اعضای کلن");
    box.id = "admin-club-details";
    const leader = selectField("رهبر جدید", (data.members || []).map(member => [String(member.user_id), "@" + member.username]));
    const changeLeader = button("تغییر رهبر", async () => {
      if (!confirm("رهبر کلن تغییر کند؟")) return;
      await runAction(async () => { await request("/clubs/" + id + "/leader", "PATCH", { userId: leader.input.value }); toast("رهبر کلن تغییر کرد."); await loadClubs(); await viewClub(id); });
    });
    box.append(grid(leader, changeLeader));
    box.append(table(["نام کاربری", "نقش", "امتیاز", "عملیات"], (data.members || []).map(member => [
      member.username, member.role, member.rating,
      button("حذف عضو", async () => {
        if (!confirm("این عضو از کلن حذف شود؟")) return;
        await runAction(async () => { await request("/clubs/" + id + "/members/" + member.user_id, "DELETE", { reason: "حذف توسط مدیر سایت" }); await loadClubs(); await viewClub(id); });
      }, "button button-danger admin-small-button")
    ])));
    root.append(box);
  }

  async function loadReports(kind) {
    setStatus("در حال دریافت گزارش‌ها...");
    const endpoint = kind === "club-reports" ? "/club-reports" : "/reports";
    const data = await request(endpoint);
    root.replaceChildren();
    const box = panel(kind === "club-reports" ? "گزارش‌های کلن‌ها" : "گزارش‌های کاربران");
    const rows = (data.reports || []).map(report => {
      const subject = kind === "club-reports"
        ? (report.club_name || "کلن حذف‌شده")
        : (report.reported_username || "کاربر حذف‌شده");
      const action = selectField("وضعیت", [["reviewing","در حال بررسی"],["resolved","رسیدگی‌شده"],["rejected","ردشده"]], report.status === "pending" ? "reviewing" : report.status);
      const note = inputField("یادداشت مدیر");
      const save = button("ذخیره وضعیت", async () => {
        await runAction(async () => {
          await request(endpoint + "/" + report.id, "PATCH", { status: action.input.value, reason: note.input.value });
          toast("گزارش به‌روزرسانی شد."); await loadReports(kind);
        });
      }, "button button-primary admin-small-button");
      const details = el("div", "", "admin-report-details");
      details.append(el("strong", subject),
        el("p", report.reason + (report.details ? " · " + report.details : "")),
        el("small", "گزارش‌دهنده: @" + (report.reporter_username || "ناشناس") + " · " + date(report.created_at)));
      return [details, statusLabel(report.status), grid(action, note, save)];
    });
    box.append(table(["گزارش", "وضعیت", "رسیدگی"], rows));
    root.append(box);
  }

  async function loadAudit() {
    setStatus("در حال دریافت سوابق...");
    const data = await request("/audit");
    root.replaceChildren();
    const box = panel("تاریخچه همه اقدامات مدیریتی");
    box.append(table(["مدیر", "اقدام", "موضوع", "شناسه", "دلیل", "جزئیات", "زمان"],
      (data.actions || []).map(item => [
        item.admin_username || "سامانه", item.action, item.target_type, item.target_id,
        item.reason, JSON.stringify(item.details || {}), date(item.created_at)
      ])));
    root.append(box);
  }

  function setAdminVisibility(user) {
    const allowed = Boolean(user?.is_admin);
    if (menu) menu.classList.toggle("hidden", !allowed);
    if (section) section.hidden = !allowed;
    if (!allowed && state.tab !== "overview") state.tab = "overview";
  }

  function initialize() {
    $("admin-refresh-button")?.addEventListener("click", () => openTab(state.tab));
    const user = window.AtomicAuth?.currentUser || null;
    setAdminVisibility(user);
    if (user?.is_admin) openTab(state.tab);
    window.addEventListener("atomic:user-rendered", event => {
      const nextUser = event.detail?.user || null;
      setAdminVisibility(nextUser);
    });
    window.addEventListener("atomic:auth-changed", event => {
      const nextUser = event.detail?.user || null;
      setAdminVisibility(nextUser);
      if (nextUser?.is_admin) openTab("overview");
      else if (section) section.hidden = true;
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initialize);
  } else {
    initialize();
  }
})();
