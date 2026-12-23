"use strict";

const BOT_GAME_HISTORY_RETENTION_SQL = `
  DELETE FROM bot_game_history
  WHERE created_at < NOW() - INTERVAL '30 days'
`;

async function purgeExpiredBotGameHistory(database) {
  if (!database || typeof database.query !== "function") {
    throw new TypeError("A PostgreSQL-compatible query client is required.");
  }

  const result = await database.query(BOT_GAME_HISTORY_RETENTION_SQL);
  return Number(result?.rowCount || 0);
}

module.exports = {
  purgeExpiredBotGameHistory
};
