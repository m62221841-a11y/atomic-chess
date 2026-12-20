(() => {
  "use strict";

  const STORAGE_KEY = "atomic-chess-language";
  const translations = {
    "خانه":"Home","اتاق‌ها":"Rooms","لیگ‌ها":"Tournaments","جدول رتبه‌بندی":"Leaderboard",
    "رتبه‌بندی":"Leaderboard","دوستان":"Friends","اعلان‌ها":"Notifications","مدیریت":"Admin",
    "آنلاین":"Online","ورود":"Log in","ثبت‌نام":"Sign up","پروفایل":"Profile",
    "ناوبری اصلی":"Main navigation","میدان رقابت آنلاین":"Online chess arena",
    "حرکت بعدی":"Your next move","متعلق به توست":"is yours",
    "با دوستانت بازی کن، رتبه‌ات را بالا ببر و در لیگ‌های شطرنج آنلاین رقابت کن.":"Play with friends, climb the rankings, and compete in online chess tournaments.",
    "شروع بازی":"Play now","+ ساخت اتاق":"+ Create room","بازی‌ها":"Games","بازیکنان":"Players",
    "اتاق‌های فعال":"Active rooms","صفحه نمایشی شطرنج":"Chess preview","شروع سریع":"Quick start",
    "بازی خودت را انتخاب کن":"Choose how to play","بازی سریع":"Quick game",
    "سریع وارد یک بازی جدید شو.":"Jump into a new game quickly.","بازی کن":"Play",
    "ساخت اتاق":"Create room","اتاق اختصاصی بساز و دوستت را دعوت کن.":"Create a private room and invite a friend.",
    "ورود به اتاق":"Join room","با کد یا لینک دعوت وارد بازی شو.":"Join a game with a code or invite link.",
    "کد اتاق":"Room code","رقابت زنده":"Live games","اتاق‌های عمومی":"Public rooms",
    "بروزرسانی ↻":"Refresh ↻","در حال دریافت اتاق‌ها...":"Loading rooms...",
    "رقابت گروهی":"Tournament play","لیگ‌ها و مسابقات":"Tournaments",
    "ساخت لیگ جدید":"Create tournament","در قالب دوره‌ای، هر بازیکن با تمام اعضای لیگ یک‌بار بازی می‌کند.":"In round-robin format, every player faces every other player once.",
    "نام لیگ":"Tournament name","توضیحات (اختیاری)":"Description (optional)","نوع مسابقه":"Format",
    "دوره‌ای — همه با همه":"Round robin — everyone plays everyone","حذفی — برنده به دور بعد":"Knockout — winners advance",
    "ظرفیت بازیکن":"Player capacity","۴ بازیکن":"4 players","۸ بازیکن":"8 players",
    "زمان هر بازی":"Time control","۳ دقیقه + ۲ ثانیه":"3 min + 2 sec","۵ دقیقه":"5 minutes",
    "۱۰ دقیقه":"10 minutes","۱۰ دقیقه + ۵ ثانیه":"10 min + 5 sec","۱۵ دقیقه + ۱۰ ثانیه":"15 min + 10 sec",
    "ساخت لیگ":"Create tournament","برای ساخت یا عضویت در لیگ، ابتدا وارد حساب شوید.":"Log in to create or join a tournament.",
    "جزئیات رقابت":"Tournament details","لیگ":"Tournament","بستن":"Close","جدول امتیازات":"Standings",
    "برنامه مسابقات":"Schedule","بهترین بازیکنان":"Top players","بر اساس امتیاز":"By rating",
    "رتبه":"Rank","بازیکن":"Player","امتیاز":"Rating","بازیکنان و ارتباطات":"Players & community",
    "دوستان و ارتباطات":"Friends & community","جست‌وجوی بازیکن":"Find players",
    "نام کاربری یا نام نمایشی":"Username or display name","جست‌وجو":"Search",
    "درخواست‌های دریافتی":"Incoming requests","درخواست‌های ارسالی":"Sent requests","دوستان من":"My friends",
    "به‌روزرسانی‌ها":"Updates","خواندن همه":"Mark all as read","پنل مدیریت و گزارش‌ها":"Admin & reports",
    "دسترسی مدیر":"Administrator access","فیلتر گزارش‌ها":"Filter reports","در انتظار بررسی":"Pending",
    "در حال بررسی":"Under review","همه گزارش‌ها":"All reports","رسیدگی‌شده":"Resolved","ردشده":"Rejected",
    "نوع اتاق":"Room visibility","خصوصی":"Private","عمومی":"Public","زمان بازی":"Time control",
    "۱ دقیقه":"1 minute","۳ دقیقه":"3 minutes","۵ دقیقه + ۳ ثانیه":"5 min + 3 sec",
    "۱۵ دقیقه + ۱۰ ثانیه":"15 min + 10 sec","ساخت اتاق جدید":"Create a room",
    "تنظیمات بازی خودت را انتخاب کن.":"Choose your game settings.",
    "ورود به حساب":"Log in","ساخت حساب کاربری":"Create an account",
    "برای ادامه وارد حساب خود شوید":"Log in to continue",
    "اطلاعات خود را برای ساخت حساب وارد کنید":"Enter your details to create an account",
    "حساب کاربری ندارید؟":"Don't have an account?","قبلاً حساب ساخته‌اید؟":"Already have an account?",
    "نام کاربری":"Username","رمز عبور":"Password","نام نمایشی":"Display name","ایمیل":"Email",
    "لطفاً صبر کنید...":"Please wait...","بازیکن":"Player","امتیازدهی":"Rating",
    "بازی سریع":"Quick play","تماشای بازی":"Watch game","در حال بازی":"In progress",
    "پایان‌یافته":"Finished","منتظر بازیکن":"Waiting for a player",
    "هنوز اتاق عمومی‌ای ساخته نشده است.":"No public rooms have been created yet.",
    "برای مشاهده اتاق‌های عمومی ابتدا وارد حساب شو.":"Log in to view public rooms.",
    "برای ادامه ابتدا وارد حساب کاربری شو.":"Log in to continue.",
    "برای این کار ابتدا وارد حساب شوید.":"Log in to do this.",
    "در حال دریافت لیگ‌ها...":"Loading tournaments...",
    "هنوز لیگی ساخته نشده است؛ اولین لیگ را بسازید.":"No tournaments yet. Create the first one.",
    "در حال ثبت‌نام":"Registration open","در حال برگزاری":"In progress","لغوشده":"Cancelled",
    "مسابقه حذفی":"Knockout tournament","لیگ دوره‌ای شطرنج":"Round-robin chess tournament",
    "جزئیات و جدول":"Details & standings","عضویت در لیگ":"Join tournament","شروع لیگ":"Start tournament",
    "دور":"Round","مساوی":"Draw","برد سفید":"White wins","برد سیاه":"Black wins",
    "در انتظار بازی":"Waiting to play","ورود به مسابقه":"Open match",
    "همه اعلان‌ها خوانده شدند.":"All notifications marked as read.",
    "گزارشی برای این فیلتر وجود ندارد.":"No reports match this filter.",
    "در حال بررسی":"Under review","رسیدگی شد":"Mark resolved","رد گزارش":"Reject report",
    "محدودکردن حساب":"Ban account","رفع محدودیت حساب":"Unban account",
    "بازی‌های زنده":"Live games","لیگ‌های فعال":"Active tournaments","کاربران":"Users",
    "حساب‌های فعال":"Active accounts","گزارش‌های باز":"Open reports",
    "درخواست ناموفق بود.":"Request failed.","درخواست ناموفق بود":"Request failed",
    "کد اتاق معتبر نیست.":"Invalid room code.","کد اتاق از سرور دریافت نشد.":"The server did not return a room code.",
    "لینک دعوت معتبر نیست.":"Invalid invite link.","برای ورود به اتاق ابتدا وارد حساب کاربری شو.":"Log in to join this room.",
    "با موفقیت وارد حساب شدید":"You are now logged in.","حساب کاربری با موفقیت ساخته شد":"Your account was created.",
    "حساب ساخته شد؛ پیوند تأیید ایمیل را بررسی کنید.":"Account created. Check your email for the verification link.",
    "نام کاربری و رمز عبور را وارد کنید":"Enter your username and password",
    "ورود انجام شد اما اطلاعات کاربر دریافت نشد":"Login succeeded, but user details could not be loaded.",
    "سازنده:":"Created by:","بازیکن":"player","بازیکن":"players","اتاق ":"Room ",
    "بازیکن ·":"players ·","نوع:":"Format:","زمان:":"Time:","شما سازنده و عضو این لیگ هستید":"You created and joined this tournament",
    "با شروع لیگ، ثبت‌نام بسته می‌شود و برنامه تمام مسابقات ساخته می‌شود. ادامه می‌دهید؟":"Starting closes registration and creates the full match schedule. Continue?",
    "لیگ آغاز شد؛":"Tournament started;","مسابقه در":"matches across","دور ساخته شد.":"rounds were created.",
    "برای ساخت یا عضویت در لیگ، ابتدا وارد حساب شوید.":"Log in to create or join a tournament."
  };

  const replacements = Object.entries(translations).sort((a, b) => b[0].length - a[0].length);
  let language = "fa";
  let observer = null;

  function translateText(value) {
    if (language !== "en" || !value) return value;
    const trimmed = value.trim();
    if (translations[trimmed]) return value.replace(trimmed, translations[trimmed]);
    let result = value;
    for (const [fa, en] of replacements) {
      if (fa.length > 2 && result.includes(fa)) result = result.split(fa).join(en);
    }
    return result;
  }

  function translateElement(root) {
    if (language !== "en" || !root) return;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    for (const node of nodes) {
      if (!node.parentElement?.closest("script,style,noscript,textarea,[contenteditable='true']")) {
        const original = node.nodeValue;
        const translated = translateText(original);
        if (translated !== original) node.nodeValue = translated;
      }
    }
    const elements = root.querySelectorAll ? [root, ...root.querySelectorAll("input,textarea,button,option,[aria-label],[title]")] : [];
    for (const element of elements) {
      if (!element || !element.getAttribute) continue;
      for (const attr of ["placeholder", "aria-label", "title"]) {
        const value = element.getAttribute(attr);
        if (value) {
          const translated = translateText(value);
          if (translated !== value) element.setAttribute(attr, translated);
        }
      }
      if (element.tagName === "OPTION" && element.textContent) {
        const translated = translateText(element.textContent);
        if (translated !== element.textContent) element.textContent = translated;
      }
    }
  }

  function setLanguage(next, persist = true) {
    language = next === "en" ? "en" : "fa";
    document.documentElement.lang = language;
    document.documentElement.dir = language === "en" ? "ltr" : "rtl";
    document.body.classList.toggle("language-en", language === "en");
    document.body.classList.toggle("language-fa", language === "fa");
    if (persist) {
      try { localStorage.setItem(STORAGE_KEY, language); } catch {}
    }
    if (observer) observer.disconnect();
    if (language === "fa") {
      // Reloading restores the original Persian source strings without stale translated fragments.
      window.location.reload();
      return;
    }
    translateElement(document.body);
    observer = new MutationObserver((records) => {
      for (const record of records) {
        if (record.type === "characterData") {
          const translated = translateText(record.target.nodeValue);
          if (translated !== record.target.nodeValue) record.target.nodeValue = translated;
        } else {
          record.addedNodes.forEach((node) => {
            if (node.nodeType === Node.TEXT_NODE) {
              const translated = translateText(node.nodeValue);
              if (translated !== node.nodeValue) node.nodeValue = translated;
            } else if (node.nodeType === Node.ELEMENT_NODE) {
              translateElement(node);
            }
          });
        }
      }
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    updateToggle();
  }

  function updateToggle() {
    const button = document.getElementById("language-toggle");
    if (!button) return;
    button.textContent = language === "fa" ? "English" : "فارسی";
    button.setAttribute("aria-label", language === "fa" ? "Switch language to English" : "تغییر زبان به فارسی");
    button.setAttribute("title", language === "fa" ? "Switch to English" : "Switch to Persian");
  }

  function initialize() {
    const button = document.getElementById("language-toggle");
    button?.addEventListener("click", () => setLanguage(language === "fa" ? "en" : "fa"));
    let saved = "fa";
    try { saved = localStorage.getItem(STORAGE_KEY) || "fa"; } catch {}
    // Persian is the default on first visit; a saved user choice is respected.
    if (saved === "en") setLanguage("en", false);
    updateToggle();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initialize);
  else initialize();

  window.AtomicI18n = { getLanguage: () => language, setLanguage };
})();