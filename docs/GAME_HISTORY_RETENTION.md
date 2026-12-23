# Game history retention

The profile game-history API shows finished online games and saved bot games from the most recent 30 days.

A server-side cleanup task runs once at startup and then every 24 hours. It deletes only rows from `bot_game_history` whose `created_at` is older than 30 days. If the database is temporarily unavailable, the cleanup failure is logged and retried at the next scheduled run; it does not prevent the chess server from starting.

Rows in the core `games` table are not deleted by this policy. They remain the authoritative source for completed human matches, tournament results, ratings, standings, and related records. They are simply excluded from a user's profile history after 30 days.

No database reset or migration is required.
