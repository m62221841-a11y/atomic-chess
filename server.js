
"use strict";

require("dotenv").config();

const express = require("express");
const http = require("http");
const path = require("path");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const session = require("express-session");
const PgSession = require("connect-pg-simple")(session);
const { Server } = require("socket.io");

const { pool } = require("./src/config/database");

const authRoutes = require("./src/routes/auth");
const roomRoutes = require("./src/routes/rooms");
const userRoutes = require("./src/routes/users");
const aiRoutes = require("./src/routes/ai");

const { registerGameSocket } = require("./src/sockets/game");
const { registerChatSocket } = require("./src/sockets/chat");
const { registerVoiceSocket } = require("./src/sockets/voice");
const { requireSameOrigin } = require("./src/middleware/requestOrigin");
const {
  verifySocketHandshake,
  installSocketPacketGuard
} = require("./src/middleware/socketAuth");

const app = express();
const server = http.createServer(app);

const PORT = Number(process.env.PORT) || 3000;
const NODE_ENV = process.env.NODE_ENV || "development";
const APP_URL = process.env.APP_URL || `http://localhost:${PORT}`;
const SESSION_SECRET = process.env.SESSION_SECRET;

if (NODE_ENV === "production") {
  if (
    !SESSION_SECRET ||
    SESSION_SECRET === "replace_this_with_a_long_random_secret" ||
    SESSION_SECRET.length < 32
  ) {
    throw new Error(
      "SESSION_SECRET must be a unique secret of at least 32 characters in production."
    );
  }

  let configuredOrigin;

  try {
    configuredOrigin = new URL(APP_URL);
  } catch {
    throw new Error("APP_URL must be a valid absolute URL in production.");
  }

  if (
    configuredOrigin.protocol !== "https:" ||
    configuredOrigin.hostname === "localhost"
  ) {
    throw new Error("APP_URL must be the public HTTPS origin in production.");
  }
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
const sessionStore = new PgSession({
    pool,
    tableName: "user_sessions",
    createTableIfMissing: true
  });

const sessionMiddleware = session({
  store: sessionStore,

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

app.use("/api", apiLimiter, requireSameOrigin);

// Separate rate limit for AI endpoints
const aiLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 20,
  standardHeaders: "draft-8",
  legacyHeaders: false,

  message: {
    success: false,
    message:
      "درخواست‌های هوش مصنوعی زیاد شده‌اند. کمی بعد دوباره تلاش کنید."
  }
});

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

// API routes
app.use("/api/auth", authRoutes);
app.use("/api/rooms", roomRoutes);
app.use("/api/users", userRoutes);
app.use("/api/ai", aiLimiter, aiRoutes);

// Static frontend files
app.use(express.static(path.join(__dirname, "public")));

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
  cors: {
    origin: APP_URL,
    methods: ["GET", "POST"],
    credentials: true
  },

  transports: ["websocket", "polling"],
  pingInterval: 25000,
  pingTimeout: 20000,
  maxHttpBufferSize: 1e6
});

// Share sessions with Socket.IO
io.engine.use(sessionMiddleware);

// Validate socket sessions and active account status before accepting connections.
io.use(verifySocketHandshake);
io.on("connection", (socket) =>
  installSocketPacketGuard(socket, sessionStore)
);

// Register socket features
registerGameSocket(io);
registerChatSocket(io);
registerVoiceSocket(io);

// Start server
async function startServer() {
  try {
    await pool.query("SELECT 1");

    server.listen(PORT, "0.0.0.0", () => {
      console.log(
        `Atomic Chess server is running on port ${PORT}`
      );

      console.log(`Environment: ${NODE_ENV}`);
    });
  } catch (error) {
    console.error("Could not start Atomic Chess:", error);
    process.exit(1);
  }
}

// Graceful shutdown
let isShuttingDown = false;

async function shutdown(signal) {
  if (isShuttingDown) {
    return;
  }

  isShuttingDown = true;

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
