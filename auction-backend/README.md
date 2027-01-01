# Auction backend

Node.js API for the Mario Superstar Baseball auction site. Express serves REST endpoints, Socket.IO broadcasts draft and league updates, and SQLite stores users, bids, rosters, schedules, stats, and season archives.

## Run

```bash
npm install
npm start
```

`npm start` runs `node server.js`. The server listens on port **3000**. Start it from `auction-backend/`: SQLite opens `sqlite.db` relative to the process working directory.

On startup, `initDB()` creates tables if needed and seeds catalog data from `data.js`. If users exist but none is admin, the oldest user is promoted.

Optional environment variable:

| Variable | Default | Purpose |
|----------|---------|---------|
| `JWT_SECRET` | fallback value in `server.js` | Signs JWTs and the Express session cookie |

Set `JWT_SECRET` before any shared or production run.

## Layout

| File | Role |
|------|------|
| `server.js` | HTTP routes, JWT auth, CORS, Socket.IO, nomination timer |
| `database.js` | SQLite schema, seed data, bid/roster/schedule/stats logic |
| `data.js` | Character, stadium, patch, league, and budget seed data |
| `auction-timer.js` | Nomination clock, bid cooldown, clock reset after a late bid |
| `auction-roster.js` | Roster cap and nomination-turn order |
| `schedule.js` | Regular-season generation and standings |
| `playoffs.js` | Five-team bracket |
| `box-score.js` | Project Rio decoded game JSON → box score and season totals |
| `xlsx-reader.js` | Minimal `.xlsx` reader for season workbooks |
| `season-archive.js` | Past-season stats workbook import |
| `standings-archive.js` | Past-season standings/schedule workbook import |
| `import-season-archive.js` | CLI importer |
| `fixtures/decoded-sample-game.json` | Sample box-score payload used by tests |
| `*.test.js` | Node `assert` tests |

## Realtime

Clients connect with Socket.IO. After a bid, nomination, roster change, trade, score, playoff update, archive import, or draft reset, the server emits:

```text
state:sync  { reason, leagueId, seasonId, playerId? }
```

A nomination ticker runs every 500 ms. When the clock expires, the high bidder wins and the player is locked; if nobody bid, the nomination is cleared.

## Query scope

Most league data is scoped with query parameters:

```text
?league=Main&season=2027
```

If omitted, the API uses `Main` and `2027`. Body fields `league_id` / `season_id` are also accepted on writes.

Send `Authorization: Bearer <token>` on authenticated routes. Admin routes also require `users.is_admin`.

## Tests

There is no `npm test` script. Run each file with Node:

```bash
node auction-timer.test.js
node auction-roster.test.js
node schedule.test.js
node playoffs.test.js
node box-score.test.js
node season-archive.test.js
node standings-archive.test.js
```

## Import a past season

From this directory:

```bash
node import-season-archive.js --file "Fantasy MSB Season 4.xlsx" --league Fantasy --season 2026
node import-season-archive.js --file "Standings Season 4.xlsx" --season 2026
```

Admins can also upload those workbooks from the Stats, Home, and Schedule pages when a past season is selected. Import is rejected for the current season.

Decoded Rio game JSON can be posted by an admin to `/api/schedule/games/:id/box-score`. That upload also records the game score.

## Seed catalog

`data.js` defines:

- Starting budget `$200`
- 54 Mario Superstar Baseball characters
- Six stadiums (auctioned only in Main)
- Patch notes shown on auction cards
- Leagues `Main`, `Fantasy`, and `Noob`

Managers are created when users register. Registration also creates a budget row for the current season.

Full route list and schema: [../ARCHITECTURE.md](../ARCHITECTURE.md).
