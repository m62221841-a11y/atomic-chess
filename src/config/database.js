
const { Pool } = require("pg");

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error("DATABASE_URL is missing. Configure PostgreSQL connection in .env.");
}

const useSSL = process.env.DATABASE_SSL === "true";

const pool = new Pool({
  connectionString: databaseUrl,
  ssl: useSSL
    ? {
        rejectUnauthorized:
          process.env.DATABASE_SSL_REJECT_UNAUTHORIZED !== "false"
      }
    : false,
  max: 15,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000,
  allowExitOnIdle: false
});

pool.on("connect", () => {
  console.log("PostgreSQL connection established.");
});

pool.on("error", (error) => {
  console.error("Unexpected PostgreSQL pool error:", error);
});

async function testDatabaseConnection() {
  const client = await pool.connect();

  try {
    const result = await client.query("SELECT NOW() AS server_time");
    console.log("PostgreSQL is ready:", result.rows[0].server_time);
    return true;
  } finally {
    client.release();
  }
}

module.exports = {
  pool,
  testDatabaseConnection
};
