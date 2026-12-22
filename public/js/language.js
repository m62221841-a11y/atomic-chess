(() => {
"use strict";
const dict = {
"صفحه اصلی Atomic Chess":"Atomic Chess home","ناوبری اصلی":"Main navigation","خانه":"Home","اتاق‌ها":"Rooms","لیگ‌ها":"Leagues","تورنمنت‌ها":"Tournaments","جدول رتبه‌بندی":"Leaderboard","رتبه‌بندی":"Leaderboard","تماشای زنده":"Watch live","دوستان":"Friends","کلن‌ها":"Clubs","آنلاین":"Online","ورود":"Log in","ثبت‌نام":"Sign up","پروفایل":"Profile",
"میدان رقابت آنلاین":"Online chess arena","حرکت بعدی":"Your next move","متعلق به توست":"is yours","با دوستانت بازی کن، رتبه‌ات را بالا ببر و در لیگ‌های شطرنج آنلاین رقابت کن.":"Play with friends, climb the rankings, and compete in online chess leagues.","شروع بازی":"Play","ساخت اتاق":"Create room","بازی با بات":"Play a bot","بازی‌ها":"Games","بازیکنان":"Players","اتاق‌های فعال":"Active rooms","صفحه نمایشی شطرنج":"Chessboard preview","شروع سریع":"Quick start","بازی خودت را انتخاب کن":"Choose how to play","بازی سریع":"Quick game","سریع وارد یک بازی جدید شو.":"Jump into a new game.","بازی کن":"Play now","اتاق اختصاصی بساز و دوستت را دعوت کن.":"Create a private room and invite a friend.","ورود به اتاق":"Join a room","با کد یا لینک دعوت وارد بازی شو.":"Join a game with an invite code or link.","کد اتاق":"Room code","رقابت زنده":"Live competition","اتاق‌های عمومی":"Public rooms","بروزرسانی ↻":"Refresh ↻","در حال دریافت اتاق‌ها...":"Loading rooms...","تماشای مسابقات":"Watch matches","بازی‌های زنده":"Live games","در حال دریافت بازی‌های زنده...":"Loading live games...","رقابت گروهی":"Team competition","لیگ‌های دوستانه":"Friendly leagues","ساخت لیگ جدید":"Create a league","لیگ‌ها کاملاً رایگان‌اند؛ با دوستانت یا بات‌ها بازی کن و جدول امتیازات بساز.":"Leagues are completely free. Play with friends or bots and build a leaderboard.","نام لیگ":"League name","توضیحات (اختیاری)":"Description (optional)","قوانین یا توضیح کوتاه":"Rules or a short description","ظرفیت بازیکن":"Player capacity","نوع برگزاری":"Format","دوره‌ای":"Round robin","حذفی":"Knockout","گروهی":"Groups","دسترسی":"Access","عمومی":"Public","خصوصی با کد دعوت":"Private with invite code","زمان هر بازی":"Time control","ساخت لیگ رایگان":"Create free league","ورود به لیگ خصوصی":"Join a private league","کد ۱۰ رقمی دعوت":"10-digit invite code","ورود با کد":"Join with code","در حال دریافت لیگ‌ها...":"Loading leagues...","جزئیات رقابت":"Competition details","مدیریت لیگ":"Manage league","نام کاربری بازیکن":"Player username","افزودن بازیکن":"Add player","نام کاربری برای دعوت":"Username to invite","ارسال دعوت":"Send invite","بات آسان":"Easy bot","بات متوسط":"Medium bot","بات سخت":"Hard bot","بات حرفه‌ای":"Expert bot","افزودن بات":"Add bot","جدول امتیازات":"Standings","مسابقات با بات":"Matches with bots","برنامه مسابقات":"Match schedule","رقابت رسمی":"Official competition","تورنمنت‌ها":"Tournaments","ساخت تورنمنت":"Create tournament","نام تورنمنت":"Tournament name","توضیحات":"Description","ظرفیت":"Capacity","قالب":"Format","ورودی هر نفر (تومان)":"Entry per player (IRR)","مبلغ جایزه (تومان)":"Prize amount (IRR)","توضیح جایزه":"Prize description","خصوصی با کد":"Private with code","زمان بازی":"Time control","این بخش فقط شبیه‌ساز است: هیچ پول واقعی دریافت یا پرداخت نمی‌شود. برای تست، نتیجهٔ موفق یا ناموفق را انتخاب کن.":"This is a simulator only: no real money is received or paid. Choose a success or failure result to test it.","در حال دریافت تورنمنت‌ها...":"Loading tournaments...","ارتباط بازیکنان":"Player connections","دوستان و دعوت‌ها":"Friends & invitations","دعوت بازیکن با نام کاربری":"Invite a player by username","نام کاربری دوستت":"Friend's username","جست‌وجو":"Search","درخواست‌های دوستی":"Friend requests","برای دیدن درخواست‌ها وارد حساب شو.":"Log in to view requests.","اعلان‌ها":"Notifications","گروه‌های بازیکنان":"Player groups","ساخت کلن جدید":"Create a club","نام کلن":"Club name","معرفی کوتاه کلن":"Short club description","نوع کلن":"Club type","ساخت کلن":"Create club","در حال دریافت کلن‌ها...":"Loading clubs...","گفت‌وگوی اعضا":"Member chat","چت کلن":"Club chat","بستن چت":"Close chat","پیامت را بنویس...":"Write your message...","ارسال":"Send","درخواست‌های عضویت کلن":"Club membership requests","بهترین بازیکنان":"Top players","بر اساس امتیاز":"By rating","رتبه":"Rank","امتیاز":"Rating","در حال دریافت رتبه‌بندی...":"Loading leaderboard...","بستن":"Close","ساخت اتاق جدید":"Create a new room","تنظیمات بازی خودت را انتخاب کن.":"Choose your game settings.","نوع اتاق":"Room type","خصوصی":"Private","ورود به حساب":"Log in","برای ادامه وارد حساب خود شو.":"Log in to continue.","نام نمایشی":"Display name","نام کاربری":"Username","ایمیل (اختیاری)":"Email (optional)","رمز عبور":"Password","فراموشی رمز عبور؟":"Forgot password?","ایمیل حساب":"Account email","حساب نداری؟":"Don't have an account?","بازیکن":"Player","هنوز معرفی‌ای ثبت نشده است.":"No bio has been added yet.","مدال‌ها و دستاوردها":"Badges & achievements","در حال دریافت...":"Loading...","بازی‌های اخیر":"Recent games","ویرایش پروفایل":"Edit profile","معرفی کوتاه":"Short bio","چند کلمه درباره خودت":"A few words about yourself","پیوند تصویر پروفایل (HTTPS)":"Profile image URL (HTTPS)","ذخیره پروفایل":"Save profile","شخصی‌سازی صفحه شطرنج":"Customize chessboard","رنگ صفحه":"Board colors","سبز کلاسیک":"Classic green","آبی":"Blue","چوبی":"Wood","خاکستری":"Slate","ظاهر مهره‌ها":"Piece style","کلاسیک":"Classic","پررنگ":"Bold","ملایم":"Soft","ذخیرهٔ ظاهر صفحه":"Save board appearance","ارسال دوباره لینک تأیید ایمیل":"Resend email verification link","انتخاب رمز عبور جدید":"Choose a new password","رمز تازه‌ای با حداقل ۱۰ کاراکتر وارد کن.":"Enter a new password with at least 10 characters.","رمز عبور جدید":"New password","تکرار رمز عبور جدید":"Repeat new password","یک حرکت می‌تواند همه‌چیز را تغییر دهد.":"One move can change everything.",
"خروج از بازی":"Leave game","اتاق ":"Room ","چت":"Chat","تاریخچهٔ حرکات":"Move history","هنوز حرکتی ثبت نشده.":"No moves yet.","روشن کردن میکروفون":"Enable microphone","قطع گفت‌وگوی صوتی":"Leave voice chat","میکروفون خاموش است.":"Microphone is off.","مهره حریف":"Opponent","بازیکن مقابل":"Opponent","در انتظار بازیکن":"Waiting for a player","در انتظار حریف":"Waiting for opponent","در حال بازی":"In progress","پایان‌یافته":"Finished","مساوی":"Draw","برد سفید":"White wins","برد سیاه":"Black wins","تسلیم شدن":"Resign","درخواست برگشت آخرین حرکت":"Request takeback","شما":"You","سفید":"White","سیاه":"Black","زمان":"Time","تماشاگر":"Spectator","در انتظار":"Waiting",
"کپی PGN":"Copy PGN","PGN بازی کپی شد.":"Game PGN copied.","کپی شد":"Copied","کپی PGN انجام نشد.":"Could not copy PGN.",
"تحلیل بازی":"Analyze game","نتیجهٔ بررسی ۱۲ حرکت پایانی":"Last 12 moves analysis","در حال تحلیل آخرین حرکت‌ها با موتور شطرنج...":"Analyzing the latest moves with the chess engine...","تحلیل برای این بازی در دسترس نبود.":"Analysis is unavailable for this game.",
"بازی دوباره":"Play again","بازگشت به خانه":"Back to home","بستن نتیجه":"Close result","درخواست بازی مجدد":"Request rematch","درخواست ارسال شد...":"Request sent...","در انتظار پاسخ حریف":"Waiting for opponent's response",
"بازی تمام شد؛ سفید برنده شد.":"Game over; White wins.","بازی تمام شد؛ سیاه برنده شد.":"Game over; Black wins.","بازی با نتیجه مساوی تمام شد.":"The game ended in a draw.","بازی به پایان رسید.":"The game has ended.","بازی با نتیجه مساوی تمام شد":"The game ended in a draw",
"کیش‌ومات! بازی به پایان رسید.":"Checkmate! The game is over.","نوبت شماست.":"Your turn.","نوبت حریف است.":"Opponent's turn.","در حال تماشای زندهٔ مسابقه.":"Watching live game.","شاه در کیش است!":"The king is in check!","شاه مات شده است!":"Checkmate!",
"برای ادامه ابتدا وارد حساب کاربری شو.":"Log in to continue.","برای ورود به اتاق ابتدا وارد حساب کاربری شو.":"Log in to enter the room.","لینک دعوت معتبر نیست.":"Invalid invitation link.","اتاق پیدا نشد.":"Room not found.","این اتاق دیگر فعال نیست.":"This room is no longer active.",
"هنوز بازی پایان‌یافته‌ای ثبت نشده است.":"No completed games yet.","مقابل @":"Against @","بازیکن ناشناس":"Unknown player","مساوی":"Draw","برد":"Win","باخت":"Loss",
"در حال دریافت مسابقات زنده...":"Loading live games...","در حال دریافت...":"Loading...","در حال بارگذاری...":"Loading...","ذخیره پروفایل":"Save profile","پروفایل ذخیره شد.":"Profile saved.","تغییر سختی":"Change difficulty","بازگشت به خانه":"Back to home",
"کیش‌ومات شدی؛ بات برنده شد.":"Checkmate — the bot wins.","آفرین! تو بات را مات کردی.":"Well done! You checkmated the bot.","بازی مساوی شد.":"The game is a draw.","بات در حال فکر کردن است...":"The bot is thinking...","نوبت توست؛ سفید بازی می‌کند.":"Your turn; you play White.","نوبت بات است.":"The bot's turn.","هنوز حرکتی انجام نشده.":"No moves have been made yet.","وضعیت بازی":"Game status","تو سفید هستی؛ بات سیاه بازی می‌کند.":"You are White; the bot plays Black.","سطح: ":"Level: ",
"نام کاربری معتبر نیست.":"Invalid username.","بازیکن پیدا نشد.":"Player not found.","درخواست ناموفق بود":"Request failed","خطای داخلی سرور رخ داده است.":"An internal server error occurred."
};
const reverse = Object.fromEntries(Object.entries(dict).map(([fa,en])=>[en,fa]));
const reverse = Object.fromEntries(Object.entries(dict).map(([fa,en])=>[en,fa]));
const textOriginal = new WeakMap(), attrOriginal = new WeakMap();
const attrs = ["placeholder","aria-label","title"];
const getLang = () => { try { return localStorage.getItem("atomic-chess-language") || "fa"; } catch (_) { return "fa"; } };
function translate(value, lang) {
 const table = lang === "en" ? dict : reverse;
 const key = value.trim();
 if (table[key]) return value.replace(key, table[key]);
 // Translate known labels and phrases inside dynamically composed messages too.
 let output = value;
 const entries = Object.entries(table).sort((a, b) => b[0].length - a[0].length);
 for (const [source, target] of entries) {
   if (source.length < 2 || !output.includes(source)) continue;
   output = output.split(source).join(target);
 }
 return output;
}
function walk(node,lang) {
 if(node.nodeType===Node.TEXT_NODE){ if(!textOriginal.has(node)) textOriginal.set(node,node.nodeValue); const next=translate(textOriginal.get(node),lang); if(node.nodeValue!==next)node.nodeValue=next; return; }
 if(node.nodeType!==Node.ELEMENT_NODE)return;
 if(!attrOriginal.has(node))attrOriginal.set(node,{});
 const saved=attrOriginal.get(node);
 attrs.forEach(a=>{if(!(a in saved)&&node.hasAttribute(a))saved[a]=node.getAttribute(a);if(a in saved)node.setAttribute(a,translate(saved[a],lang));});
 Array.from(node.childNodes).forEach(n=>walk(n,lang));
}
function setLanguage(lang){
 lang=lang==="en"?"en":"fa";
 document.documentElement.lang=lang; document.documentElement.dir=lang==="en"?"ltr":"rtl";
 document.body.classList.toggle("ac-language-en",lang==="en");
 walk(document.body,lang);
 const btn=document.getElementById("ac-language-switch");
 if(btn){btn.textContent=lang==="fa"?"English":"فارسی";btn.setAttribute("aria-label",lang==="fa"?"Switch to English":"تغییر زبان به فارسی");}
 document.title=lang==="en"?"Atomic Chess | Online Chess":"Atomic Chess | شطرنج آنلاین";
 try{localStorage.setItem("atomic-chess-language",lang);}catch(_){}
 window.dispatchEvent(new CustomEvent("atomic:language-changed",{detail:{language:lang}}));
}
function init(){
 const actions=document.querySelector(".header-actions");
 if(actions&&!document.getElementById("ac-language-switch")){
  const btn=document.createElement("button");btn.type="button";btn.id="ac-language-switch";btn.className="button button-outline ac-language-switch";
  btn.addEventListener("click",()=>setLanguage(getLang()==="fa"?"en":"fa"));actions.appendChild(btn);
 }
 setLanguage(getLang());
 const observer=new MutationObserver(records=>records.forEach(record=>{
  const lang=getLang();
  if(record.type==="characterData")walk(record.target,lang);
  record.addedNodes&&record.addedNodes.forEach(node=>walk(node,lang));
 }));
 observer.observe(document.body,{childList:true,subtree:true,characterData:true});
}
const style=document.createElement("style");
style.textContent='.ac-language-switch{white-space:nowrap;min-width:76px}html[lang="en"] body{font-family:Inter,system-ui,-apple-system,"Segoe UI",sans-serif}html[lang="en"] input,html[lang="en"] textarea,html[lang="en"] select{direction:ltr;text-align:left}html[lang="fa"] input,html[lang="fa"] textarea,html[lang="fa"] select{direction:rtl}html[lang="en"] .ag-game-screen,html[lang="en"] .ag-game-layout{direction:ltr}';
document.head.appendChild(style);
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init,{once:true});else init();
window.AtomicLanguage={get:getLang,set:setLanguage,t:value=>translate(value,getLang())};
})();