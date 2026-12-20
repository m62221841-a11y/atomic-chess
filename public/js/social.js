"use strict";

(() => {
  const API = "/api/social";
  const ADMIN = "/api/admin";
  const $ = (id) => document.getElementById(id);
  const state = { user: null, busy: false };

  function notify(message, type = "info") {
    if (typeof window.showToast === "function") window.showToast(message, type);
    else console.log(\`[\${type}] \${message}\`);
  }

  async function request(url, options = {}) {
    const response = await fetch(url, {
      method: options.method || "GET",
      credentials: "same-origin",
      headers: options.body
        ? { "Content-Type": "application/json" }
        : undefined,
      body: options.body ? JSON.stringify(options.body) : undefined
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || data.message || "درخواست ناموفق بود.");
    return data;
  }

  function empty(container, message) {
    if (container) container.textContent = message;
  }

  function makeButton(label, className, handler) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = className || "button button-outline";
    button.textContent = label;
    button.addEventListener("click", handler);
    return button;
  }

  function makeUserCard(user, actions = []) {
    const card = document.createElement("article");
    card.className = "social-item";
    const name = document.createElement("strong");
    name.textContent = user.display_name || user.username || "بازیکن";
    const meta = document.createElement("span");
    meta.textContent = \`@\${user.username || ""} · \${user.rating ?? 1200} امتیاز\`;
    const actionBox = document.createElement("div");
    actionBox.className = "social-item-actions";
    for (const action of actions) actionBox.appendChild(action);
    card.append(name, meta, actionBox);
    return card;
  }

  async function searchPlayers(event) {
    event?.preventDefault();
    const query = $("player-search-input")?.value.trim() || "";
    const container = $("player-search-results");
    if (query.length < 2) {
      empty(container, "برای جست‌وجو حداقل دو نویسه وارد کن.");
      return;
    }
    empty(container, "در حال جست‌وجو...");
    try {
      const data = await request(\`/api/users/search?q=\${encodeURIComponent(query)}\`);
      container.replaceChildren();
      if (!data.users?.length) {
        empty(container, "بازیکنی با این مشخصات پیدا نشد.");
        return;
      }
      for (const user of data.users) {
        const add = makeButton("افزودن دوست", "button button-primary", async () => {
          try {
            const result = await request(\`\${API}/friends/request\`, {
              method: "POST",
              body: { username: user.username }
            });
            notify(result.message, "success");
            await loadFriends();
          } catch (error) {
            notify(error.message, "error");
          }
        });
        const report = makeButton("گزارش بازیکن", "button button-outline", async () => {
          const reason = window.prompt("موضوع گزارش را بنویس (۳ تا ۱۰۰ نویسه):");
          if (reason === null) return;
          const details = window.prompt("توضیحات تکمیلی (اختیاری):") || "";
          try {
            const result = await request(\`\${API}/reports\`, {
              method: "POST",
              body: { username: user.username, reason, details }
            });
            notify(result.message, "success");
          } catch (error) {
            notify(error.message, "error");
          }
        });
        container.appendChild(makeUserCard(user, [add, report]));
      }
    } catch (error) {
      empty(container, error.message);
    }
  }

  async function loadFriends() {
    if (!state.user) return;
    try {
      const data = await request(\`\${API}/friends\`);
      const friends = $("friends-list");
      const incoming = $("friend-incoming-list");
      const outgoing = $("friend-outgoing-list");
      friends?.replaceChildren();
      incoming?.replaceChildren();
      outgoing?.replaceChildren();

      if (!data.friends?.length) empty(friends, "هنوز دوستی ثبت نشده است.");
      for (const user of data.friends || []) {
        friends.appendChild(makeUserCard(user));
      }

      if (!data.incomingRequests?.length) empty(incoming, "درخواست دریافتی وجود ندارد.");
      for (const requestItem of data.incomingRequests || []) {
        const accept = makeButton("پذیرفتن", "button button-primary", async () => {
          await respondFriend(requestItem.id, true);
        });
        const decline = makeButton("رد کردن", "button button-outline", async () => {
          await respondFriend(requestItem.id, false);
        });
        incoming.appendChild(makeUserCard(requestItem, [accept, decline]));
      }

      if (!data.outgoingRequests?.length) empty(outgoing, "درخواست ارسالی وجود ندارد.");
      for (const requestItem of data.outgoingRequests || []) {
        outgoing.appendChild(makeUserCard(requestItem, []));
      }
    } catch (error) {
      notify(error.message, "error");
    }
  }

  async function respondFriend(id, accept) {
    try {
      const result = await request(\`\${API}/friends/\${encodeURIComponent(id)}/respond\`, {
        method: "PATCH",
        body: { accept }
      });
      notify(result.message, "success");
      await loadFriends();
      await loadNotifications();
    } catch (error) {
      notify(error.message, "error");
    }
  }

  async function loadNotifications() {
    if (!state.user) return;
    const container = $("notifications-list");
    try {
      const data = await request(\`\${API}/notifications\`);
      const count = $("notifications-count");
      if (count) count.textContent = data.unreadCount ? \`(\${data.unreadCount})\` : "";
      container?.replaceChildren();
      if (!data.notifications?.length) {
        empty(container, "اعلان تازه‌ای وجود ندارد.");
        return;
      }
      for (const item of data.notifications) {
        const card = document.createElement("article");
        card.className = \`social-item notification-item\${item.read_at ? " is-read" : " is-unread"}\`;
        const heading = document.createElement("strong");
        heading.textContent = item.title;
        const body = document.createElement("p");
        body.textContent = item.body || "";
        const date = document.createElement("time");
        date.textContent = item.created_at
          ? new Date(item.created_at).toLocaleString("fa-IR")
          : "";
        const actions = document.createElement("div");
        actions.className = "social-item-actions";
        const link = document.createElement("a");
        link.className = "button button-outline";
        link.href = typeof item.link === "string" && item.link.startsWith("#")
          ? item.link
          : "#notifications";
        link.textContent = "مشاهده";
        actions.appendChild(link);
        if (!item.read_at) {
          actions.appendChild(makeButton("علامت‌گذاری به‌عنوان خوانده‌شده", "button button-outline", async () => {
            try {
              await request(\`\${API}/notifications/\${encodeURIComponent(item.id)}/read\`, { method: "PATCH" });
              await loadNotifications();
            } catch (error) {
              notify(error.message, "error");
            }
          }));
        }
        card.append(heading, body, date, actions);
        container.appendChild(card);
      }
    } catch (error) {
      empty(container, error.message);
    }
  }

  async function markAllRead() {
    try {
      await request(\`\${API}/notifications/read-all\`, { method: "POST", body: {} });
      await loadNotifications();
      notify("همه اعلان‌ها خوانده شدند.", "success");
    } catch (error) {
      notify(error.message, "error");
    }
  }

  async function loadAdmin() {
    if (!state.user?.is_admin) return;
    try {
      const [summary, reportsData] = await Promise.all([
        request(\`\${ADMIN}/summary\`),
        request(\`\${ADMIN}/reports?status=\${encodeURIComponent($("admin-report-filter")?.value || "pending")}\`)
      ]);
      const summaryContainer = $("admin-summary");
      summaryContainer?.replaceChildren();
      const items = [
        ["کاربران", summary.users?.total ?? 0],
        ["حساب‌های فعال", summary.users?.active ?? 0],
        ["گزارش‌های باز", summary.reports?.pending ?? 0],
        ["بازی‌های زنده", summary.games?.active ?? 0],
        ["لیگ‌های فعال", summary.tournaments?.active ?? 0]
      ];
      for (const [label, value] of items) {
        const card = document.createElement("div");
        card.className = "admin-stat";
        const strong = document.createElement("strong");
        strong.textContent = String(value);
        const caption = document.createElement("span");
        caption.textContent = label;
        card.append(strong, caption);
        summaryContainer?.appendChild(card);
      }

      const container = $("admin-reports-list");
      container?.replaceChildren();
      if (!reportsData.reports?.length) {
        empty(container, "گزارشی برای این فیلتر وجود ندارد.");
        return;
      }
      for (const report of reportsData.reports) {
        const card = document.createElement("article");
        card.className = "social-item admin-report";
        const heading = document.createElement("strong");
        heading.textContent = \`گزارش #\${report.id} · \${report.reason}\`;
        const details = document.createElement("p");
        details.textContent = report.details || "توضیحات اضافی ثبت نشده است.";
        const meta = document.createElement("span");
        meta.textContent = \`گزارش‌دهنده: \${report.reporter_username || "حساب حذف‌شده"} · کاربر گزارش‌شده: \${report.reported_username || "ناموجود"} · وضعیت: \${report.status}\`;
        const actions = document.createElement("div");
        actions.className = "social-item-actions";
        if (report.status !== "reviewing") {
          actions.appendChild(makeButton("در حال بررسی", "button button-outline", () => updateReport(report.id, "reviewing")));
        }
        if (report.status !== "resolved") {
          actions.appendChild(makeButton("رسیدگی شد", "button button-primary", () => updateReport(report.id, "resolved")));
        }
        if (report.status !== "rejected") {
          actions.appendChild(makeButton("رد گزارش", "button button-outline", () => updateReport(report.id, "rejected")));
        }
        if (report.reported_user_id) {
          const banned = report.reported_user_banned === true;
          actions.appendChild(makeButton(
            banned ? "رفع محدودیت حساب" : "محدودکردن حساب",
            "button button-outline",
            () => setUserBan(report.reported_user_id, !banned)
          ));
        }
        card.append(heading, details, meta, actions);
        container.appendChild(card);
      }
    } catch (error) {
      empty($("admin-reports-list"), error.message);
    }
  }

  async function updateReport(id, status) {
    try {
      const result = await request(\`\${ADMIN}/reports/\${encodeURIComponent(id)}\`, {
        method: "PATCH",
        body: { status }
      });
      notify(result.message, "success");
      await loadAdmin();
    } catch (error) {
      notify(error.message, "error");
    }
  }

  async function setUserBan(id, banned) {
    const confirmed = window.confirm(
      banned
        ? "حساب این کاربر محدود شود؟ نشست‌های فعال او نیز لغو می‌شوند."
        : "محدودیت این حساب برداشته شود؟"
    );
    if (!confirmed) return;
    try {
      const result = await request(\`\${ADMIN}/users/\${encodeURIComponent(id)}/ban\`, {
        method: "PATCH",
        body: { banned }
      });
      notify(result.message, "success");
      await loadAdmin();
    } catch (error) {
      notify(error.message, "error");
    }
  }

  async function refreshAll() {
    if (!state.user) return;
    await Promise.all([loadFriends(), loadNotifications()]);
    if (state.user.is_admin) await loadAdmin();
  }

  async function initialize() {
    $("player-search-form")?.addEventListener("submit", searchPlayers);
    $("refresh-community-button")?.addEventListener("click", loadFriends);
    $("mark-all-notifications-read")?.addEventListener("click", markAllRead);
    $("refresh-admin-button")?.addEventListener("click", loadAdmin);
    $("admin-report-filter")?.addEventListener("change", loadAdmin);

    window.addEventListener("atomic:auth-changed", async (event) => {
      state.user = event.detail?.user || null;
      await refreshAll();
    });
    window.addEventListener("atomic:section-changed", async (event) => {
      if (!state.user) return;
      if (event.detail?.section === "community") await loadFriends();
      if (event.detail?.section === "notifications") await loadNotifications();
      if (event.detail?.section === "admin") await loadAdmin();
    });

    state.user = await window.AtomicAuth?.loadCurrentUser?.() || null;
    if (state.user) await refreshAll();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initialize);
  } else {
    initialize();
  }

  window.AtomicSocial = {
    refresh: refreshAll,
    notifications: loadNotifications,
    friends: loadFriends,
    admin: loadAdmin
  };
})();
