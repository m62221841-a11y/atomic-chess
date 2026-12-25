"use strict";

(() => {
  const $ = (id) => document.getElementById(id);
  const API = "/api/social";
  const state = { friends: [], chatFriends: [], clubs: [], notifications: [], activeChatId: null, chatTimer: null, lastChatMessageId: 0, lastChatUpdateAt: 0, directFriendId: null, directChatTimer: null, lastDirectMessageId: 0, lastDirectChatUpdateAt: 0, directFriend: null };
  let chatImageLightbox = null;
  let chatImageLightboxImage = null;
  let chatImageLastTrigger = null;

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

  async function inviteFriendToGame(username) {
    try {
      const response = await fetch("/api/rooms/invite/" + encodeURIComponent(username), {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ timeControl: "10+0" })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "ارسال دعوت ناموفق بود.");
      toast("دعوت بازی برای @" + username + " ارسال شد.", "success");
      await loadNotifications();
      window.location.assign("/?room=" + encodeURIComponent(result.roomCode));
    } catch (error) { toast(error.message, "error"); }
  }

  function openFriendProfile(username) {
    window.dispatchEvent(new CustomEvent("atomic:open-profile", { detail: { username } }));
  }

  function renderFriendsPageList(friends) {
    const box = $("social-friends-list");
    if (!box) return;
    box.replaceChildren();
    if (!friends.length) { box.textContent = "هنوز دوستی نداری."; return; }
    friends.forEach(friend => {
      const row = document.createElement("article");
      row.className = "friend-chat-row";
      row.append(button(friend.display_name || friend.username,
        () => openFriendProfile(friend.username), "friend-chat-name-button"));
      box.append(row);
    });
  }

  function renderChatFriendLists(friends) {
    const box = $("chat-friends-list");
    const picker = $("chat-friend-picker-list");
    [box, picker].forEach((target, index) => {
      if (!target) return;
      target.replaceChildren();
      if (!friends.length) {
        target.textContent = index === 0 ? "هنوز دوستی نداری. از بخش دوستان، دوست جدید اضافه کن." : "دوستی برای شروع گفت‌وگو وجود ندارد.";
        return;
      }
      friends.forEach(friend => {
        const row = document.createElement("article");
        row.className = "chat-contact-row";
        const name = button(friend.display_name || friend.username,
          () => openDirectChat(friend), "chat-contact-name");
        row.append(name);
        if (index === 0) {
          const recent = document.createElement("span");
          recent.className = "chat-contact-preview";
          recent.textContent = friend.last_message || "برای شروع گفت‌وگو انتخاب کن";
          row.append(recent);
        }
        target.append(row);
      });
    });
  }

  function setChatTab(tab) {
    const friends = $("chat-friends-view");
    const clans = $("chat-clans-view");
    if (!friends || !clans) return;
    const showFriends = tab !== "clans";
    friends.classList.toggle("hidden", !showFriends);
    clans.classList.toggle("hidden", showFriends);
    document.querySelectorAll("[data-chat-tab]").forEach(item => {
      const active = item.dataset.chatTab === (showFriends ? "friends" : "clans");
      item.classList.toggle("active", active);
      item.setAttribute("aria-selected", String(active));
    });
    if (showFriends) {
      closeClubChat();
    } else {
      closeDirectChat();
    }
  }

  async function loadFriendChats() {
    const box = $("social-friends-list");
    if (!box) return;
    if (!window.AtomicAuth?.isLoggedIn) { box.textContent = "برای دیدن پیام‌ها وارد حساب شو."; return; }
    try {
      const data = await request("/friends/chats");
      const friends = data.friends || [];
      state.chatFriends = friends;
      renderFriendsPageList(friends);
      renderChatFriendLists(friends);
    } catch (error) {
      box.textContent = error.message;
    }
  }

  async function uploadChatImage(file, kind, conversationId) {
    if (!file) return;
    const allowed = ["image/jpeg", "image/png", "image/webp"];
    if (!allowed.includes(file.type) || file.size > 2 * 1024 * 1024) {
      toast("فقط تصویر JPG، PNG یا WebP تا ۲ مگابایت مجاز است.", "error");
      return;
    }
    const endpoint = kind === "direct"
      ? API + "/friends/" + encodeURIComponent(conversationId) + "/images"
      : API + "/clubs/" + encodeURIComponent(conversationId) + "/images";
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": file.type },
        body: file
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "ارسال تصویر ناموفق بود.");
      if (kind === "direct") appendDirectMessage(data.message);
      else appendClubMessage(data.message);
      toast("تصویر ارسال شد.", "success");
      if (kind === "direct") await loadFriendChats();
    } catch (error) {
      toast(error.message, "error");
    }
  }

  function closeChatImageLightbox() {
    if (!chatImageLightbox || chatImageLightbox.classList.contains("hidden")) return;
    chatImageLightbox.classList.add("hidden");
    chatImageLightboxImage?.removeAttribute("src");
    const trigger = chatImageLastTrigger;
    chatImageLastTrigger = null;
    if (trigger?.isConnected) trigger.focus();
  }

  function ensureChatImageLightbox() {
    if (chatImageLightbox) return;
    const overlay = document.createElement("div");
    overlay.id = "chat-image-lightbox";
    overlay.className = "chat-image-lightbox hidden";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-label", "پیش‌نمایش تصویر");

    const close = document.createElement("button");
    close.type = "button";
    close.className = "chat-image-lightbox-close";
    close.textContent = "بستن";
    close.setAttribute("aria-label", "بستن پیش‌نمایش تصویر");

    const image = document.createElement("img");
    image.className = "chat-image-lightbox-image";
    image.alt = "پیش‌نمایش تصویر ارسال‌شده";

    close.addEventListener("click", closeChatImageLightbox);
    overlay.addEventListener("click", event => {
      if (event.target === overlay) closeChatImageLightbox();
    });
    document.addEventListener("keydown", event => {
      if (event.key === "Escape") closeChatImageLightbox();
    });

    overlay.append(close, image);
    document.body.append(overlay);
    chatImageLightbox = overlay;
    chatImageLightboxImage = image;
  }

  function openChatImage(source, alt, trigger) {
    ensureChatImageLightbox();
    chatImageLastTrigger = trigger || document.activeElement;
    chatImageLightboxImage.src = source;
    chatImageLightboxImage.alt = alt || "پیش‌نمایش تصویر ارسال‌شده";
    chatImageLightbox.classList.remove("hidden");
    chatImageLightbox.querySelector(".chat-image-lightbox-close")?.focus();
  }

  function renderMessageImage(row, message) {
    if (!message.attachment_id) return;
    const source = API + "/images/" + encodeURIComponent(message.attachment_id);
    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.className = "chat-message-image-trigger";
    trigger.setAttribute("aria-label", "باز کردن تصویر در اندازه بزرگ");
    trigger.title = "برای بزرگ‌نمایی تصویر بزن";

    const image = document.createElement("img");
    image.className = "chat-message-image";
    image.src = source;
    image.alt = "تصویر ارسال‌شده در گفت‌وگو";
    image.loading = "lazy";
    image.decoding = "async";
    image.draggable = false;
    trigger.append(image);
    trigger.addEventListener("click", () => openChatImage(source, image.alt, trigger));
    row.append(trigger);
  }

  async function deleteDirectMessage(messageId) {
    if (!state.directFriendId || !messageId) return;
    const prompt = window.AtomicLanguage?.t?.("این پیام برای هر دو طرف حذف شود؟") || "این پیام برای هر دو طرف حذف شود؟";
    if (!window.confirm(prompt)) return;
    try {
      const data = await request("/friends/" + state.directFriendId + "/messages/" + messageId, { method: "DELETE" });
      appendDirectMessage(data.message);
      toast("پیام حذف شد.", "success");
    } catch (error) {
      toast(error.message, "error");
    }
  }

  function appendDirectMessage(message) {
    const box = $("friend-direct-chat-messages");
    if (!box || !message) return;
    const messageId = String(message.id);
    const existing = Array.from(box.children).find(item => item.dataset.messageId === messageId);
    if (!existing && Number(message.id) <= state.lastDirectMessageId) return;

    const own = String(message.sender_id) === String(window.AtomicAuth?.currentUser?.id);
    const deleted = Boolean(message.deleted_at);
    const row = document.createElement("article");
    row.className = "club-chat-message" + (own ? " own-message" : "");
    row.dataset.messageId = messageId;
    const meta = document.createElement("div");
    meta.className = "club-chat-message-meta";
    const author = document.createElement("strong");
    author.textContent = own
      ? "شما" : (message.display_name || message.username || state.directFriend?.display_name || "دوست");
    const time = document.createElement("time");
    time.dateTime = message.created_at;
    const language = localStorage.getItem("atomic-chess-language") === "en" ? "en-US" : "fa-IR";
    time.textContent = new Date(message.created_at).toLocaleTimeString(language, { hour: "2-digit", minute: "2-digit" });
    meta.append(author, time);
    if (own && !deleted) {
      meta.append(button("حذف", () => deleteDirectMessage(message.id), "chat-message-delete"));
    }
    row.append(meta);

    const body = document.createElement("p");
    if (deleted) {
      body.className = "chat-message-deleted";
      body.textContent = "این پیام حذف شده است.";
    } else {
      body.textContent = message.content;
      row.append(body);
      renderMessageImage(row, message);
    }
    if (deleted) row.append(body);

    if (existing) {
      existing.replaceWith(row);
    } else {
      box.append(row);
      box.scrollTop = box.scrollHeight;
    }
    state.lastDirectMessageId = Math.max(state.lastDirectMessageId, Number(message.id));
  }

  async function refreshDirectChat() {
    if (!state.directFriendId) return;
    const updatedAfter = state.lastDirectChatUpdateAt || Date.now();
    state.lastDirectChatUpdateAt = Date.now();
    try {
      const query = "?after=" + state.lastDirectMessageId + "&updatedAfter=" + updatedAfter;
      const data = await request("/friends/" + state.directFriendId + "/messages" + query);
      (data.messages || []).forEach(appendDirectMessage);
      if ((data.messages || []).length) await loadFriendChats();
    } catch (error) {
      const status = $("friend-direct-chat-status");
      if (status) status.textContent = error.message;
      if (error.message.includes("فقط") || error.message.includes("مسدود")) closeDirectChat();
    }
  }

  async function openDirectChat(friend) {
    if (!requireLogin()) return;
    document.querySelector('[data-section="chats"]')?.click();
    setChatTab("friends");
    $("chat-friend-picker")?.classList.add("hidden");
    if (state.directChatTimer) clearInterval(state.directChatTimer);
    state.directFriendId = String(friend.friend_id);
    state.directFriend = friend;
    state.lastDirectMessageId = 0;
    state.lastDirectChatUpdateAt = Date.now();
    const panel = $("friend-direct-chat");
    const title = $("friend-direct-chat-title");
    const messages = $("friend-direct-chat-messages");
    const status = $("friend-direct-chat-status");
    if (!panel || !title || !messages) return;
    title.textContent = "گفت‌وگو با " + (friend.display_name || friend.username);
    messages.replaceChildren();
    if (status) status.textContent = "در حال دریافت پیام‌ها...";
    panel.classList.remove("hidden");
    document.body.classList.add("ac-focused-chat");
    try {
      const data = await request("/friends/" + state.directFriendId + "/messages");
      (data.messages || []).forEach(appendDirectMessage);
      if (status) status.textContent = "این گفت‌وگو فقط بین شما و دوستتان قابل مشاهده است.";
    } catch (error) {
      if (status) status.textContent = error.message;
      return;
    }
    state.directChatTimer = setInterval(refreshDirectChat, 3500);
    panel.scrollIntoView({ behavior: "smooth", block: "nearest" });
    $("friend-direct-chat-input")?.focus();
  }

  function closeDirectChat() {
    if (state.directChatTimer) clearInterval(state.directChatTimer);
    state.directChatTimer = null;
    state.directFriendId = null;
    state.directFriend = null;
    state.lastDirectChatUpdateAt = 0;
    $("friend-direct-chat")?.classList.add("hidden");
    document.body.classList.remove("ac-focused-chat");
  }

  async function sendDirectMessage(event) {
    event.preventDefault();
    if (!state.directFriendId) return;
    const input = $("friend-direct-chat-input");
    const content = input?.value.trim();
    if (!content) return;
    const submit = $("friend-direct-chat-send");
    if (submit) submit.disabled = true;
    try {
      const data = await request("/friends/" + state.directFriendId + "/messages", {
        method: "POST", body: { content }
      });
      input.value = "";
      appendDirectMessage(data.message);
      if ($("friend-direct-chat-status")) $("friend-direct-chat-status").textContent = "پیام ارسال شد.";
      await loadFriendChats();
    } catch (error) {
      toast(error.message, "error");
    } finally {
      if (submit) submit.disabled = false;
      input?.focus();
    }
  }

  async function loadFriendRequests() {
    const box = $("social-friend-requests");
    const friendsBox = $("social-friends-list");
    if (!box && !friendsBox) return;
    if (box) box.textContent = "در حال دریافت درخواست‌ها...";
    if (friendsBox) friendsBox.textContent = "در حال دریافت دوستان...";
    try {
      const data = await request("/friends/requests");
      state.friends = data.requests || [];
      const incoming = state.friends.filter(x => x.direction === "incoming" && x.status === "pending");
      const outgoing = state.friends.filter(x => x.direction === "outgoing" && x.status === "pending");
      if (friendsBox) await loadFriendChats();

      if (box) {
        box.replaceChildren();
        if (!incoming.length && !outgoing.length) {
          box.textContent = "درخواست دوستی جدیدی نداری.";
          return;
        }
        incoming.forEach(item => {
          const row = document.createElement("article");
          row.className = "tournament-match";
          const name = document.createElement("strong");
          name.textContent = (item.display_name || item.username) + " (@" + item.username + ")";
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
      }
    } catch (error) {
      if (box) box.textContent = error.message;
      if (friendsBox) friendsBox.textContent = error.message;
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
      const reportSelect = $("club-report-id");
      if (reportSelect) {
        const previousValue = reportSelect.value;
        reportSelect.replaceChildren();
        const placeholder = document.createElement("option");
        placeholder.value = "";
        placeholder.textContent = "انتخاب کلن";
        reportSelect.append(placeholder);
        const reportClubs = [...(mineData.clubs || []), ...state.clubs];
        const seenReportClubs = new Set();
        reportClubs.forEach(club => {
          if (seenReportClubs.has(String(club.id))) return;
          seenReportClubs.add(String(club.id));
          const option = document.createElement("option");
          option.value = club.id;
          option.textContent = club.name;
          reportSelect.append(option);
        });
        if (previousValue) reportSelect.value = previousValue;
      }
      box.replaceChildren();
      const mine = mineData.clubs || [];
      const mineIds = new Set(mine.map(x => String(x.id)));
      const all = [...mine, ...state.clubs.filter(x => !mineIds.has(String(x.id)))];
      renderChatClanList(mine);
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
        if (["owner", "admin"].includes(club.role)) row.append(button("مدیریت اعضا", () => loadClubMembers(club.id)));
        box.append(row);
      });
    } catch (error) { box.textContent = error.message; }
  }

  function renderChatClanList(clubs) {
    const box = $("chat-clan-list");
    if (!box) return;
    box.replaceChildren();
    if (!clubs.length) { box.textContent = "عضو هیچ کلنی نیستی."; return; }
    clubs.forEach(club => {
      const row = document.createElement("article");
      row.className = "chat-contact-row";
      const name = document.createElement("strong");
      name.textContent = club.name;
      row.append(name, button("ورود به چت", () => openClubChat(club), "button button-primary"));
      box.append(row);
    });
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

  async function loadClubMembers(clubId) {
    const box = $("club-members");
    if (!box) return;
    box.replaceChildren();
    box.textContent = "در حال دریافت اعضای کلن...";
    try {
      const data = await request("/clubs/" + clubId + "/members");
      box.replaceChildren();
      const heading = document.createElement("h3");
      heading.textContent = "اعضای کلن";
      box.append(heading);
      (data.members || []).forEach(member => {
        const row = document.createElement("article");
        row.className = "tournament-match";
        const name = document.createElement("strong");
        name.textContent = (member.display_name || member.username) + " (@" + member.username + ")";
        const role = document.createElement("span");
        role.textContent = member.role === "owner" ? "مالک" : member.role === "admin" ? "مدیر" : "عضو";
        row.append(name, role);
        if (data.actorRole === "owner" && member.role !== "owner") {
          row.append(button(member.role === "admin" ? "برکناری از مدیریت" : "ارتقا به مدیر", async () => {
            try {
              const nextRole = member.role === "admin" ? "member" : "admin";
              const result = await request("/clubs/" + clubId + "/members/" + member.user_id, { method: "PATCH", body: { role: nextRole } });
              toast(result.message, "success");
              await loadClubMembers(clubId);
              await loadClubs();
            } catch (error) { toast(error.message, "error"); }
          }));
        }
        if (member.role !== "owner" && (data.actorRole === "owner" || member.role === "member") && String(member.user_id) !== String(window.AtomicAuth?.currentUser?.id || "")) {
          row.append(button("اخراج از کلن", async () => {
            if (!window.confirm("از اخراج این عضو مطمئنی؟")) return;
            try {
              const result = await request("/clubs/" + clubId + "/members/" + member.user_id, { method: "DELETE" });
              toast(result.message, "success");
              await loadClubMembers(clubId);
              await loadClubs();
            } catch (error) { toast(error.message, "error"); }
          }));
        }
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

  async function deleteClubMessage(messageId) {
    if (!state.activeChatId || !messageId) return;
    const prompt = window.AtomicLanguage?.t?.("این پیام برای همه اعضای کلن حذف شود؟") || "این پیام برای همه اعضای کلن حذف شود؟";
    if (!window.confirm(prompt)) return;
    try {
      const data = await request("/clubs/" + state.activeChatId + "/messages/" + messageId, { method: "DELETE" });
      appendClubMessage(data.message);
      toast("پیام حذف شد.", "success");
    } catch (error) {
      toast(error.message, "error");
    }
  }

  function appendClubMessage(message) {
    const box = $("club-chat-messages");
    if (!box || !message) return;
    const messageId = String(message.id);
    const existing = Array.from(box.children).find(item => item.dataset.messageId === messageId);
    if (!existing && Number(message.id) <= state.lastChatMessageId) return;

    const own = String(message.user_id) === String(window.AtomicAuth?.currentUser?.id);
    const deleted = Boolean(message.deleted_at);
    const row = document.createElement("article");
    row.className = "club-chat-message" + (own ? " own-message" : "");
    row.dataset.messageId = messageId;
    const meta = document.createElement("div");
    meta.className = "club-chat-message-meta";
    const author = document.createElement("strong");
    author.textContent = own ? "شما" : (message.display_name || message.username || "بازیکن");
    const time = document.createElement("time");
    time.dateTime = message.created_at;
    const language = localStorage.getItem("atomic-chess-language") === "en" ? "en-US" : "fa-IR";
    time.textContent = new Date(message.created_at).toLocaleTimeString(language, { hour: "2-digit", minute: "2-digit" });
    meta.append(author, time);
    if (own && !deleted) {
      meta.append(button("حذف", () => deleteClubMessage(message.id), "chat-message-delete"));
    }
    row.append(meta);

    const body = document.createElement("p");
    if (deleted) {
      body.className = "chat-message-deleted";
      body.textContent = "این پیام حذف شده است.";
    } else {
      body.textContent = message.content;
      row.append(body);
      renderMessageImage(row, message);
    }
    if (deleted) row.append(body);

    if (existing) existing.replaceWith(row);
    else {
      box.append(row);
      box.scrollTop = box.scrollHeight;
    }
    state.lastChatMessageId = Math.max(state.lastChatMessageId, Number(message.id));
  }

  async function refreshClubChat() {
    if (!state.activeChatId) return;
    const updatedAfter = state.lastChatUpdateAt || Date.now();
    state.lastChatUpdateAt = Date.now();
    try {
      const query = "?after=" + state.lastChatMessageId + "&updatedAfter=" + updatedAfter;
      const data = await request("/clubs/" + state.activeChatId + "/messages" + query);
      (data.messages || []).forEach(appendClubMessage);
    } catch (error) {
      const status = $("club-chat-status");
      if (status) status.textContent = error.message;
      if (error.message.includes("فقط اعضای کلن")) closeClubChat();
    }
  }

  async function openClubChat(club) {
    if (!requireLogin()) return;
    document.querySelector('[data-section="chats"]')?.click();
    setChatTab("clans");
    if (state.chatTimer) clearInterval(state.chatTimer);
    state.activeChatId = String(club.id);
    state.lastChatMessageId = 0;
    state.lastChatUpdateAt = Date.now();
    const panel = $("club-chat-panel");
    const title = $("club-chat-title");
    const messages = $("club-chat-messages");
    const status = $("club-chat-status");
    if (!panel || !title || !messages) return;
    title.textContent = "چت کلن «" + club.name + "»";
    messages.replaceChildren();
    if (status) status.textContent = "در حال دریافت پیام‌ها...";
    panel.classList.remove("hidden");
    document.body.classList.add("ac-focused-chat");
    try {
      const data = await request("/clubs/" + club.id + "/messages");
      (data.messages || []).forEach(appendClubMessage);
      if (status) status.textContent = "پیام‌ها فقط برای اعضای این کلن قابل مشاهده‌اند.";
    } catch (error) {
      if (status) status.textContent = error.message;
      return;
    }
    state.chatTimer = setInterval(refreshClubChat, 3500);
    panel.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  function closeClubChat() {
    if (state.chatTimer) clearInterval(state.chatTimer);
    state.chatTimer = null;
    state.activeChatId = null;
    state.lastChatUpdateAt = 0;
    $("club-chat-panel")?.classList.add("hidden");
    document.body.classList.remove("ac-focused-chat");
  }

  async function sendClubMessage(event) {
    event.preventDefault();
    if (!state.activeChatId) return;
    const input = $("club-chat-input");
    const content = input?.value.trim();
    if (!content) return;
    const submit = $("club-chat-send");
    if (submit) submit.disabled = true;
    try {
      const data = await request("/clubs/" + state.activeChatId + "/messages", {
        method: "POST", body: { content }
      });
      input.value = "";
      appendClubMessage(data.message);
      if ($("club-chat-status")) $("club-chat-status").textContent = "پیام ارسال شد.";
    } catch (error) {
      toast(error.message, "error");
    } finally {
      if (submit) submit.disabled = false;
      input?.focus();
    }
  }

  async function loadNotifications() {
    const box = $("social-notifications");
    if (!box || !window.AtomicAuth?.isLoggedIn) return;
    try {
      const data = await request("/notifications");
      state.notifications = data.notifications || [];
      box.replaceChildren();
      const unread = state.notifications.filter(x => !x.read_at);
      if (!state.notifications.length) { box.textContent = "اعلانی نداری."; return; }
      state.notifications.slice(0, 20).forEach(item => {
        const row = document.createElement("article");
        row.className = "tournament-match";
        const label = document.createElement("span");
        label.textContent = item.title + " — " + item.body;
        row.append(label);
        const roomCode = item.data?.roomCode;
        if (roomCode && /^[A-F0-9]{6,8}$/i.test(String(roomCode))) {
          row.append(button("ورود به اتاق", () => {
            window.location.assign("/?room=" + encodeURIComponent(String(roomCode).toUpperCase()));
          }, "button button-primary"));
        }
        box.append(row);
      });
      if (unread.length) box.prepend(button("خواندن همه اعلان‌ها", async () => {
        try {
          await request("/notifications/read", { method: "POST", body: {} });
          await loadNotifications();
        } catch (error) { toast(error.message, "error"); }
      }));
    } catch (error) { box.textContent = error.message; }
  }


  async function loadNews() {
    const box = $("news-list");
    if (!box) return;
    try {
      const data = await request("/news");
      $("news-editor-card")?.classList.toggle("hidden", !data.canPublish);
      box.replaceChildren();
      const posts = data.posts || [];
      if (!posts.length) { box.textContent = "هنوز خبری منتشر نشده است."; return; }
      posts.forEach(post => {
        const card = document.createElement("article");
        card.className = "tournament-create-card news-card";
        const title = document.createElement("h3"); title.textContent = post.title;
        const body = document.createElement("p"); body.className = "news-body"; body.textContent = post.body;
        if (post.image_url) {
          try {
            const imageUrl = new URL(post.image_url, window.location.origin);
            if (imageUrl.protocol === "https:") {
              const image = document.createElement("img");
              image.src = imageUrl.href;
              image.alt = post.title;
              image.loading = "lazy";
              image.referrerPolicy = "no-referrer";
              image.className = "news-admin-image";
              card.append(title, image, body);
            } else {
              card.append(title, body);
            }
          } catch {
            card.append(title, body);
          }
        } else {
          card.append(title, body);
        }
        const meta = document.createElement("p"); meta.className = "tournament-meta";
        meta.textContent = (post.author_name || "مدیریت") + " · " + new Date(post.created_at).toLocaleDateString("fa-IR") + " · حذف خودکار پس از یک ماه";
        card.append(meta); box.append(card);
      });
    } catch (error) { box.textContent = error.message; }
  }

  async function createNews(event) {
    event.preventDefault();
    if (!requireLogin()) return;
    const form = $("news-create-form"); const data = new FormData(form);
    try {
      const result = await request("/news", { method: "POST", body: { title: data.get("title"), body: data.get("body") } });
      form.reset(); toast(result.message || "خبر منتشر شد.", "success"); await loadNews();
    } catch (error) { toast(error.message, "error"); }
  }

  function init() {
    $("social-player-search-button")?.addEventListener("click", searchPlayers);
    document.querySelectorAll("[data-chat-tab]").forEach(item =>
      item.addEventListener("click", () => setChatTab(item.dataset.chatTab)));
    document.querySelectorAll('#app-sidebar [data-section]').forEach(item => {
      item.addEventListener("click", () => {
        if (item.dataset.section !== "chats") {
          closeDirectChat();
          closeClubChat();
        }
      });
    });
    $("chat-add-friend-button")?.addEventListener("click", () => {
      if (!requireLogin()) return;
      const picker = $("chat-friend-picker");
      picker?.classList.toggle("hidden");
      if (picker && !picker.classList.contains("hidden")) loadFriendChats();
    });
    $("news-create-form")?.addEventListener("submit", createNews);
    $("refresh-news-button")?.addEventListener("click", loadNews);
    $("social-player-search")?.addEventListener("keydown", e => { if (e.key === "Enter") searchPlayers(); });
    $("create-club-form")?.addEventListener("submit", createClub);
    $("club-report-form")?.addEventListener("submit", async event => {
      event.preventDefault();
      if (!requireLogin()) return;
      const clubId = $("club-report-id")?.value;
      const reason = $("club-report-reason")?.value || "other";
      const details = $("club-report-details")?.value?.trim() || "";
      if (!clubId || details.length < 5) {
        toast("کلن و توضیحات گزارش را کامل وارد کن.", "error");
        return;
      }
      try {
        const result = await request("/clubs/" + encodeURIComponent(clubId) + "/report", {
          method: "POST", body: { reason, details }
        });
        $("club-report-form")?.reset();
        toast(result.message || "گزارش ثبت شد.", "success");
      } catch (error) {
        toast(error.message, "error");
      }
    });
    $("club-chat-form")?.addEventListener("submit", sendClubMessage);
    $("friend-direct-chat-form")?.addEventListener("submit", sendDirectMessage);
    const directImageInput = $("friend-direct-chat-image");
    $("friend-direct-chat-image-button")?.addEventListener("click", () => directImageInput?.click());
    directImageInput?.addEventListener("change", async () => {
      const file = directImageInput.files?.[0];
      if (file && state.directFriendId) await uploadChatImage(file, "direct", state.directFriendId);
      directImageInput.value = "";
    });
    const clubImageInput = $("club-chat-image");
    $("club-chat-image-button")?.addEventListener("click", () => clubImageInput?.click());
    clubImageInput?.addEventListener("change", async () => {
      const file = clubImageInput.files?.[0];
      if (file && state.activeChatId) await uploadChatImage(file, "club", state.activeChatId);
      clubImageInput.value = "";
    });
    $("close-friend-direct-chat")?.addEventListener("click", closeDirectChat);
    $("close-club-chat")?.addEventListener("click", closeClubChat);
    $("refresh-clubs-button")?.addEventListener("click", loadClubs);
    $("refresh-friends-button")?.addEventListener("click", loadFriendRequests);
    window.addEventListener("atomic:auth-changed", () => {
      closeDirectChat(); loadFriendRequests(); loadClubs(); loadNotifications();
    });
    loadFriendRequests(); loadFriendChats(); loadClubs(); loadNotifications(); loadNews();
    window.setInterval(() => {
      if (document.visibilityState === "visible" && window.AtomicAuth?.isLoggedIn) loadFriendChats();
      if (document.visibilityState === "visible") loadNews();
    }, 8000);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
