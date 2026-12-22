"use strict";

(() => {
  const $ = (id) => document.getElementById(id);
  const API = "/api/social";
  const state = { friends: [], clubs: [], notifications: [] };

  async function request(path, options = {}) {
    const response = await fetch(API + path, {
      method: options.method || "GET",
      credentials: "same-origin",
      headers: options.body ? { "Content-Type": "application/json" } : undefined,
      body: options.body ? JSON.stringify(options.body) : undefined
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "درخواست ناموفق بود.");
    return data;
  }

  function toast(message, type = "info") {
    if (window.showToast) window.showToast(message, type);
    else alert(message);
  }

  function button(label, action, className = "button button-outline") {
    const el = document.createElement("button");
    el.type = "button";
    el.className = className;
    el.textContent = label;
    el.addEventListener("click", action);
    return el;
  }

  function requireLogin() {
    if (window.AtomicAuth?.isLoggedIn) return true;
    window.showToast?.("برای استفاده از این بخش ابتدا وارد حساب شو.", "error");
    window.AtomicAuth?.openAuthModal("login");
    return false;
  }

  async function loadFriendRequests() {
    const box = $("social-friend-requests");
    if (!box) return;
    box.textContent = "در حال دریافت درخواست‌ها...";
    try {
      const data = await request("/friends/requests");
      state.friends = data.requests || [];
      box.replaceChildren();
      const incoming = state.friends.filter(x => x.direction === "incoming" && x.status === "pending");
      const outgoing = state.friends.filter(x => x.direction === "outgoing" && x.status === "pending");
      if (!incoming.length && !outgoing.length) {
        box.textContent = "درخواست دوستی جدیدی نداری.";
        return;
      }
      incoming.forEach(item => {
        const row = document.createElement("article");
        row.className = "tournament-match";
        const name = document.createElement("strong");
        name.textContent = item.display_name + " (@" + item.username + ")";
        row.append(name,
          button("قبول", async () => respondFriend(item.id, "accept"), "button button-primary"),
          button("رد", async () => respondFriend(item.id, "reject")));
        box.append(row);
      });
      outgoing.forEach(item => {
        const row = document.createElement("article");
        row.className = "tournament-match";
        row.textContent = "در انتظار پاسخ: @" + item.username;
        box.append(row);
      });
    } catch (error) {
      box.textContent = error.message;
    }
  }

  async function respondFriend(id, action) {
    try {
      const result = await request("/friends/requests/" + id + "/respond", { method: "POST", body: { action } });
      toast(result.message, "success");
      await loadFriendRequests();
    } catch (error) { toast(error.message, "error"); }
  }

  async function searchPlayers() {
    if (!requireLogin()) return;
    const query = $("social-player-search")?.value.trim();
    const box = $("social-player-results");
    if (!query || !box) return;
    box.textContent = "در حال جست‌وجو...";
    try {
      const data = await request("/players/search?q=" + encodeURIComponent(query));
      box.replaceChildren();
      if (!(data.users || []).length) { box.textContent = "بازیکنی پیدا نشد."; return; }
      data.users.forEach(user => {
        const row = document.createElement("article");
        row.className = "tournament-match";
        const name = document.createElement("strong");
        name.textContent = user.display_name + " (@" + user.username + ")";
        const rating = document.createElement("span");
        rating.textContent = (user.rating || 1200) + " امتیاز";
        row.append(name, rating, button("ارسال درخواست", async () => {
          try {
            const result = await request("/friends/requests", { method: "POST", body: { username: user.username } });
            toast(result.message, "success");
            await loadFriendRequests();
          } catch (error) { toast(error.message, "error"); }
        }, "button button-primary"));
        box.append(row);
      });
    } catch (error) { box.textContent = error.message; }
  }

  async function loadClubs() {
    const box = $("clubs-list");
    if (!box) return;
    box.textContent = "در حال دریافت کلن‌ها...";
    try {
      const [publicData, mineData] = await Promise.all([
        request("/clubs"),
        window.AtomicAuth?.isLoggedIn ? request("/clubs/mine") : Promise.resolve({ clubs: [] })
      ]);
      state.clubs = publicData.clubs || [];
      box.replaceChildren();
      const mine = mineData.clubs || [];
      const mineIds = new Set(mine.map(x => String(x.id)));
      const all = [...mine, ...state.clubs.filter(x => !mineIds.has(String(x.id)))];
      if (!all.length) { box.textContent = "هنوز کلنی ساخته نشده است."; return; }
      all.forEach(club => {
        const row = document.createElement("article");
        row.className = "tournament-card";
        const title = document.createElement("h3");
        title.textContent = club.name;
        const desc = document.createElement("p");
        desc.textContent = club.description || "کلن بازیکنان Atomic Chess";
        const meta = document.createElement("p");
        meta.className = "tournament-meta";
        meta.textContent = (club.member_count || 0) + " عضو" + (club.role ? " · نقش شما: " + club.role : "");
        row.append(title, desc, meta);
        if (!club.role) row.append(button("درخواست عضویت", async () => {
          if (!requireLogin()) return;
          try {
            const result = await request("/clubs/" + club.id + "/requests", { method: "POST", body: {} });
            toast(result.message, "success");
          } catch (error) { toast(error.message, "error"); }
        }, "button button-primary"));
        if (["owner", "admin"].includes(club.role)) row.append(button("درخواست‌های عضویت", () => loadClubRequests(club.id)));
        box.append(row);
      });
    } catch (error) { box.textContent = error.message; }
  }

  async function loadClubRequests(clubId) {
    const box = $("club-requests");
    if (!box) return;
    box.textContent = "در حال دریافت درخواست‌ها...";
    try {
      const data = await request("/clubs/" + clubId + "/requests");
      box.replaceChildren();
      if (!(data.requests || []).length) { box.textContent = "درخواست معلقی وجود ندارد."; return; }
      data.requests.forEach(item => {
        const row = document.createElement("article");
        row.className = "tournament-match";
        const name = document.createElement("strong");
        name.textContent = item.display_name + " (@" + item.username + ")";
        row.append(name,
          button("قبول", () => respondClub(clubId, item.id, "accept"), "button button-primary"),
          button("رد", () => respondClub(clubId, item.id, "reject")));
        box.append(row);
      });
    } catch (error) { box.textContent = error.message; }
  }

  async function respondClub(clubId, requestId, action) {
    try {
      const result = await request("/clubs/" + clubId + "/requests/" + requestId + "/respond", { method: "POST", body: { action } });
      toast(result.message, "success");
      await loadClubRequests(clubId);
      await loadClubs();
    } catch (error) { toast(error.message, "error"); }
  }

  async function createClub(event) {
    event.preventDefault();
    if (!requireLogin()) return;
    const form = $("create-club-form");
    const data = new FormData(form);
    try {
      const result = await request("/clubs", { method: "POST", body: {
        name: data.get("name"), description: data.get("description"), visibility: data.get("visibility")
      }});
      form.reset();
      toast(result.message, "success");
      await loadClubs();
    } catch (error) { toast(error.message, "error"); }
  }

  async function loadTournamentInvites(box) {
    try {
      const response = await fetch("/api/tournaments/invites/inbox", {credentials:"same-origin"});
      const data = await response.json().catch(() => ({}));
      if (!response.ok) return;
      const heading = document.createElement("h4"); heading.textContent = "دعوت‌های لیگ"; box.append(heading);
      const invites = data.invites || [];
      if (!invites.length) { const empty=document.createElement("p"); empty.textContent="دعوت لیگ جدیدی نداری."; box.append(empty); return; }
      invites.forEach((invite) => {
        const row=document.createElement("article"); row.className="tournament-match";
        const label=document.createElement("strong"); label.textContent=invite.name;
        const respond=async(action)=>{
          try { const r=await fetch("/api/tournaments/invites/"+invite.id+"/respond",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({action})}); const payload=await r.json().catch(()=>({})); if(!r.ok)throw new Error(payload.error||"عملیات ناموفق بود."); toast(payload.message,"success"); await loadNotifications(); }
          catch(error){toast(error.message,"error");}
        };
        row.append(label,button("قبول دعوت",()=>respond("accept"),"button button-primary"),button("رد",()=>respond("reject"))); box.append(row);
      });
    } catch (error) { /* Keep other notifications visible when invite loading fails. */ }
  }
  async function loadNotifications() {
    const box = $("social-notifications");
    if (!box || !window.AtomicAuth?.isLoggedIn) return;
    try {
      const data = await request("/notifications");
      state.notifications = data.notifications || [];
      box.replaceChildren();
      const unread = state.notifications.filter(x => !x.read_at);
      if (!state.notifications.length) { box.textContent = "اعلانی نداری."; await loadTournamentInvites(box); return; }
      state.notifications.slice(0, 20).forEach(item => {
        const row = document.createElement("article");
        row.className = "tournament-match";
        row.textContent = item.title + " — " + item.body;
        box.append(row);
      });
      await loadTournamentInvites(box);
      if (unread.length) box.prepend(button("خواندن همه اعلان‌ها", async () => {
        try {
          await request("/notifications/read", { method: "POST", body: {} });
          await loadNotifications();
        } catch (error) { toast(error.message, "error"); }
      }));
    } catch (error) { box.textContent = error.message; }
  }

  function init() {
    $("social-player-search-button")?.addEventListener("click", searchPlayers);
    $("social-player-search")?.addEventListener("keydown", e => { if (e.key === "Enter") searchPlayers(); });
    $("create-club-form")?.addEventListener("submit", createClub);
    $("refresh-clubs-button")?.addEventListener("click", loadClubs);
    $("refresh-friends-button")?.addEventListener("click", loadFriendRequests);
    window.addEventListener("atomic:auth-changed", () => {
      loadFriendRequests(); loadClubs(); loadNotifications();
    });
    loadFriendRequests(); loadClubs(); loadNotifications();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
