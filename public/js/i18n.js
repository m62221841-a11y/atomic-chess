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

  Object.assign(translations, {
  "اتصال به سرور برقرار نیست.": "Not connected to the server.",
  "پاسخی از سرور دریافت نشد.": "No response from the server.",
  "پاسخ سرور معتبر نیست.": "The server response is invalid.",
  "پیامت را بنویس...": "Write your message...",
  "کپی لینک تماشا": "Copy spectator link",
  "تماشاگر": "Spectator",
  "حالت فقط‌خواندنی": "Read-only mode",
  "لینک دعوت کپی شد.": "Invite link copied.",
  "کپی خودکار ممکن نشد؛ لینک بالای صفحه را دستی کپی کن.": "Could not copy automatically. Copy the link above manually.",
  "مهره سفید": "White piece",
  "مهره سیاه": "Black piece",
  "حالت تماشا فعال است؛ امکان حرکت دادن مهره‌ها وجود ندارد.": "Spectator mode is active. You cannot move pieces.",
  "الان نوبت حریف است.": "It is your opponent's turn.",
  "دریافت حرکت‌های مجاز ناموفق بود.": "Could not load legal moves.",
  "مهره ارتقا را انتخاب کن: q وزیر، r رخ، b فیل، n اسب": "Choose promotion: q queen, r rook, b bishop, n knight.",
  "انتخاب مهره معتبر نیست.": "Invalid piece selection.",
  "حرکت انجام نشد.": "Move failed.",
  "هنوز حرکتی ثبت نشده.": "No moves have been recorded yet.",
  "تماشای بازی پایان یافته است.": "This game has ended.",
  "حالت تماشا فعال است؛ حرکت‌ها به‌صورت زنده نمایش داده می‌شوند.": "Spectator mode is active. Moves are shown live.",
  "بازی به پایان رسید.": "The game has ended.",
  "نوبت شماست.": "Your turn.",
  "نوبت حریف است.": "Opponent's turn.",
  "درخواست برگشت حرکت ارسال نشد.": "Could not send takeback request.",
  "درخواست برگشت برای حریف فرستاده شد؛ ۳۰ ثانیه فرصت پاسخ دارد.": "Takeback request sent. Your opponent has 30 seconds to respond.",
  "پیشنهاد مساوی ارسال شد.": "Draw offer sent.",
  "ارسال پیشنهاد مساوی ناموفق بود.": "Could not send draw offer.",
  "مطمئنی می‌خوای تسلیم بشی؟": "Are you sure you want to resign?",
  "تسلیم شدن انجام نشد.": "Could not resign.",
  "بازی تمام شد؛ سفید برنده شد.": "Game over; White wins.",
  "بازی تمام شد؛ سیاه برنده شد.": "Game over; Black wins.",
  "بازی با نتیجه مساوی تمام شد.": "The game ended in a draw.",
  "پیام نباید بیشتر از ۵۰۰ کاراکتر باشد.": "Messages must be 500 characters or fewer.",
  "ارسال پیام انجام نشد.": "Could not send message.",
  "مرورگر از دسترسی میکروفون پشتیبانی نمی‌کند.": "Your browser does not support microphone access.",
  "برای شنیدن صدای حریف، اجازه پخش صدا را بده.": "Allow audio playback to hear your opponent.",
  "برقراری ارتباط صوتی با مشکل روبه‌رو شد.": "There was a problem connecting voice chat.",
  "در حال آماده‌سازی اتصال صوتی و درخواست دسترسی میکروفون...": "Preparing voice chat and requesting microphone access...",
  "ورود به گفت‌وگوی صوتی ناموفق بود.": "Could not join voice chat.",
  "روشن کردن میکروفون در سرور انجام نشد.": "Could not enable the microphone on the server.",
  "خاموش کردن میکروفون": "Mute microphone",
  "میکروفون روشن است.": "Microphone is on.",
  "فعال‌سازی میکروفون ناموفق بود.": "Could not activate the microphone.",
  "روشن کردن میکروفون": "Unmute microphone",
  "گفت‌وگوی صوتی خاموش است.": "Voice chat is off.",
  "تغییر وضعیت میکروفون ناموفق بود.": "Could not change microphone state.",
  "میکروفون خاموش است.": "Microphone is off.",
  "حریف درخواست برگشت آخرین حرکت را داده است. قبول می‌کنی؟": "Your opponent requested a takeback. Accept?",
  "پاسخ به درخواست برگشت ثبت نشد.": "Could not respond to the takeback request.",
  "آخرین حرکت با توافق دو بازیکن برگشت داده شد.": "The last move was taken back by agreement.",
  "حریف با برگشت حرکت موافقت نکرد.": "Your opponent declined the takeback.",
  "حریف پیشنهاد مساوی داده است. قبول می‌کنی؟": "Your opponent offered a draw. Accept?",
  "حریف پیشنهاد مساوی را رد کرد.": "Your opponent declined the draw.",
  "حریف به بازی متصل شد.": "Your opponent connected.",
  "اتصال حریف قطع شد.": "Your opponent disconnected.",
  "بازیکن دیگری وارد گفت‌وگوی صوتی شد.": "Another player joined voice chat.",
  "یکی از بازیکنان از گفت‌وگوی صوتی خارج شد.": "A player left voice chat.",
  "میکروفون یکی از بازیکنان خاموش شد.": "A player's microphone was muted.",
  "میکروفون یکی از بازیکنان روشن شد.": "A player's microphone was unmuted.",
  "اتاق ساخته شد؛ منتظر ورود بازیکن دوم هستیم...": "Room created. Waiting for the second player...",
  "ورود به بازی انجام نشد.": "Could not join the game.",
  "بررسی وضعیت اتاق ناموفق بود.": "Could not check room status.",
  "این اتاق دیگر فعال نیست.": "This room is no longer active.",
  "در حال آماده‌سازی ورود به اتاق...": "Preparing to join the room...",
  "کتابخانه اتصال به سرور بارگذاری نشده است.": "The server connection library did not load.",
  "تماشای بازی انجام نشد.": "Could not start spectating.",
  "به‌صورت تماشاگر به بازی عمومی متصل شدی.": "You joined the public game as a spectator.",
  "اتصال به سرور برقرار نشد. صفحه را دوباره بارگذاری کن.": "Could not connect to the server. Reload the page.",
  "اتصال به سرور قطع شد. در حال تلاش برای اتصال مجدد...": "Server connection lost. Reconnecting...",
  "برای جست‌وجو حداقل دو نویسه وارد کن.": "Enter at least two characters to search.",
  "در حال جست‌وجو...": "Searching...",
  "بازیکنی با این مشخصات پیدا نشد.": "No players found.",
  "افزودن دوست": "Add friend",
  "گزارش بازیکن": "Report player",
  "موضوع گزارش را بنویس (۳ تا ۱۰۰ نویسه):": "Enter a report reason (3–100 characters):",
  "توضیحات تکمیلی (اختیاری):": "Additional details (optional):",
  "هنوز دوستی ثبت نشده است.": "You have no friends yet.",
  "درخواست دریافتی وجود ندارد.": "No incoming requests.",
  "درخواست ارسالی وجود ندارد.": "No outgoing requests.",
  "اعلان تازه‌ای وجود ندارد.": "No new notifications.",
  "مشاهده": "View",
  "علامت‌گذاری به‌عنوان خوانده‌شده": "Mark as read",
  "پذیرفتن": "Accept",
  "رد کردن": "Decline",
  "ایمیل را وارد کنید.": "Enter your email address.",
  "آدرس ایمیل را وارد کنید.": "Enter your email address.",
  "رمز عبور و تکرار آن یکسان نیستند.": "Passwords do not match.",
  "آدرس ایمیل با موفقیت تأیید شد.": "Email address verified.",
  "پیوند تأیید ایمیل معتبر نیست یا منقضی شده است.": "The email verification link is invalid or expired.",
  "پیوند بازیابی رمز معتبر نیست.": "The password reset link is invalid.",
  "از حساب خود خارج شدید": "You have been logged out.",
  "خروج از حساب ناموفق بود": "Could not log out.",
  "خطا در ورود یا ثبت‌نام": "Login or sign-up error",
  "محدودیت این حساب برداشته شود؟": "Remove this account restriction?",
  "حساب این کاربر محدود شود؟ نشست‌های فعال او نیز لغو می‌شوند.": "Ban this user? Their active sessions will also be revoked.",
  "موضوع گزارش": "Report reason",
  "توضیحات تکمیلی": "Additional details",
  "گزارش‌دهنده:": "Reporter:",
  "کاربر گزارش‌شده:": "Reported user:",
  "وضعیت:": "Status:",
  "بازی": "Games",
  "برد": "Wins",
  "باخت": "Losses",
  "سفید": "White",
  "سیاه": "Black",
  "امتیاز": "Rating",
  "بازیکن سفید": "White player",
  "بازیکن سیاه": "Black player"
});

  Object.assign(translations, {
  "Atomic Chess | شطرنج آنلاین": "Atomic Chess | Online Chess",
  "با دوستانت بازی کن، رتبه‌ات را بالا ببر و در لیگ‌های\n            شطرنج آنلاین رقابت کن.": "Play with friends, climb the rankings, and compete in online chess tournaments.",
  "در قالب دوره‌ای، هر بازیکن با تمام اعضای لیگ یک‌بار بازی می‌کند.": "In round-robin format, every player faces every other player once.",
  "۱۰ بازیکن": "10 players",
  "۱۲ بازیکن": "12 players",
  "۱۰ دقیقه + ۵ ثانیه": "10 min + 5 sec",
  "در حال دریافت رتبه‌بندی...": "Loading leaderboard...",
  "ایجاد اتاق": "Create room",
  "برای ادامه وارد حساب خود شو.": "Log in to continue.",
  "ایمیل (اختیاری)": "Email (optional)",
  "فراموشی رمز عبور؟": "Forgot password?",
  "ایمیل حساب": "Account email",
  "ارسال پیوند بازیابی": "Send recovery link",
  "حساب نداری؟": "Don't have an account?",
  "ارسال دوباره لینک تأیید ایمیل": "Resend email verification link",
  "خروج از حساب": "Log out",
  "انتخاب رمز عبور جدید": "Choose a new password",
  "رمز تازه‌ای با حداقل ۱۰ کاراکتر وارد کن.": "Enter a new password with at least 10 characters.",
  "رمز عبور جدید": "New password",
  "تکرار رمز عبور جدید": "Repeat new password",
  "ذخیره رمز جدید": "Save new password",
  "یک حرکت می‌تواند همه‌چیز را تغییر دهد.": "One move can change everything.",
  "نام کاربری": "Username",
  "نام نمایشی": "Display name",
  "نام لیگ": "Tournament name",
  "قوانین یا توضیح کوتاه": "Rules or a short description",
  "مثلاً لیگ دوستان": "e.g. Friends League",
  "اتاق اختصاصی بساز و دوستت را دعوت کن.": "Create a private room and invite a friend.",
  "بازی": "Games",
  "برد": "Wins",
  "امتیاز": "Rating",
  "ارسال": "Send",
  "پیام": "Message",
  "چت": "Chat",
  "حرکت‌ها": "Moves",
  "تاریخچه": "History",
  "پیشنهاد مساوی": "Offer draw",
  "تسلیم": "Resign",
  "درخواست برگشت حرکت": "Request takeback",
  "برگشت حرکت": "Takeback",
  "پذیرش": "Accept",
  "رد": "Decline",
  "کپی لینک": "Copy link",
  "گفت‌وگوی صوتی": "Voice chat",
  "میکروفون": "Microphone",
  "قطع اتصال": "Disconnect",
  "بازیکن": "Player",
  "حریف": "Opponent",
  "منتظر حریف": "Waiting for opponent",
  "سفید": "White",
  "سیاه": "Black",
  "نوبت": "Turn",
  "زمان": "Time",
  "پیام نباید بیشتر از ۵۰۰ کاراکتر باشد.": "Messages must be 500 characters or fewer."
});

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
    document.title = language === "en" ? "Atomic Chess | Online Chess" : "Atomic Chess | شطرنج آنلاین";
    const description = document.querySelector('meta[name="description"]');
    if (description) description.content = language === "en"
      ? "Atomic Chess - Play online chess with friends."
      : "Atomic Chess - پلتفرم آنلاین بازی شطرنج با دوستان";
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

  function installDirectionStyles() {
    if (document.getElementById("atomic-i18n-styles")) return;
    const style = document.createElement("style");
    style.id = "atomic-i18n-styles";
    style.textContent = `
      body.language-en { font-family: Arial, Inter, sans-serif; }
      body.language-en .app-shell { direction: ltr; }
      body.language-en .app-sidebar { right: auto; left: 18px; }
      body.language-en .modal-close { left: auto; right: 15px; }
      body.language-en .toast-container { left: auto; right: 20px; }
      body.language-en .join-room-form input { direction: ltr; }
      body.language-en .chess-preview { direction: ltr; }
      body.language-en .tournament-table { direction: ltr; }
      body.language-en .admin-report { border-inline-start: 0; border-inline-end: 3px solid rgba(215,173,72,.5); }
      body.language-en .footer { direction: ltr; }
      body.language-en .app-sidebar { text-align: left; }
      body.language-en .section-heading, body.language-en .room-card,
      body.language-en .topbar, body.language-en .header-actions { direction: ltr; }
      body.language-en .language-toggle { min-width: 76px; }
    `;
    document.head.appendChild(style);
  }

  function initialize() {
    installDirectionStyles();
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