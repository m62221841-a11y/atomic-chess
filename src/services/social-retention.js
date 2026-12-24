"use strict";

async function purgeExpiredSocialContent(database) {
  if (!database || typeof database.connect !== "function") {
    throw new TypeError("A PostgreSQL pool with connect() is required.");
  }

  const client = await database.connect();
  let transactionStarted = false;
  try {
    await client.query("BEGIN");
    transactionStarted = true;

    const directMessages = await client.query(
      `DELETE FROM direct_messages
       WHERE created_at < NOW() - INTERVAL '30 days'`
    );
    const clubMessages = await client.query(
      `DELETE FROM club_messages
       WHERE created_at < NOW() - INTERVAL '30 days'`
    );
    const chatImages = await client.query(
      `DELETE FROM chat_images AS image
       WHERE image.created_at < NOW() - INTERVAL '30 days'
          OR (
            NOT EXISTS (
              SELECT 1 FROM direct_messages
              WHERE attachment_id = image.id
            )
            AND NOT EXISTS (
              SELECT 1 FROM club_messages
              WHERE attachment_id = image.id
            )
          )`
    );
    const newsPosts = await client.query(
      `DELETE FROM news_posts
       WHERE created_at < NOW() - INTERVAL '30 days'`
    );

    await client.query("COMMIT");
    transactionStarted = false;
    return {
      directMessages: Number(directMessages.rowCount || 0),
      clubMessages: Number(clubMessages.rowCount || 0),
      chatImages: Number(chatImages.rowCount || 0),
      newsPosts: Number(newsPosts.rowCount || 0)
    };
  } catch (error) {
    if (transactionStarted) {
      await client.query("ROLLBACK").catch(() => {});
    }
    throw error;
  } finally {
    client.release();
  }
}

module.exports = { purgeExpiredSocialContent };
