# Atomic Chess

Atomic Chess - Online multiplayer chess, tournaments and live spectating.

## Authentication and session security

The application uses server-side Express sessions stored in PostgreSQL. The browser receives the `atomic.sid` cookie; it does not receive a JWT or password hash.

### Required environment configuration

Set these values in your deployment environment (do not commit production secrets):

- `APP_URL`: the exact public origin of the site, including scheme and port when non-standard (for example, `https://chess.example.com`). It is used for Socket.IO CORS and same-origin mutation checks.
- `SESSION_SECRET`: a long, unique, randomly generated secret. Production startup rejects the example placeholder.
- `DATABASE_URL`: PostgreSQL connection string.
- `DATABASE_SSL`: enable if required by your database provider.
- `NODE_ENV=production`: enables secure cookies and proxy handling.

### Request protections

- State-changing `/api` requests must include an `Origin` header matching `APP_URL`, or a same-origin `Referer` fallback. Browser `fetch` requests should continue using `credentials: "same-origin"`.
- Authentication endpoints are rate-limited (10 requests per 15 minutes per client IP); the general API is also rate-limited.
- Sessions are regenerated after successful login and registration, and destroyed on logout.
- Socket.IO connections require an authenticated, non-banned account. Before each incoming socket event, the server verifies that the PostgreSQL session still exists and that the account remains active. This invalidates an existing socket after logout, session regeneration, or a ban.

### Deployment/testing checklist

1. Set `APP_URL` to the exact deployed origin before deploying.
2. Confirm the production `SESSION_SECRET` is unique and not the example value.
3. Run `npm run check`.
4. Test register, login, `/api/auth/me`, and logout in a browser.
5. Test room/game events, chat, and voice; confirm a logged-out or banned account cannot continue sending socket events.
6. If external scripts or integrations call mutation endpoints, ensure they send a matching `Origin` header.

The socket event guard performs PostgreSQL session and user checks for each incoming event. Monitor database load under real traffic and consider a short-lived cache only if performance measurements justify it without weakening revocation behavior.
