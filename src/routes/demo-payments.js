"use strict";

const express = require("express");
const crypto = require("crypto");
const { pool } = require("../config/database");
const { requireAuth } = require("../middleware/auth");

const router = express.Router();

// This endpoint only records a simulated outcome. It never contacts a bank,
// payment provider, wallet, or payout service.
router.post("/:tournamentId", requireAuth, async (req, res, next) => {
  const tournamentId = String(req.params.tournamentId || "");
  const outcome = req.body?.outcome;

  if (!/^\\d{1,18}$/.test(tournamentId)) {
    return res.status(400).json({ error: "شناسه تورنمنت معتبر نیست." });
  }
  if (!["success", "failed"].includes(outcome)) {
    return res.status(400).json({ error: "نتیجه آزمایشی معتبر نیست." });
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const found = await client.query(
      `SELECT id, owner_id, category, status, max_players, is_private,
              entry_amount
       FROM tournaments
       WHERE id = $1
       FOR UPDATE`,
      [tournamentId]
    );
    const tournament = found.rows[0];

    if (!tournament || tournament.category !== "competition") {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "تورنمنت پیدا نشد." });
    }
    if (tournament.status !== "registration") {
      await client.query("ROLLBACK");
      return res.status(409).json({ error: "ثبت‌نام این تورنمنت بسته شده است." });
    }
    if (tournament.is_private) {
      const member = await client.query(
        "SELECT 1 FROM tournament_players WHERE tournament_id = $1 AND user_id = $2",
        [tournamentId, req.user.id]
      );
      if (String(tournament.owner_id) !== String(req.user.id) && !member.rowCount) {
        await client.query("ROLLBACK");
        return res.status(403).json({ error: "برای این تورنمنت خصوصی دسترسی نداری." });
      }
    }

    const alreadyJoined = await client.query(
      "SELECT 1 FROM tournament_players WHERE tournament_id = $1 AND user_id = $2",
      [tournamentId, req.user.id]
    );
    if (alreadyJoined.rowCount) {
      await client.query("COMMIT");
      return res.json({ status: "already_registered", message: "حساب تو از قبل در این تورنمنت ثبت‌نام شده است." });
    }

    const transactionId = "DEMO-" + crypto.randomUUID();
    await client.query(
      `INSERT INTO demo_payment_transactions
         (transaction_id, tournament_id, user_id, amount, status)
       VALUES ($1, $2, $3, $4, $5)`,
      [transactionId, tournamentId, req.user.id, tournament.entry_amount, outcome]
    );

    if (outcome === "failed") {
      await client.query("COMMIT");
      return res.json({
        status: "failed",
        transactionId,
        message: "پرداخت آزمایشی ناموفق ثبت شد؛ هیچ پولی جابه‌جا نشد."
      });
    }

    const count = await client.query(
      "SELECT COUNT(*)::int AS total FROM tournament_players WHERE tournament_id = $1",
      [tournamentId]
    );
    if (count.rows[0].total >= tournament.max_players) {
      await client.query("ROLLBACK");
      return res.status(409).json({ error: "ظرفیت تورنمنت تکمیل شده است." });
    }

    await client.query(
      "INSERT INTO tournament_players (tournament_id, user_id) VALUES ($1, $2)",
      [tournamentId, req.user.id]
    );
    await client.query("COMMIT");

    return res.json({
      status: "success",
      transactionId,
      message: "پرداخت آزمایشی موفق ثبت شد و ثبت‌نام انجام شد؛ هیچ پولی جابه‌جا نشد."
    });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    return next(error);
  } finally {
    client.release();
  }
});

module.exports = router;
