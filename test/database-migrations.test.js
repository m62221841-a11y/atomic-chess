"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { Pool } = require("pg");

const databaseUrl = process.env.MIGRATION_TEST_DATABASE_URL;

test(
  "database schema and migrations are repeatable without deleting existing rows",
  { skip: !databaseUrl && "Set MIGRATION_TEST_DATABASE_URL to run PostgreSQL migration integration tests." },
  async () => {
    const parsedUrl = new URL(databaseUrl);
    const databaseName = parsedUrl.pathname.replace(/^\//, "");

    // Refuse to run destructive baseline DDL against anything except a
    // clearly named local test database.
    assert.ok(
      ["localhost", "127.0.0.1", "::1"].includes(parsedUrl.hostname),
      "Migration integration tests may only connect to a local PostgreSQL instance."
    );
    assert.match(
      databaseName,
      /(^|_)test($|_)/i,
      "The database name must clearly identify a test database."
    );

    const pool = new Pool({ connectionString: databaseUrl, max: 2 });
    const readSql = (relativePath) =>
      fs.readFileSync(path.join(__dirname, "..", relativePath), "utf8");

    try {
      await pool.query(readSql("database/schema.sql"));

      const insertedUser = await pool.query(
        `INSERT INTO users (username, display_name, password_hash)
         VALUES ($1, 'Migration Test User', 'not-a-real-password')
         RETURNING id`,
        [`migration_test_${Date.now()}`]
      );
      const userId = insertedUser.rows[0].id;

      const migrationFiles = [
        "database/migrations/20261215_tournaments_and_auth.sql",
        "database/migrations/20261220_social_admin_formats.sql"
      ];

      for (const migrationFile of migrationFiles) {
        await pool.query(readSql(migrationFile));
      }

      await pool.query(
        `INSERT INTO notifications (user_id, type, title, body, link)
         VALUES ($1, 'migration_test', 'Migration test notification', '', '#notifications')`,
        [userId]
      );

      // Re-running migrations must not fail, reset defaults, or remove data.
      for (const migrationFile of migrationFiles) {
        await pool.query(readSql(migrationFile));
      }

      const userResult = await pool.query(
        "SELECT id, is_admin FROM users WHERE id = $1",
        [userId]
      );
      assert.equal(userResult.rowCount, 1);
      assert.equal(userResult.rows[0].is_admin, false);

      const notificationResult = await pool.query(
        "SELECT COUNT(*)::INTEGER AS count FROM notifications WHERE user_id = $1",
        [userId]
      );
      assert.equal(notificationResult.rows[0].count, 1);

      const tournamentResult = await pool.query(
        `INSERT INTO tournaments (name, owner_id)
         VALUES ('Migration Test Tournament', $1)
         RETURNING format`,
        [userId]
      );
      assert.equal(tournamentResult.rows[0].format, "round_robin");

      await assert.rejects(
        pool.query(
          `INSERT INTO tournaments (name, owner_id, format)
           VALUES ('Invalid Format', $1, 'unsupported')`,
          [userId]
        ),
        (error) => error.code === "23514"
      );
    } finally {
      await pool.end();
    }
  }
);
