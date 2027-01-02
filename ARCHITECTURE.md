# MSB Auction — Architecture

## Overview

MSB Auction is a client-server app for a Mario Superstar Baseball auction draft and season. Managers register, bid on characters (and Main-league stadiums), then use the same site for rosters, trades, schedules, box scores, stats, and playoffs.

Three leagues (`Main`, `Fantasy`, `Noob`) share one character catalog. Each league/season pair has its own draft, rosters, schedule, and playoffs.

## Technology stack

### Frontend

- Angular 22 standalone SPA
- TypeScript ~6.0
- Angular Router with lazy-loaded standalone components
- Angular signals for page state
- Socket.IO client for live updates
- Custom CSS (no UI framework)
- Vitest via `ng test`

### Backend

- Node.js + Express 4
- SQLite3 file database (`auction-backend/sqlite.db`)
- JWT authentication with bcrypt password hashes
- Socket.IO for `state:sync` broadcasts
- Custom `.xlsx` reader for season workbook imports

See [TECHSTACK.md](TECHSTACK.md) for package versions.

## Project structure

```
msb-auction/
├── auction-frontend/
│   ├── src/app/
│   │   ├── auction/              Draft board
│   │   ├── tv/                   Big-screen draft view
│   │   ├── watch/                Live Twitch broadcast for league games
│   │   ├── twitch-player/        Shared Twitch player and chat embed
│   │   ├── home/                 League home, standings, trades
│   │   ├── teams/                Team cards
│   │   ├── roster/               Lineup and field positions
│   │   ├── schedule/             Regular-season games
│   │   ├── box-score/            Game box score
│   │   ├── stats/                Season stats and player logs
│   │   ├── playoffs/             Bracket
│   │   ├── results/              Draft results
│   │   ├── login/                Sign in / register
│   │   ├── services/             Auth, realtime, league/season, outbid alerts
│   │   ├── interceptors/         JWT Authorization header
│   │   ├── models/               Unused leftover interfaces
│   │   └── data-manager.service.ts  Main API client and live TypeScript shapes
│   ├── src/environments/         local vs prod API hosts
│   └── angular.json
│
├── auction-backend/
│   ├── server.js                 Routes, auth, CORS, Socket.IO
│   ├── database.js               Schema and domain logic
│   ├── data.js                   Seed catalog
│   ├── auction-timer.js
│   ├── auction-roster.js
│   ├── schedule.js
│   ├── playoffs.js
│   ├── box-score.js
│   ├── xlsx-reader.js
│   ├── season-archive.js
│   ├── standings-archive.js
│   ├── import-season-archive.js
│   └── *.test.js
│
└── README.md plus the other root docs
```

## System architecture

```
Browser (Angular, :4200)
    │  HTTP REST + JWT
    │  Socket.IO
    ▼
Express + Socket.IO (:3000)
    │
    ▼
SQLite  auction-backend/sqlite.db
```

The frontend talks to the API host in `src/environments/`:

- Local: `http://localhost:3000`
- Prod profile: `http://68.40.73.29:3000`

League and season selection live in the header. The frontend stores them in `sessionStorage` and sends `?league=&season=` on API calls.

After mutating requests, the server emits Socket.IO `state:sync`. Pages reload their data when `RealtimeService.revision` changes.

## Domain rules

### Leagues

| League | Managers | Regular-season games | Stadiums |
|--------|----------|----------------------|----------|
| Main | 6 | 13 | Yes |
| Fantasy | 6 | 10 | No |
| Noob | 6 | 10 | No |

The catalog is 54 characters plus 6 stadiums. Top 5 teams make the playoffs: #4 vs #5 play-in, #2 vs #3, #1 waits for the play-in winner, then the championship. The 6th-place team misses the bracket. Standings sort by win %, then run differential, then runs scored.

### Draft

- Starting budget: `$200` per manager per season
- Spent budget is locked winning amounts charged to `draft_manager_id`, plus current high bids on unsold players
- Opening bid: at least `$1`, then whole-dollar raises. A manager cannot raise their own high bid
- Character roster cap: 12 (9 lineup + 3 bench). Stadiums do not count and have no separate cap
- After a bid, the league cannot accept another bid for 1 second
- Nomination clock: 120 seconds by default
- If a bid lands with fewer than 10 seconds left, the clock resets to 10 seconds
- When nomination mode is on, only the nominated player can be bid on
- Managers nominate in name order; a manager with a full character roster is skipped
- When the clock expires, the high bidder wins and the player is locked; no bids clears the nomination
- Winning a lock adds the player to the manager’s roster
- Admin lock-draft awards every player that currently has a bid
- Admin unlock-draft sets the session back to `open`; already sold players stay locked
- Admin **Reset league** clears that league/season’s bids, roster slots, and trades and reopens the draft
- First registered user on an empty `users` table becomes admin. On startup, if no admin exists, the oldest user is promoted

### Season play

- Admin generates a round-robin schedule once a league has 6 managers. A 10-game season is a double round-robin; a 13-game Main season has some pairs play three times
- The schedule cannot be regenerated after scores exist or playoffs start
- Admin records scores or uploads a decoded Project Rio game JSON as a box score
- Regular-season scores may tie. Playoff scores may not. Regular-season scores lock once playoffs start
- Season stats come from uploaded box scores, or from an imported past-season workbook
- Past seasons can also import a standings workbook (records, weekly scores, playoff results)
- A stats workbook with 12 fantasy teams is split: Star names go to Fantasy, Lightning names go to Noob
- Archive import is rejected for the current season
- Admin records one-player trades. Trades move the player; the original drafting manager still pays the winning bid
- Managers (or an admin) set batting order and field positions `P, C, 1B, 2B, 3B, SS, LF, CF, RF` on the current season

## Frontend routes

| Path | Component | Notes |
|------|-----------|-------|
| `/` | redirect | `/home` |
| `/login` | Login | Register and sign in |
| `/home` | Home | Summary, standings, trades, past-season standings import |
| `/auction` | Auction | Board, bidding, nomination, admin lock |
| `/tv` | TV | Draft display |
| `/watch` | Watch | Live Twitch broadcast and chat |
| `/roster` | Roster | Signed-in manager’s team by default |
| `/teams` | Teams | All teams in the selected league |
| `/teams/:managerId` | Roster | Another team’s roster |
| `/schedule` | Schedule | Week filter, scores, box-score upload |
| `/schedule/:gameId` | Box score | Character batting and pitching |
| `/stats` | Stats | Sortable batting/pitching table |
| `/stats/:playerId` | Player stats | Season totals and game log |
| `/playoffs` | Playoffs | Bracket and scores |
| `/results` | Results | Winning bids |

There are no route guards. Pages load for guests; write actions check the signed-in user in the component and again on the server.

## API endpoints

Query defaults: `league=Main`, `season=2027`.

Auth column: **Public** means no JWT. **User** means a valid JWT. **Admin** means JWT plus `is_admin`.

### Authentication

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| POST | `/auth/register` | Public | Create user and manager; first user is admin |
| POST | `/auth/login` | Public | Return user and JWT |
| GET | `/auth/me` | User | Current user |
| POST | `/auth/logout` | Public | Destroy Express session |

### Catalog and draft reads

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/players` | Public | Characters (and Main stadiums) with bid/lock state |
| GET | `/budget` | Public | Season budget caps for managers in the league |
| GET | `/leagues` | Public | League list |
| GET | `/seasons` | Public | Season list |
| GET | `/leagues/:leagueId/managers` | Public | Managers in a league |
| GET | `/managers` | Public | All managers |
| GET | `/patches` | Public | Patch notes |
| GET | `/api/auction-state` | Public | Draft status, nomination, clock, counts |
| GET | `/api/home` | Public | Home summary; optional `manager` query |
| GET | `/api/roster` | Public | Roster; optional `manager` or `manager_id` |
| GET | `/api/draft-results` | Public | Locked players |
| GET | `/api/bids/history` | Public | Bid history; optional `player_id` |
| GET | `/api/trades` | Public | Trades |
| GET | `/api/auction-items` | Public | Paginated `auction_items` rows |

### Roster writes

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| PUT | `/api/roster/lineup` | User | Batting order and positions |
| PATCH | `/api/roster/:playerId` | User | Position and captain flag |

### Draft writes

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| POST | `/api/bids/place` | User | Place a bid as the linked manager |
| POST | `/api/auction/nominate` | User | Nominate; managers must be on turn unless admin |
| POST | `/api/auction/lock-player` | Admin | Lock current high bid onto a roster |
| POST | `/api/auction/lock-draft` | Admin | Lock the league draft |
| POST | `/api/auction/unlock-draft` | Admin | Reopen a locked draft |
| POST | `/api/auction/nomination-mode` | Admin | Enable or disable nomination mode |
| POST | `/api/auction/clear-nomination` | Admin | Clear the player on the block |
| POST | `/api/reset-bids` | Admin | Reset that league/season draft |
| POST | `/api/auction-items` | Admin | Create catalog auction item |
| PUT | `/api/auction-items/:id` | Admin | Update auction item |
| DELETE | `/api/auction-items/:id` | Admin | Delete auction item |

### Season operations

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/api/schedule` | Public | Regular-season schedule and scores |
| POST | `/api/schedule/generate` | Admin | Generate schedule for 6 managers |
| PUT | `/api/schedule/games/:id/score` | Admin | Record a regular-season score |
| GET | `/api/schedule/games/:id/box-score` | Public | Character box score |
| POST | `/api/schedule/games/:id/box-score` | Admin | Upload decoded game JSON and post the score |
| GET | `/api/stats` | Public | Season batting and pitching totals |
| GET | `/api/stats/:playerId` | Public | One player’s totals and game log |
| GET | `/api/season-archive` | Public | Whether a past-season archive exists |
| POST | `/api/season-archive` | Admin | Upload stats or standings workbook |
| GET | `/api/playoffs` | Public | Bracket, seeds, champion |
| POST | `/api/playoffs/start` | Admin | Seed top 5 from standings |
| PUT | `/api/playoffs/games/:id/score` | Admin | Record a playoff score |
| POST | `/api/trades` | Admin | Move one player between managers |

Archived seasons reject live schedule regeneration and playoff score edits; imported results stay frozen.

## Database

SQLite file: `auction-backend/sqlite.db`. Schema is created in `initDB()` with `CREATE TABLE IF NOT EXISTS` plus `ensureColumn` migrations.

| Table | Purpose |
|-------|---------|
| `users` | Accounts, bcrypt hashes, `is_admin` |
| `managers` | League managers; `user_id` links to accounts |
| `budget` | Per-manager, per-season budget cap |
| `leagues` | Main, Fantasy, Noob |
| `seasons` | Season ids such as `2026` and `2027` |
| `players` | Characters and stadiums (`kind`) |
| `patches` | Patch text per player |
| `bids` | Bid history scoped by league and season |
| `auction_sessions` | Draft status, nomination clock, last bid time |
| `roster_slots` | Owned players, winning amount, lineup fields |
| `trades` | One-player trades |
| `schedule_games` | Regular-season games and scores |
| `game_box_scores` / `game_box_score_lines` | Uploaded Rio box scores |
| `playoff_brackets` / `playoff_seeds` / `playoff_games` | Playoff state |
| `auction_items` | Legacy/admin catalog rows |
| `season_archives` and `season_archive_*` | Imported past-season stats, teams, rosters, standings, games |

Default seasons inserted on startup: `2027` (current) and `2026`.

## Authentication flow

1. Register or login returns a JWT (`expiresIn: 24h`) and a public user object. The login page calls these with `fetch`, so they do not go through the Angular interceptor.
2. The Angular `AuthService` stores the user and token in `sessionStorage`, with a client-side 24 hour expiry.
3. `AuthInterceptor` adds `Authorization: Bearer <token>` to HttpClient requests.
4. `authenticate` verifies the JWT and loads the user and linked manager. A token may also be read from `req.body.token`.
5. Bid and nominate handlers also require the manager’s league to match the request league.
6. Header logout clears `sessionStorage` and does not call `POST /auth/logout`.

`express-session` is still configured and login writes session fields, but API authorization uses the Bearer token. Socket.IO connections are not authenticated; clients refetch REST data after `state:sync`.

## Configuration

| Setting | Where | Value |
|---------|-------|-------|
| API port | `server.js` | `3000` |
| Frontend port | Angular dev server | `4200` |
| Local API | `environment.local.ts` | `http://localhost:3000` |
| Prod API | `environment.ts` | `http://68.40.73.29:3000` |
| JWT secret | `process.env.JWT_SECRET` | required for shared environments |
| JSON body limit | `server.js` | `2mb` (workbook upload uses a raw `150mb` parser) |

## Known limitations

- SQLite is the only database
- Production currently uses HTTP, not HTTPS
- JWT is stored in `sessionStorage`, not an HttpOnly cookie
- No rate limiting, password reset, or refresh tokens
- Frontend unit specs are leftover scaffolds and do not match current source files
- `AuctionItemsService`, `HttpService`, `src/app/models/`, and `app.module.ts` are unused leftovers; the live UI uses `DataService`
- There is no `GET /api/auction-items/:id`
- `GET /patches` exists; auction cards read `patch_description` from `GET /players`
- `POST /api/auction/unlock-draft` and `POST /api/auction/clear-nomination` exist on the server; the auction page does not call them
- Socket.IO is unauthenticated
- Frontend logout does not call the logout API or revoke the JWT
- Planning.md lists remaining product work such as free agency, multi-player trades, and account recovery

## Related docs

- [README.md](README.md)
- [TECHSTACK.md](TECHSTACK.md)
- [SECURITY.md](SECURITY.md)
- [DEPLOYMENT.md](DEPLOYMENT.md)
- [Planning.md](Planning.md)
