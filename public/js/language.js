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
"نام کاربری معتبر نیست.":"Invalid username.","بازیکن پیدا نشد.":"Player not found.","درخواست ناموفق بود":"Request failed","خطای داخلی سرور رخ داده است.":"An internal server error occurred.",
"اتصال به سرور برقرار نیست.":"Not connected to the server.","پاسخی از سرور دریافت نشد.":"No response was received from the server.","پاسخ سرور معتبر نیست.":"The server response is invalid.",
"در حال بررسی وضعیت اتاق...":"Checking room status...","منتظریم بازیکن دوم وارد شود.":"Waiting for the second player to join.","لینک دعوت کپی شد.":"Invitation link copied.","لینک دعوت در بالای صفحه قرار دارد؛ آن را کپی کن.":"The invitation link is at the top of the page; copy it.","کپی خودکار ممکن نشد؛ لینک بالای صفحه را دستی کپی کن.":"Automatic copy failed; copy the link at the top manually.",
"دریافت حرکت‌های مجاز ناموفق بود.":"Could not load legal moves.","مهره ارتقا را انتخاب کن: q وزیر، r رخ، b فیل، n اسب":"Choose promotion: q queen, r rook, b bishop, n knight","انتخاب مهره معتبر نیست.":"Invalid piece selection.","حرکت انجام نشد.":"Move failed.","هنوز حرکتی ثبت نشده.":"No moves have been recorded.","تحلیل موتور Stockfish":"Stockfish engine analysis",
"مات":"Checkmate","کیش":"Check","درخواست برگشت آخرین حرکت":"Request takeback","ارسال درخواست برگشت حرکت انجام نشد.":"Could not send takeback request.","درخواست برگشت حرکت برای حریف فرستاده شد.":"Takeback request sent to your opponent.","پیشنهاد مساوی ارسال شد.":"Draw offer sent.","ارسال پیشنهاد مساوی ناموفق بود.":"Could not send draw offer.","مطمئنی می‌خوای تسلیم بشی؟":"Are you sure you want to resign?","تسلیم شدن انجام نشد.":"Resignation failed.",
"هیچ‌کدام برنده نشدید.":"Neither player won.","بازیکن سفید برنده شد.":"White wins.","بازیکن سیاه برنده شد.":"Black wins.","پایان با کیش‌ومات":"Checkmate","پایان با تسلیم یکی از بازیکنان":"Resignation","پایان به دلیل تمام شدن زمان":"Time expired","مساوی با توافق دو بازیکن":"Draw by agreement","مساوی با پات":"Draw by stalemate","مساوی با تکرار حرکت":"Draw by repetition",
"پیام نباید بیشتر از ۵۰۰ کاراکتر باشد.":"Messages cannot exceed 500 characters.","ارسال پیام انجام نشد.":"Could not send message.","مرورگر از دسترسی میکروفون پشتیبانی نمی‌کند.":"Your browser does not support microphone access.","برای شنیدن صدای حریف، اجازه پخش صدا را بده.":"Allow audio playback to hear your opponent.","برقراری ارتباط صوتی با مشکل روبه‌رو شد.":"Voice connection failed.","در حال آماده‌سازی اتصال صوتی و درخواست دسترسی میکروفون...":"Preparing voice connection and requesting microphone access...","ورود به گفت‌وگوی صوتی ناموفق بود.":"Could not join voice chat.","روشن کردن میکروفون در سرور انجام نشد.":"Could not enable the microphone on the server.","خاموش کردن میکروفون":"Mute microphone","میکروفون روشن است.":"Microphone is on.","فعال‌سازی میکروفون ناموفق بود.":"Could not activate the microphone.","گفت‌وگوی صوتی خاموش است.":"Voice chat is off.","تغییر وضعیت میکروفون ناموفق بود.":"Could not change microphone state.",
"حریف می‌خواهد یک بازی دیگر با تو انجام دهد. قبول می‌کنی؟":"Your opponent wants a rematch. Do you accept?","پاسخ به درخواست بازی مجدد ناموفق بود.":"Could not respond to the rematch request.","درخواست بازی مجدد رد شد.":"Rematch request declined.","حریف فعلاً درخواست بازی مجدد را نپذیرفت.":"Your opponent did not accept the rematch request.","کد اتاق جدید معتبر نیست.":"The new room code is invalid.",
"حریف درخواست کرده آخرین حرکت برگردانده شود. قبول می‌کنی؟":"Your opponent requested a takeback. Do you accept?","پاسخ به درخواست برگشت حرکت ناموفق بود.":"Could not respond to the takeback request.","درخواست برگشت حرکت را رد کردی.":"You declined the takeback request.","حریف درخواست برگشت حرکت را نپذیرفت.":"Your opponent declined the takeback request.","آخرین حرکت با موافقت دو طرف برگشت داده شد.":"The last move was taken back by mutual agreement.","حریف پیشنهاد مساوی داده است. قبول می‌کنی؟":"Your opponent offered a draw. Do you accept?","حریف پیشنهاد مساوی را رد کرد.":"Your opponent declined the draw offer.","حریف به بازی متصل شد.":"Your opponent connected.","اتصال حریف قطع شد.":"Your opponent disconnected.","بازیکن دیگری وارد گفت‌وگوی صوتی شد.":"Another player joined voice chat.","یکی از بازیکنان از گفت‌وگوی صوتی خارج شد.":"A player left voice chat.","میکروفون یکی از بازیکنان خاموش شد.":"A player's microphone was muted.","میکروفون یکی از بازیکنان روشن شد.":"A player's microphone was enabled.",
"اتاق ساخته شد؛ منتظر ورود بازیکن دوم هستیم...":"Room created; waiting for the second player...",
"برای مشاهده اتاق‌های عمومی ابتدا وارد حساب شو.":"Log in to view public rooms.","هنوز اتاق عمومی‌ای ساخته نشده است.":"No public rooms have been created yet.","کد اتاق از سرور دریافت نشد.":"Could not get the room code from the server.","کد اتاق معتبر نیست.":"Invalid room code.","جدول رتبه‌بندی هنوز در سرور فعال نشده است.":"The leaderboard is not available on the server yet.","برای تماشای مسابقات زنده، ابتدا وارد حساب کاربری شو.":"Log in to watch live matches.","در حال حاضر مسابقهٔ عمومی زنده‌ای برای تماشا وجود ندارد.":"There are no public live games to watch right now.","دریافت مسابقات زنده ناموفق بود.":"Could not load live games.",
"هنوز مدالی دریافت نشده؛ با بازی کردن اولین دستاوردت را بگیر.":"No badges yet. Play a game to earn your first achievement.","موتور تحلیل در دسترس نیست.":"The analysis engine is unavailable.","ظاهر ذخیره شد.":"Appearance saved.","ذخیره تنظیمات ناموفق بود.":"Could not save settings.","فعلاً اتاق عمومی آماده‌ای وجود ندارد. می‌تونی اتاق بسازی.":"No public rooms are available right now. You can create one.",
"آسان":"Easy","برای شروع و تمرین":"For beginners and practice","متوسط":"Medium","کمی فکر می‌کند و اشتباه هم دارد":"Thinks a little and may make mistakes","سخت":"Hard","چند حرکت جلوتر را بررسی می‌کند":"Looks several moves ahead","حرفه‌ای":"Expert","قوی‌ترین سطح این نسخه":"The strongest level in this version",
"مساوی؛ پات شد.":"Draw by stalemate.","مساوی؛ تکرار سه‌باره.":"Draw by threefold repetition.","مساوی؛ مهره کافی برای مات وجود ندارد.":"Draw by insufficient material.","کیش! نوبت توست.":"Check! Your turn.","ارتقای سرباز: q وزیر، r رخ، b فیل، n اسب":"Pawn promotion: q queen, r rook, b bishop, n knight","انتخاب نامعتبر است؛ یکی از q، r، b یا n را وارد کن.":"Invalid choice; enter q, r, b, or n.","ثبت بازی بات در تاریخچه ناموفق بود.": "Saving the bot game to your history failed.",
"مساوی؛ پات شد.":"Draw by stalemate.","مساوی؛ تکرار سه‌باره.":"Draw by threefold repetition.","مساوی؛ مهره کافی برای مات وجود ندارد.":"Draw by insufficient material.","کیش! نوبت توست.":"Check! Your turn.","ارتقای سرباز: q وزیر، r رخ، b فیل، n اسب":"Pawn promotion: q queen, r rook, b bishop, n knight","انتخاب نامعتبر است؛ یکی از q، r، b یا n را وارد کن.":"Invalid choice; enter q, r, b, or n.","ثبت نتیجه مسابقه انجام نشد.":"Could not save the match result.",
"در حال ثبت‌نام":"Registering","در حال برگزاری":"In progress","لغوشده":"Cancelled","نامشخص":"Unknown","لیگ دوره‌ای شطرنج":"Round-robin chess league","جزئیات و جدول":"Details and standings","شما سازنده و عضو این لیگ هستید":"You created and joined this league","شروع لیگ":"Start league","با شروع لیگ، ثبت‌نام بسته می‌شود و برنامه تمام مسابقات ساخته می‌شود. ادامه می‌دهید؟":"Starting the league closes registration and creates the full match schedule. Continue?","عضویت در لیگ":"Join league","هنوز لیگی ساخته نشده است؛ اولین لیگ را بسازید.":"No leagues yet. Create the first one.","هنوز بازیکنی ثبت‌نام نکرده است.":"No players have registered yet.","برنامه مسابقات پس از شروع لیگ ساخته می‌شود.":"The match schedule will be created when the league starts.","در انتظار بازی":"Waiting for game","بازیکن حذف شد.":"Player removed.","حذف بات":"Remove bot","فهرست لیگ به‌روزرسانی شد.":"League list updated.",
"درخواست تورنمنت ناموفق بود.":"Tournament request failed.","پرداخت آزمایشی موفق بود و ثبت‌نام انجام شد.":"Demo payment succeeded and registration is complete.","پرداخت آزمایشی ناموفق بود؛ ثبت‌نام انجام نشد.":"Demo payment failed; registration was not completed.","هنوز تورنمنتی ساخته نشده است.":"No tournaments have been created yet.","تورنمنت شطرنج":"Chess tournament","ثبت‌نام بسته و مسابقات ساخته می‌شود. ادامه می‌دهی؟":"Registration will close and matches will be created. Continue?","تورنمنت شروع شد؛ ":"Tournament started; "," مسابقه ساخته شد.":" matches created.","شبیه‌سازی پرداخت موفق":"Simulate successful payment","شبیه‌سازی پرداخت ناموفق":"Simulate failed payment","تورنمنت ساخته شد.":"Tournament created.",
"برای استفاده از این بخش ابتدا وارد حساب شو.":"Log in to use this section.","در حال دریافت درخواست‌ها...":"Loading requests...","هنوز دوستی ثبت نشده است.":"No friends yet.","قبول":"Accept","رد":"Decline","در انتظار پاسخ: @":"Awaiting response: @","دعوت به بازی":"Invite to game","ارسال دعوت ناموفق بود.":"Could not send invitation.","در حال جست‌وجو...":"Searching...","بازیکنی پیدا نشد.":"No players found.","ارسال درخواست":"Send request","در حال دریافت کلن‌ها...":"Loading clubs...","هنوز کلنی ساخته نشده است.":"No clubs have been created yet.","درخواست عضویت":"Request to join","درخواست‌های عضویت":"Membership requests","درخواست معلقی وجود ندارد.":"There are no pending requests.","فقط اعضای کلن":"Club members only","در حال دریافت پیام‌ها...":"Loading messages...","پیام‌ها فقط برای اعضای این کلن قابل مشاهده‌اند.":"Messages are visible only to members of this club.","پیام ارسال شد.":"Message sent.","دعوت‌های لیگ":"League invitations","دعوت لیگ جدیدی نداری.":"You have no new league invitations.","عملیات ناموفق بود.":"Operation failed.","قبول دعوت":"Accept invitation","اعلانی نداری.":"You have no notifications.","خواندن همه اعلان‌ها":"Mark all as read",
"Atomic Chess | شطرنج آنلاین":"Atomic Chess | Online Chess","شروع سریع":"Quick start","سریع وارد یک بازی جدید شو.":"Jump into a new game.","اتاق اختصاصی بساز و دوستت را دعوت کن.":"Create a private room and invite a friend.","با کد یا لینک دعوت وارد بازی شو.":"Join with an invite code or link.","بروزرسانی ↻":"Refresh ↻","در حال دریافت بازی‌های زنده...":"Loading live games...","لیگ‌ها کاملاً رایگان‌اند؛ با دوستانت یا بات‌ها بازی کن و جدول امتیازات بساز.":"Leagues are free. Play with friends or bots and build a leaderboard.","ظرفیت بازیکن":"Player capacity","۴ بازیکن":"4 players","۶ بازیکن":"6 players","۸ بازیکن":"8 players","۱۰ بازیکن":"10 players","۱۲ بازیکن":"12 players","نوع برگزاری":"Format","گروهی":"Groups","خصوصی با کد دعوت":"Private with invite code","زمان هر بازی":"Time control","۳ دقیقه + ۲ ثانیه":"3 min + 2 sec","۵ دقیقه + ۳ ثانیه":"5 min + 3 sec","۱۰ دقیقه + ۵ ثانیه":"10 min + 5 sec","۱۵ دقیقه + ۱۰ ثانیه":"15 min + 10 sec","ساخت لیگ رایگان":"Create free league","برای ساخت یا عضویت در لیگ، ابتدا وارد حساب شوید.":"Log in to create or join a league.","لیگ":"League","بستن":"Close","مدیریت لیگ":"Manage league","افزودن بازیکن":"Add player","بات‌ها فعلاً در فهرست لیگ قابل مدیریت‌اند؛ اجرای مسابقهٔ خودکار بات هنوز فعال نیست.":"Bots can be managed in the league list; automatic bot matches are not enabled here yet.","جدول امتیازات":"Standings","برنامه مسابقات":"Match schedule","جدا از لیگ‌های دوستانه؛ پرداخت‌ها در این نسخه کاملاً آزمایشی‌اند و پولی جابه‌جا نمی‌شود.":"Separate from friendly leagues; payments are simulated and no real money is transferred.","ورودی هر نفر (تومان)":"Entry per player (IRR)","مبلغ جایزه (تومان)":"Prize amount (IRR)","توضیح جایزه":"Prize details","خصوصی با کد":"Private with code","۳+۲":"3+2","۱۵+۱۰":"15+10","ارتباط بازیکنان":"Player connections","دوستان و دعوت‌ها":"Friends & invitations","دعوت بازیکن با نام کاربری":"Invite a player by username","برای دیدن درخواست‌ها وارد حساب شو.":"Log in to view requests.","گروه‌های بازیکنان":"Player groups","ساخت کلن جدید":"Create a club","نام کلن":"Club name","نوع کلن":"Club type","ساخت کلن":"Create club","در حال دریافت کلن‌ها...":"Loading clubs...","گفت‌وگوی اعضا":"Member chat","چت کلن":"Club chat","بستن چت":"Close chat","درخواست‌های عضویت کلن":"Club membership requests","بهترین بازیکنان":"Top players","بر اساس امتیاز":"By rating","در حال دریافت رتبه‌بندی...":"Loading leaderboard...","ساخت اتاق جدید":"Create a new room","تنظیمات بازی خودت را انتخاب کن.":"Choose your game settings.","نوع اتاق":"Room type","۱ دقیقه":"1 minute","۳ دقیقه":"3 minutes","۵ دقیقه":"5 minutes","۳۰ دقیقه":"30 minutes","ایجاد اتاق":"Create room","برای ادامه وارد حساب خود شو.":"Log in to continue.","فراموشی رمز عبور؟":"Forgot password?","ایمیل حساب":"Account email","ارسال پیوند بازیابی":"Send recovery link","حساب نداری؟":"Don't have an account?","بازی":"Game","برد":"Win","ذخیره رمز جدید":"Save new password","منتظر بازیکن":"Waiting for a player","هنوز بازیکنی در جدول امتیازات نیست.":"No players are on the leaderboard yet."," در برابر ":" vs ","زمان بازی: ":"Time control: "," · امتیازها: ":" · Ratings: ","مقابل ":"Against ","حرکت درخشان":"Brilliant move","حرکت خوب":"Good move","اشتباه":"Mistake","اشتباه بزرگ":"Blunder","بدون علامت ویژه":"No special annotation","حرکت ":"Move ","باز کردن پروفایل ناموفق بود.":"Could not open profile.","دریافت تنظیمات ظاهری ناموفق بود.":"Could not load appearance settings.","ذخیره پروفایل ناموفق بود.":"Could not save profile.",
"ساخت حساب کاربری":"Create account","برای ادامه وارد حساب خود شوید":"Log in to continue","اطلاعات خود را برای ساخت حساب وارد کنید":"Enter your details to create an account","حساب کاربری ندارید؟":"Don't have an account?","قبلاً حساب ساخته‌اید؟":"Already have an account?","نام کاربری و رمز عبور را وارد کنید":"Enter your username and password","لطفاً صبر کنید...":"Please wait...","ورود انجام شد اما اطلاعات کاربر دریافت نشد":"Login succeeded, but user details could not be loaded","با موفقیت وارد حساب شدید":"You are now logged in","حساب ساخته شد؛ پیوند تأیید ایمیل را بررسی کنید.":"Account created; check your email for the verification link.","حساب کاربری با موفقیت ساخته شد":"Account created successfully","خطا در ورود یا ثبت‌نام":"Login or sign-up failed","از حساب خود خارج شدید":"You have logged out","خروج از حساب ناموفق بود":"Could not log out",
"درخواست ناموفق بود.":"Request failed.","برای این کار ابتدا وارد حساب شوید.":"Log in first to do this.","ورود به مسابقه":"Enter match","حذف":"Remove","کد دعوت خصوصی: ":"Private invite code: ","دور ":"Round "," مقابل ":" vs "," (سطح ":" (Level ","برد بازیکن":"Player wins","برد بات":"Bot wins","شروع بازی با بات":"Start bot game","مسابقه‌ای با بات برنامه‌ریزی نشده است.":"No bot match has been scheduled.",
"مبلغ نمایشی: ":"Displayed amount: "," تومان · جایزهٔ نمایشی: ":" IRR · displayed prize: "," تومان · ":" IRR · "," نفر":" players","شروع تورنمنت":"Start tournament",
"دعوت بازی برای @":"Game invitation for @"," ارسال شد؛ وارد اتاق می‌شوی.":" sent; opening the room."," امتیاز":" rating","کلن بازیکنان Atomic Chess":"Atomic Chess players club"," عضو":" members"," · نقش شما: ":" · Your role: ","چت کلن «":"Club chat “",
"ایمیل حساب شما تأیید شده است.":"Your email address has been verified.","آدرس ایمیل را وارد کنید.":"Enter your email address.","رمز عبور و تکرار آن یکسان نیستند.":"The passwords do not match.","آدرس ایمیل با موفقیت تأیید شد.":"Email address verified successfully.","پیوند تأیید ایمیل معتبر نیست یا منقضی شده است.":"The email verification link is invalid or expired.","پیوند بازیابی رمز معتبر نیست.":"The password reset link is invalid.",
"خروج از تماشا":"Stop spectating","الان نوبت حریف است.":"It is your opponent's turn.","درخواست ارسال شد":"Request sent","بازی مساوی شد":"The game is a draw","پیروزی!":"Victory!","باختی!":"You lost!","بازی به پایان رسید":"The game has ended","درخواست بازی مجدد ارسال نشد.":"Could not send rematch request.","درخواست بازی مجدد برای حریف ارسال شد.":"Rematch request sent to your opponent.","هنوز هر دو بازیکن":"Both players have not joined yet.","ورود به بازی انجام نشد.":"Could not enter the game.","بررسی وضعیت اتاق ناموفق بود.":"Could not check room status.","در حال آماده‌سازی ورود به اتاق...":"Preparing to enter the room...","کتابخانه اتصال به سرور بارگذاری نشده است.":"The server connection library did not load.","اتصال به سرور برقرار نشد. صفحه را دوباره بارگذاری کن.":"Could not connect to the server. Reload the page.","اتصال به سرور قطع شد. در حال تلاش برای اتصال مجدد...":"Server connection lost. Reconnecting...",
"بازی با بات":"Play the bot","درجه سختی را انتخاب کن. با مهره سفید شروع می‌کنی.":"Choose a difficulty. You play White.","تغییر سختی":"Change difficulty","بازگشت به خانه":"Back to home","وضعیت بازی":"Game status","تو سفید هستی؛ بات سیاه بازی می‌کند.":"You are White; the bot plays Black.","شروع دوباره":"Restart game","برگشت دو حرکت":"Undo two moves","حرکت‌ها":"Moves","هنوز حرکتی انجام نشده.":"No moves have been made yet.","Atomic Chess · بازی با بات":"Atomic Chess · Play the Bot","صفحه شطرنج":"Chessboard","ارتقای سرباز: q وزیر، r رخ، b فیل، n اسب":"Promote pawn: q queen, r rook, b bishop, n knight","انتخاب نامعتبر است؛ یکی از q، r، b یا n را وارد کن.":"Invalid choice; enter q, r, b, or n.","کیش‌ومات شدی؛ بات برنده شد.":"Checkmate — the bot wins.","آفرین! تو بات را مات کردی.":"Well done! You checkmated the bot.","مساوی؛ پات شد.":"Draw by stalemate.","مساوی؛ تکرار سه‌باره.":"Draw by threefold repetition.","مساوی؛ مهره کافی برای مات وجود ندارد.":"Draw by insufficient material.","بازی مساوی شد.":"The game is a draw.","کیش! نوبت توست.":"Check! Your turn.","نوبت توست؛ سفید بازی می‌کند.":"Your turn; you play White.","نوبت بات است.":"The bot's turn.","بات در حال فکر کردن است...":"The bot is thinking...","سطح: ":"Level: ","آسان":"Easy","متوسط":"Medium","سخت":"Hard","حرفه‌ای":"Expert","برای شروع و تمرین":"For beginners and practice","کمی فکر می‌کند و اشتباه هم دارد":"Thinks a little and may make mistakes","چند حرکت جلوتر را بررسی می‌کند":"Looks several moves ahead","قوی‌ترین سطح این نسخه":"The strongest level in this version","پیروزی!":"Victory!","باختی!":"You lost!","بازی به پایان رسید":"The game has ended","کپی PGN":"Copy PGN","کپی شد":"Copied","PGN بازی کپی شد.":"Game PGN copied.","کپی PGN انجام نشد.":"Could not copy PGN.","نتیجه مسابقه ثبت شد.":"Match result saved.","اتاق ":"Room ","در حال دریافت...":"Loading...","هنوز بازی پایان‌یافته‌ای ثبت نشده است.":"No completed games yet.","مقابل ":"Against ","مساوی":"Draw","برد":"Win","باخت":"Loss","بازیکن ناشناس":"Unknown player","رتبه":"Rank","امتیاز":"Rating","بازیکنان":"Players","ورود به اتاق":"Join room","اتاق ساخته شد؛ منتظر ورود بازیکن دوم هستیم...":"Room created; waiting for the second player to join...","برای مشاهده اتاق‌های عمومی ابتدا وارد حساب شو.":"Log in to view public rooms.","هنوز اتاق عمومی‌ای ساخته نشده است.":"No public rooms have been created yet.","هنوز بازیکنی در جدول امتیازات نیست.":"No players are on the leaderboard yet.","جدول رتبه‌بندی هنوز در سرور فعال نشده است.":"The leaderboard is not available on the server yet.","دریافت مسابقات زنده ناموفق بود.":"Could not load live games.","در حال حاضر مسابقهٔ عمومی زنده‌ای برای تماشا وجود ندارد.":"There are no public live games to watch right now.","در حال دریافت مسابقات زنده...":"Loading live games...","برای تماشای مسابقات زنده، ابتدا وارد حساب کاربری شو.":"Log in to watch live matches.","هنوز مدالی دریافت نشده؛ با بازی کردن اولین دستاوردت را بگیر.":"No badges yet. Play a game to earn your first achievement.","بازیکن پیدا نشد.":"Player not found.","درخواست ناموفق بود.":"Request failed.","عملیات ناموفق بود.":"Operation failed.","ذخیره پروفایل ناموفق بود.":"Could not save profile.","دریافت تنظیمات ظاهری ناموفق بود.":"Could not load appearance settings.","ظاهر ذخیره شد.":"Appearance saved.","کیش‌ومات! بازی به پایان رسید.":"Checkmate! The game is over.","شاه در کیش است!":"The king is in check!","هنوز حرکتی ثبت نشده.":"No moves yet.","بازی دوباره":"Play again","بستن نتیجه":"Close result","در انتظار بازیکن":"Waiting for a player","در انتظار حریف":"Waiting for opponent","در حال بازی":"In progress","پایان‌یافته":"Finished","آنلاین":"Online","آفلاین":"Offline",
"پیام‌های کلن":"Club messages",
"در برابر":"against",
"زمان بازی:":"Time control:",
"مقابل":"vs.",
"پاسخی از سرور":"a response from the server",
"مهره سفید":"White piece",
"مهره سیاه":"Black piece",
"ارسال شد؛ وارد اتاق می‌شوی.":"Sent; you will enter the room.",
"نقش شما:":"Your role:",
"درخواست لیگ ناموفق بود.":"The league request failed.",
"لیگ آغاز شد؛":"The league has started;",
"کد دعوت خصوصی:":"Private invite code:",
"برای ادامه ابتدا وارد حساب شو.":"Log in first to continue.",
"مبلغ نمایشی:":"Demo amount:",
"تورنمنت شروع شد؛":"The tournament has started;",
"مسابقه ساخته شد.":"Match created.",
"هنوز تأیید نشده است.":"has not been verified yet.",
"۴":"4",
"۶":"6",
"۸":"8",
"۱۰":"10",
"دقیقه":"min",
"ثانیه":"sec",
"امتیاز تجربه":"Experience points","سطح ":"Level "," XP تا سطح بعدی":" XP to next level",
"دنبال کردن":"Follow","لغو دنبال‌کردن":"Unfollow","مسدود کردن":"Block","رفع مسدودی":"Unblock","گزارش بازیکن":"Report player",
"دنبال‌کنندگان: ":"Followers: ","دنبال‌شده‌ها: ":"Following: ",
"آیا این بازیکن را مسدود می‌کنی؟":"Block this player?","مسدودسازی این بازیکن برداشته شود؟":"Unblock this player?",
"جزئیات گزارش را بنویس (اختیاری):":"Describe the issue (optional):",
"گزارش ثبت شد و برای بررسی نگهداری می‌شود.":"Report saved for review.",
"بازیکن مسدود شد.":"Player blocked.","مسدودسازی برداشته شد.":"Block removed.",
"بازیکن دنبال شد.":"Player followed.","دنبال‌کردن لغو شد.":"Unfollowed.",
"نمی‌توانی خودت را دنبال کنی.":"You cannot follow yourself.",
"به‌دلیل تنظیمات مسدودسازی امکان دنبال‌کردن وجود ندارد.":"Following is unavailable because of block settings.",
"نمی‌توانی خودت را مسدود کنی.":"You cannot block yourself.",
"دریافت اطلاعات اجتماعی ناموفق بود.":"Could not load social information.",
"ثبت گزارش ناموفق بود.":"Could not submit report.",
"رتبه‌بندی فصل جاری":"Current season standings","در حال دریافت جدول فصل...":"Loading seasonal standings...","فصل ":"Season ","امتیاز لیگ":"League points",
"هنوز امتیازی در این فصل ثبت نشده است.":"No points have been recorded this season yet.",
"رقابت کلن‌ها":"Club competition","در حال دریافت رتبه‌بندی کلن‌ها...":"Loading club standings...",
"رتبه‌بندی کلن‌ها هنوز موجود نیست.":"No club standings yet.",
"میانگین امتیاز: ":"Average rating: ","اعضا: ":"Members: ","بردها: ":"Wins: ",
"ساخت جام Atomic":"Create Atomic Cup","جام Atomic":"Atomic Cup",
"ثبت‌نام رایگان":"Join for free","ثبت‌نام با موفقیت انجام شد.":"Registration completed.",
"رفتار آزاردهنده":"Harassment","تقلب":"Cheating","هرزنامه":"Spam","محتوای نامناسب":"Inappropriate content","سایر":"Other","دلیل گزارش":"Report reason",
"این ارتباط به‌دلیل تنظیمات مسدودسازی امکان‌پذیر نیست.":"This connection is unavailable due to block settings.",
"برای این بازیکن به‌تازگی گزارشی فرستاده‌ای.":"You recently reported this player.",
"دریافت جدول فصل ناموفق بود.":"Could not load seasonal standings.",
"دریافت رتبه‌بندی کلن‌ها ناموفق بود.":"Could not load club standings.",
"این بازیکن پیدا نشد.":"Player not found.",
"برای این تورنمنت از مسیر ثبت‌نام آزمایشی استفاده کن.":"Use the demo registration flow for this competition."
"ارسال دعوت ناموفق بود.":"Could not send the invitation.",
" ارسال شد.":" sent.",
"هنوز دوستی نداری.":"You don't have any friends yet.",
"هنوز دوستی نداری. از بخش دوستان، دوست جدید اضافه کن.":"You don't have any friends yet. Add a friend from the Friends section.",
"دوستی برای شروع گفت‌وگو وجود ندارد.":"You have no friends to start a conversation with.",
"برای شروع گفت‌وگو انتخاب کن":"Choose someone to start a conversation",
"برای دیدن پیام‌ها وارد حساب شو.":"Log in to view your messages.",
"شما":"You",
"دوست":"Friend",
"فقط":"Only",
"مسدود":"Blocked",
"گفت‌وگو با ":"Chat with ",
"در حال دریافت پیام‌ها...":"Loading messages...",
"این گفت‌وگو فقط بین شما و دوستتان قابل مشاهده است.":"This conversation is visible only to you and your friend.",
"پیام ارسال شد.":"Message sent.",
"در حال دریافت درخواست‌ها...":"Loading requests...",
"در حال دریافت دوستان...":"Loading friends...",
"درخواست دوستی جدیدی نداری.":"You have no new friend requests.",
"قبول":"Accept",
"رد":"Decline",
"در انتظار پاسخ: @":"Awaiting response: @",
"در حال جست‌وجو...":"Searching...",
"بازیکنی پیدا نشد.":"No players found.",
" امتیاز":" rating",
"ارسال درخواست":"Send request",
"در حال دریافت کلن‌ها...":"Loading clubs...",
"هنوز کلنی ساخته نشده است.":"No clubs have been created yet.",
"کلن بازیکنان Atomic Chess":"Atomic Chess players club",
" عضو":" members",
" · نقش شما: ":" · Your role: ",
"درخواست عضویت":"Request to join",
"درخواست‌های عضویت":"Membership requests",
"عضو هیچ کلنی نیستی.":"You are not a member of any club.",
"ورود به چت":"Open chat",
"درخواست معلقی وجود ندارد.":"There are no pending requests.",
"بازیکن":"Player",
"فقط اعضای کلن":"Club members only",
"چت کلن «":"Club chat: “",
"پیام‌ها فقط برای اعضای این کلن قابل مشاهده‌اند.":"Messages are visible only to members of this club.",
"اعلانی نداری.":"You have no notifications.",
"ورود به اتاق":"Join room",
"خواندن همه اعلان‌ها":"Mark all as read",
"هنوز خبری منتشر نشده است.":"No news has been published yet.",
"مدیریت":"Manage",
" · حذف خودکار پس از یک ماه":" · Automatically deleted after one month",
"خبر منتشر شد.":"News published.",
"درخواست عضویت کلن":"Club membership request",
"درخواست عضویت برای مدیر کلن ارسال شد.":"Your membership request was sent to the club manager.",
"فقط مدیران کلن می‌توانند درخواست‌ها را ببینند.":"Only club admins can view requests.",
"اجازه مدیریت این کلن را نداری.":"You do not have permission to manage this club.",
"شناسه کلن معتبر نیست.":"Invalid club ID.",
"کلن پیدا نشد.":"Club not found.",
"عضو این کلن هستی.":"You are already a member of this club.",
"کلن ساخته شد.":"Club created.",
"نام این کلن قبلاً ثبت شده است.":"This club name is already taken.",
"درخواست کلن پذیرفته شد":"Club request accepted",
"درخواست کلن رد شد":"Club request declined",
"درخواست عضویتت پذیرفته شد.":"Your membership request was accepted.",
"درخواست عضویتت رد شد.":"Your membership request was declined.",
"عضو جدید اضافه شد.":"New member added.",
"فقط اعضای کلن می‌توانند چت آن را ببینند.":"Only club members can view this chat.",
"فقط اعضای کلن می‌توانند پیام بفرستند.":"Only club members can send messages.",
"بازیکن پیدا نشد.":"Player not found.",
"دنبال‌کردن لغو شد.":"You are no longer following this player.",
"مسدودسازی برداشته شد.":"User unblocked.",
"اطلاعات گزارش معتبر نیست.":"Invalid report details.",
"نمی‌توانی خودت را گزارش کنی.":"You cannot report yourself.",
"اجازه انتشار خبر نداری.":"You are not allowed to publish news.",
"عنوان یا متن خبر معتبر نیست.":"The news title or content is invalid.",
};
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
 if (lang === "en") {
   const persianDigits = "۰۱۲۳۴۵۶۷۸۹";
   output = output.replace(/[۰-۹]/g, digit => String(persianDigits.indexOf(digit)));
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