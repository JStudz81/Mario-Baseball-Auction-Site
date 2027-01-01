# Security

This document describes the controls that exist in the current code, and the gaps that remain. It is not a claim that the production host is fully hardened.

## Authentication

- Passwords are hashed with **bcrypt** (cost factor 10) before they are stored in `users.password`.
- Login compares the submitted password with `bcrypt.compare`. Failed logins return `Invalid credentials`.
- Successful login or registration returns a **JWT** signed with `JWT_SECRET`, expiring in **24 hours**.
- The Angular app stores the token in **`sessionStorage`** (`auction_user_token`) and sends it as `Authorization: Bearer <token>`. Login and register use `fetch`, so those two calls skip the interceptor.
- `authenticate` in `server.js` verifies the JWT and loads the user from SQLite. Missing, invalid, or unknown-user tokens return 401. The token can also be read from `req.body.token`.
- Admin routes call `requireAdmin` and return 403 unless `users.is_admin` is set.
- The first account registered when no admin exists is created as admin. On startup, if still no admin exists, the oldest user is promoted.
- `GET /auth/me` requires a valid token. The interceptor would log the user out on a 401 from that URL, but the current UI never calls `/auth/me`.
- Header logout clears `sessionStorage` only. It does not call `POST /auth/logout`. The API logout route only destroys the Express session and does not revoke the JWT.
- The register form asks for at least 6 characters. The server does not enforce password length or complexity.

`express-session` is enabled (`cookie.secure: false`). Login writes session fields, but protected routes authorize with the Bearer token, not the session cookie.

## Authorization

- Bid and nominate requests require a manager linked to the signed-in user.
- Managers can bid or nominate only in their own league.
- In nomination mode, a non-admin manager can nominate only on their turn.
- Roster lineup and role edits require a signed-in user; the server checks that the actor owns the roster unless the user is admin.
- Score entry, schedule generation, playoff start, trades, draft lock/reset, box-score upload, and season-archive import are admin-only.

Many **read** endpoints are public, including players, budgets, rosters, schedules, stats, playoffs, and `GET /managers` (which returns manager rows including `user_id`). Treat league data as visible to anyone who can reach the API.

Socket.IO connections are also unauthenticated. The socket only signals that clients should refetch.

## CORS and network

`server.js` allows browser origins that match:

- `http://localhost:4200`
- `http://127.0.0.1:4200`
- `http://68.40.73.29:4200`
- Private LAN IPv4 addresses on port `4200` (`10/8`, `192.168/16`, `172.16/12`)

Requests with no `Origin` header are allowed. Socket.IO uses the same origin check. CORS does not enable `credentials`. HTTPS browser origins are rejected by the current allowlist.

The API and the current production UI are served over **HTTP**.

## Input handling

- Register requires username, password, team, and a known league.
- Bids must be whole-dollar amounts above the current high bid, within remaining budget, and within the character roster cap.
- Scores must be non-negative integers.
- Box-score upload validates decoded Project Rio JSON in `box-score.js`.
- Workbook import validates `.xlsx` structure in `xlsx-reader.js`.
- SQL uses parameterized `sqlite3` queries.
- Angular templates escape bound values by default.

There is no Joi / express-validator layer. Validation lives in route handlers and domain modules.

## XSS and browser storage

- Prefer Angular’s default template binding.
- JWTs in `sessionStorage` are readable by any script on the origin. That is weaker than an HttpOnly cookie if XSS ever lands.

## Secrets

| Variable | Used for |
|----------|----------|
| `JWT_SECRET` | JWT signatures and the Express session secret |

If `JWT_SECRET` is unset, `server.js` falls back to a hardcoded default. Set a unique secret on any shared host. Do not commit real secrets.

## What is not implemented

- HTTPS / TLS on the current production ports
- Rate limiting on login or bid endpoints
- Password reset or account recovery
- Refresh tokens or server-side JWT revocation (logout does not invalidate an already issued JWT)
- Helmet or other security-header middleware
- CSRF protection for cookie sessions (API writes currently rely on the Bearer header)

## Production recommendations

1. Serve the UI and API over HTTPS.
2. Set a strong `JWT_SECRET` from the environment.
3. Restrict CORS to the real UI origins.
4. Add login rate limiting.
5. Keep SQLite file permissions limited to the service account.
6. Treat the first-user-is-admin bootstrap as a one-time setup step on a fresh database.

See [ARCHITECTURE.md](ARCHITECTURE.md) for the route list and [DEPLOYMENT.md](DEPLOYMENT.md) for host layout.
