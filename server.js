
"use strict";

require("dotenv").config();

const express = require("express");
const fs = require("fs");
const crypto = require("crypto");
const http = require("http");
const path = require("path");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const session = require("express-session");
const PgSession = require("connect-pg-simple")(session);
const { Server } = require("socket.io");

const { pool } = require("./src/config/database");
const { purgeExpiredBotGameHistory } = require("./src/services/game-history-retention");
const { purgeExpiredGameInvites } = require("./src/services/friend-request-retention");
const { purgeExpiredSocialContent } = require("./src/services/social-retention");

const authRoutes = require("./src/routes/auth");
const roomRoutes = require("./src/routes/rooms");
const userRoutes = require("./src/routes/users");
const tournamentRoutes = require("./src/routes/tournaments");
const socialRoutes = require("./src/routes/social");
const demoPaymentRoutes = require("./src/routes/demo-payments");
const adminRoutes = require("./src/routes/admin");
const { requireAuth } = require("./src/middleware/auth");

const { registerGameSocket, checkExpiredGames } = require("./src/sockets/game");
const { registerChatSocket } = require("./src/sockets/chat");
const { registerVoiceSocket } = require("./src/sockets/voice");

const app = express();
const server = http.createServer(app);

const PORT = Number(process.env.PORT) || 3000;
const NODE_ENV = process.env.NODE_ENV || "development";
const APP_URL = process.env.APP_URL || `http://localhost:${PORT}`;
const SESSION_SECRET = process.env.SESSION_SECRET;

if (
  NODE_ENV === "production" &&
  (!SESSION_SECRET ||
    SESSION_SECRET === "replace_this_with_a_long_random_secret")
) {
  throw new Error(
    "SESSION_SECRET must be set to a strong secret in production."
  );
}

if (NODE_ENV !== "production" && !SESSION_SECRET) {
  console.warn(
    "WARNING: Set a private SESSION_SECRET in your local .env file."
  );
}

if (NODE_ENV === "production") {
  app.set("trust proxy", 1);
}

app.disable("x-powered-by");

// Security headers
app.use(
  helmet({
    crossOriginEmbedderPolicy: false,
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],

        scriptSrc: [
          "'self'",
          "'wasm-unsafe-eval'",
          "https://cdn.jsdelivr.net",
          "https://cdnjs.cloudflare.com"
        ],

        styleSrc: [
          "'self'",
          "'unsafe-inline'",
          "https://fonts.googleapis.com"
        ],

        fontSrc: [
          "'self'",
          "data:",
          "https://fonts.gstatic.com"
        ],

        imgSrc: [
          "'self'",
          "data:",
          "https:"
        ],

        connectSrc: [
          "'self'",
          "https:",
          "wss:"
        ],

        mediaSrc: [
          "'self'",
          "blob:"
        ],

        objectSrc: ["'none'"],
        frameAncestors: ["'none'"],

        upgradeInsecureRequests:
          NODE_ENV === "production" ? [] : null
      }
    }
  })
);

// Request body limits
app.use(express.json({ limit: "120kb" }));
app.use(express.urlencoded({
  extended: false,
  limit: "20kb"
}));

// PostgreSQL-backed sessions
const sessionMiddleware = session({
  store: new PgSession({
    pool,
    tableName: "user_sessions",
    createTableIfMissing: true
  }),

  name: "atomic.sid",

  secret:
    SESSION_SECRET || "development-only-secret-change-me",

  resave: false,
  saveUninitialized: false,
  rolling: true,

  cookie: {
    httpOnly: true,
    secure: NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 1000 * 60 * 60 * 24 * 14
  }
});

app.use(sessionMiddleware);

// Same-origin protection for cookie-authenticated state-changing requests.
// SameSite=Lax is useful defense-in-depth, but checking Origin and Fetch
// Metadata also blocks cross-site POST/PUT/PATCH/DELETE requests.
const configuredAppOrigin = (() => {
  try {
    return new URL(APP_URL).origin;
  } catch {
    return null;
  }
})();

app.use((req, res, next) => {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) {
    return next();
  }

  const origin = req.get("origin");
  const fetchSite = req.get("sec-fetch-site");
  const requestOrigin = `${req.protocol}://${req.get("host")}`;

  // Use the actual public request origin so deployments on a custom
  // domain are not accidentally locked to localhost when APP_URL is unset.
  const allowedOrigins = new Set([requestOrigin, configuredAppOrigin].filter(Boolean));

  if (
    fetchSite === "cross-site" ||
    (origin && !allowedOrigins.has(origin))
  ) {
    return res.status(403).json({
      error: "درخواست از مبدأ غیرمجاز پذیرفته نشد."
    });
  }

  return next();
});

// General API rate limit
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 300,
  standardHeaders: "draft-8",
  legacyHeaders: false,

  message: {
    error:
      "تعداد درخواست‌ها بیش از حد مجاز است. کمی بعد دوباره تلاش کنید."
  }
});

app.use("/api", apiLimiter);

// Health check
app.get("/health", async (req, res) => {
  try {
    await pool.query("SELECT 1");

    res.status(200).json({
      status: "ok",
      service: "atomic-chess",
      database: "connected"
    });
  } catch (error) {
    console.error("Health check database error:", error.message);

    res.status(503).json({
      status: "error",
      service: "atomic-chess",
      database: "unavailable"
    });
  }
});

// Short-lived TURN credentials are generated on demand; the shared secret stays server-side.
app.get("/api/config/realtime", requireAuth, (req, res) => {
  const iceServers = [
    { urls: ["stun:stun.l.google.com:19302"] }
  ];

  const turnUrls = String(process.env.TURN_URL || "")
    .split(",")
    .map((url) => url.trim())
    .filter((url) => /^turns?:/i.test(url));

  if (turnUrls.length > 0 && process.env.TURN_SHARED_SECRET) {
    const expiresAt = Math.floor(Date.now() / 1000) + 60 * 60;
    const username = `${expiresAt}:${req.user.id}`;
    const credential = crypto
      .createHmac("sha1", process.env.TURN_SHARED_SECRET)
      .update(username)
      .digest("base64");

    iceServers.push({
      urls: turnUrls,
      username,
      credential
    });
  }

  res.set("Cache-Control", "no-store");
  return res.json({ iceServers });
});

// API routes
app.use("/api/auth", authRoutes);
app.use("/api/rooms", roomRoutes);
app.use("/api/users", userRoutes);
app.use("/api/tournaments", tournamentRoutes);
app.use("/api/social", socialRoutes);
app.use("/api/demo-payments", demoPaymentRoutes);
app.use("/api/admin", adminRoutes);

// Serve the locally installed single-threaded Stockfish WASM engine.
app.use(
  "/vendor/stockfish",
  express.static(path.join(__dirname, "node_modules", "stockfish", "bin"), {
    fallthrough: true,
    maxAge: "1d"
  })
);

// HTML stays revalidated so new asset versions load after deploy. Static
// assets use a short cache and versioned URLs for fast repeat visits.
app.use(express.static(path.join(__dirname, "public"), {
  etag: true,
  lastModified: true,
  maxAge: "1d",
  setHeaders(res, filePath) {
    if (/\.html$/i.test(filePath)) {
      res.setHeader("Cache-Control", "no-cache");
    } else {
      res.setHeader("Cache-Control", "public, max-age=86400");
    }
  }
}));

// Frontend fallback
app.get("*", (req, res, next) => {
  if (req.path.startsWith("/api/")) {
    return next();
  }

  res.sendFile(
    path.join(__dirname, "public", "index.html")
  );
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    error: "مسیر موردنظر پیدا نشد."
  });
});

// Central error handler
app.use((error, req, res, next) => {
  console.error("HTTP error:", error);

  if (res.headersSent) {
    return next(error);
  }

  res.status(error.status || 500).json({
    error:
      NODE_ENV === "production"
        ? "خطای داخلی سرور رخ داده است."
        : error.message || "خطای داخلی سرور"
  });
});

// Socket.IO
const io = new Server(server, {
  // Reflect the requesting origin only after allowRequest validates it below.
  // A fixed APP_URL defaulting to localhost breaks Socket.IO on hosted domains.
  cors: {
    origin: true,
    methods: ["GET", "POST"],
    credentials: true
  },

  allowRequest: (req, callback) => {
    const origin = req.headers.origin;
    const fetchSite = req.headers["sec-fetch-site"];
    const forwardedProto = String(
      req.headers["x-forwarded-proto"] || ""
    ).split(",")[0].trim();
    const protocol =
      forwardedProto || (req.socket.encrypted ? "https" : "http");
    const host = req.headers.host;
    const requestOrigin = host ? `${protocol}://${host}` : null;
    const allowedOrigins = new Set(
      [requestOrigin, configuredAppOrigin].filter(Boolean)
    );

    const allowed =
      fetchSite !== "cross-site" &&
      (!origin || allowedOrigins.has(origin));

    callback(null, allowed);
  },

  transports: ["websocket", "polling"],
  pingInterval: 25000,
  pingTimeout: 20000,
  maxHttpBufferSize: 1e6
});

// Expose Socket.IO to protected admin actions so banned accounts can be disconnected immediately.
app.set("io", io);

// Share sessions with Socket.IO
io.engine.use(sessionMiddleware);

// Revalidate the account when each realtime connection is established.
// This prevents a revoked or banned account from opening new sockets.
io.use(async (socket, next) => {
  const userId = socket.request?.session?.userId;

  if (!userId) {
    return next(new Error("برای اتصال به بازی ابتدا وارد حساب شوید."));
  }

  try {
    const result = await pool.query(
      `SELECT id
       FROM users
       WHERE id = $1
         AND (is_banned = FALSE OR ban_expires_at <= NOW())
       LIMIT 1`,
      [userId]
    );

    if (!result.rows[0]) {
      return next(new Error("این حساب اجازه اتصال به بازی را ندارد."));
    }

    return next();
  } catch (error) {
    return next(error);
  }
});

// Register socket features
registerGameSocket(io);
registerChatSocket(io);
registerVoiceSocket(io);

// Start server
async function startServer() {
  try {
    await pool.query("SELECT 1");

    const migrationsDirectory = path.join(__dirname, "database", "migrations");
    if (fs.existsSync(migrationsDirectory)) {
      const migrationFiles = fs.readdirSync(migrationsDirectory)
        .filter((file) => file.endsWith(".sql"))
        .sort();

      for (const file of migrationFiles) {
        const migrationSql = fs.readFileSync(
          path.join(migrationsDirectory, file),
          "utf8"
        );
        await pool.query(migrationSql);
        console.log(`Applied database migration: ${file}`);
      }
    }

    await pool.query("ALTER TABLE games ADD COLUMN IF NOT EXISTS last_move_at TIMESTAMPTZ");

    // Expire temporary account bans and record completion before accepting traffic.
    await runTemporaryBanCleanup();

    // Expire only personal bot-game PGN history; core match/game records remain intact.
    await runBotHistoryRetentionCleanup();
    await runGameInviteRetentionCleanup();
    await runSocialRetentionCleanup();

    server.listen(PORT, "0.0.0.0", () => {
      console.log(
        `Atomic Chess server is running on port ${PORT}`
      );

      console.log(`Environment: ${NODE_ENV}`);
    });

    // The database remains authoritative; this sweep finalizes timeouts
    // even if both players have disconnected.
    clockSweepTimer = setInterval(async () => {
      if (clockSweepRunning || isShuttingDown) return;
      clockSweepRunning = true;

      try {
        await checkExpiredGames(io);
      } catch (error) {
        console.error("Chess clock sweep failed:", error.message);
      } finally {
        clockSweepRunning = false;
      }
    }, 1000);

    clockSweepTimer.unref();

    botHistoryCleanupTimer = setInterval(() => {
      void runBotHistoryRetentionCleanup();
    }, BOT_HISTORY_CLEANUP_INTERVAL_MS);
    botHistoryCleanupTimer.unref();

    gameInviteCleanupTimer = setInterval(() => {
      void runGameInviteRetentionCleanup();
    }, GAME_INVITE_CLEANUP_INTERVAL_MS);
    gameInviteCleanupTimer.unref();

    socialRetentionCleanupTimer = setInterval(() => {
      void runSocialRetentionCleanup();
    }, SOCIAL_RETENTION_CLEANUP_INTERVAL_MS);
    socialRetentionCleanupTimer.unref();

    temporaryBanCleanupTimer = setInterval(() => {
      void runTemporaryBanCleanup();
    }, TEMPORARY_BAN_CLEANUP_INTERVAL_MS);
    temporaryBanCleanupTimer.unref();
  } catch (error) {
    console.error("Could not start Atomic Chess:", error);
    process.exit(1);
  }
}

// Graceful shutdown
let isShuttingDown = false;
let clockSweepTimer = null;
let clockSweepRunning = false;
const BOT_HISTORY_CLEANUP_INTERVAL_MS = 24 * 60 * 60 * 1000;
let botHistoryCleanupTimer = null;
let botHistoryCleanupRunning = false;
const GAME_INVITE_CLEANUP_INTERVAL_MS = 5 * 60 * 1000;
let gameInviteCleanupTimer = null;
let gameInviteCleanupRunning = false;
const SOCIAL_RETENTION_CLEANUP_INTERVAL_MS = 60 * 60 * 1000;
let socialRetentionCleanupTimer = null;
let socialRetentionCleanupRunning = false;
const TEMPORARY_BAN_CLEANUP_INTERVAL_MS = 60 * 1000;
let temporaryBanCleanupTimer = null;
let temporaryBanCleanupRunning = false;

async function runTemporaryBanCleanup() {
  if (temporaryBanCleanupRunning || isShuttingDown) return;
  temporaryBanCleanupRunning = true;
  try {
    const cleanupSql = [
      "WITH expired AS MATERIALIZED (",
      "  SELECT id, ban_reason, ban_expires_at FROM users",
      "  WHERE is_banned = TRUE AND ban_expires_at IS NOT NULL AND ban_expires_at <= NOW()",
      "  FOR UPDATE",
      "), cleared AS (",
      "  UPDATE users u SET is_banned = FALSE, ban_reason = NULL, ban_expires_at = NULL",
      "  FROM expired e WHERE u.id = e.id RETURNING u.id",
      "), history AS (",
      "  INSERT INTO admin_ban_history (admin_user_id, target_user_id, action, reason, expires_at)",
      "  SELECT NULL, e.id, 'expired', COALESCE(e.ban_reason, 'پایان خودکار بن موقت'), e.ban_expires_at",
      "  FROM expired e JOIN cleared c ON c.id = e.id",
      ")",
      "INSERT INTO admin_audit_log (admin_user_id, action, target_type, target_id, reason, details)",
      "SELECT NULL, 'temporary_ban_expired', 'user', e.id::text,",
      "       COALESCE(e.ban_reason, 'پایان خودکار بن موقت'),",
      "       jsonb_build_object('expiresAt', e.ban_expires_at)",
      "FROM expired e JOIN cleared c ON c.id = e.id"
    ].join("\n");
    const result = await pool.query(cleanupSql);
    if (result.rowCount > 0) {
      console.log("Expired temporary bans processed:", result.rowCount);
    }
  } catch (error) {
    console.error("Temporary-ban expiry cleanup failed:", error.message);
  } finally {
    temporaryBanCleanupRunning = false;
  }
}

async function runBotHistoryRetentionCleanup() {
  if (botHistoryCleanupRunning || isShuttingDown) return;
  botHistoryCleanupRunning = true;
  try {
    const deleted = await purgeExpiredBotGameHistory(pool);
    if (deleted > 0) {
      console.log(`Expired personal bot-game history removed: ${deleted}`);
    }
  } catch (error) {
    // Cleanup must never prevent the chess server from starting or running.
    console.error("Bot-game history retention cleanup failed:", error.message);
  } finally {
    botHistoryCleanupRunning = false;
  }
}

async function runGameInviteRetentionCleanup() {
  if (gameInviteCleanupRunning || isShuttingDown) return;
  gameInviteCleanupRunning = true;
  try {
    const deleted = await purgeExpiredGameInvites(pool);
    if (deleted > 0) {
      console.log(`Expired game invitations removed: ${deleted}`);
    }
  } catch (error) {
    // Cleanup must never prevent the chess server from starting or running.
    console.error("Game-invitation retention cleanup failed:", error.message);
  } finally {
    gameInviteCleanupRunning = false;
  }
}

async function runSocialRetentionCleanup() {
  if (socialRetentionCleanupRunning || isShuttingDown) return;
  socialRetentionCleanupRunning = true;
  try {
    const deleted = await purgeExpiredSocialContent(pool);
    const total = deleted.directMessages + deleted.clubMessages + deleted.chatImages + deleted.newsPosts;
    if (total > 0) {
      console.log(
        `Expired social content removed: ${deleted.directMessages} private messages, ${deleted.clubMessages} club messages, ${deleted.chatImages} chat images, ${deleted.newsPosts} news posts`
      );
    }
  } catch (error) {
    console.error("Social retention cleanup failed:", error.message);
  } finally {
    socialRetentionCleanupRunning = false;
  }
}

async function shutdown(signal) {
  if (isShuttingDown) {
    return;
  }

  isShuttingDown = true;

  if (clockSweepTimer) {
    clearInterval(clockSweepTimer);
    clockSweepTimer = null;
  }

  if (botHistoryCleanupTimer) {
    clearInterval(botHistoryCleanupTimer);
    botHistoryCleanupTimer = null;
  }

  if (gameInviteCleanupTimer) {
    clearInterval(gameInviteCleanupTimer);
    gameInviteCleanupTimer = null;
  }
  if (socialRetentionCleanupTimer) {
    clearInterval(socialRetentionCleanupTimer);
    socialRetentionCleanupTimer = null;
  }
  if (temporaryBanCleanupTimer) {
    clearInterval(temporaryBanCleanupTimer);
    temporaryBanCleanupTimer = null;
  }

  console.log(
    `${signal} received. Shutting down Atomic Chess...`
  );

  const forceExitTimer = setTimeout(() => {
    console.error("Forced shutdown after timeout.");
    process.exit(1);
  }, 10000);

  forceExitTimer.unref();

  io.close(async () => {
    try {
      await pool.end();

      clearTimeout(forceExitTimer);

      console.log("Atomic Chess server stopped.");

      process.exit(0);
    } catch (error) {
      console.error("Shutdown error:", error);

      process.exit(1);
    }
  });
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));

startServer();
