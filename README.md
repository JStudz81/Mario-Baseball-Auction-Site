# MSB Auction

Web app for a Mario Superstar Baseball auction draft and season. Managers bid on characters (and Main-league stadiums), then the site tracks rosters, trades, schedules, box scores, stats, and playoffs across three leagues and multiple seasons.

## Leagues and seasons

| League | Regular season | Stadiums on the board |
|--------|----------------|------------------------|
| Main | 13 games | Yes |
| Fantasy | 10 games | No |
| Noob | 10 games | No |

Each league has 6 managers. The top 5 make the playoffs. Default current season is `2027`. Season `2026` is kept for archived workbooks.

The draft pool is 54 characters. Main also auctions 6 stadiums. Starting budget is **$200**. A character roster is 9 lineup spots plus 3 bench spots (12). Stadiums do not count toward that cap.

## Repository layout

```
msb-auction/
├── auction-frontend/     Angular SPA (port 4200)
├── auction-backend/      Express + SQLite + Socket.IO (port 3000)
├── README.md             This file
├── ARCHITECTURE.md       System design, API, data model
├── TECHSTACK.md          Versions and dependencies
├── SECURITY.md           Auth and security notes
├── DEPLOYMENT.md         How the app is run today
├── CONTRIBUTING.md       Code style, tests, PR checklist
├── Planning.md           Product backlog
└── AGENTS.md             Index of these docs for coding agents
```

## Quick start

You need Node.js and npm. Open two terminals from the repo root.

**Backend**

```bash
cd auction-backend
npm install
npm start
```

The API listens on `http://localhost:3000`. On first start it creates `auction-backend/sqlite.db` and seeds characters, stadiums, leagues, patches, and seasons.

**Frontend**

```bash
cd auction-frontend
npm install
npm start
```

Open `http://localhost:4200/`. The default `npm start` script uses the local API at `http://localhost:3000`.

### Other frontend commands

| Command | What it does |
|---------|----------------|
| `npm start` / `npm run start:local` | Dev server against the local API |
| `npm run start:prod` | Dev server against the production API, bound to `0.0.0.0` |
| `npm run build:prod` | Production build using the prod API host |
| `npm run build:local` | Production-style build using the local API host |
| `npm test` | Angular unit tests (Vitest) |

LAN machines can open `http://<this-pc-ip>:4200/` when the frontend is served with `--host 0.0.0.0`. The backend CORS allowlist includes localhost, the current production UI host, and private LAN addresses on port 4200.

## Sign-in

Register or sign in at `/login`. The first account created when no admin exists becomes admin. Later accounts are managers in the league they pick at registration. Start the backend from `auction-backend/` so SQLite opens the database file in that folder.

Most pages are readable without signing in. Bidding, nominating, and lineup edits require a signed-in manager. Admin tools include draft lock/reset, nomination mode, score entry, box-score upload, trades, schedule generation, playoff start, and past-season workbook import.

## Main screens

| Route | Purpose |
|-------|---------|
| `/home` | Draft status, budget, current week, standings, trades |
| `/auction` | Live draft board |
| `/tv` | Big-screen draft view |
| `/watch` | Live Twitch broadcast and chat for league games |
| `/teams` | League team cards |
| `/roster` and `/teams/:managerId` | Roster, batting order, field positions |
| `/schedule` and `/schedule/:gameId` | Regular-season games and box scores |
| `/stats` and `/stats/:playerId` | Season batting/pitching totals and game logs |
| `/playoffs` | Top-5 bracket |
| `/results` | Winning bids and bid history |

League and season dropdowns in the header apply to every page.

## Tests

Backend tests are plain Node scripts that use `assert`. Run them from `auction-backend`:

```bash
node auction-timer.test.js
node auction-roster.test.js
node schedule.test.js
node playoffs.test.js
node box-score.test.js
node season-archive.test.js
node standings-archive.test.js
```

Frontend tests:

```bash
cd auction-frontend
npm test
```

## Documentation

- [ARCHITECTURE.md](ARCHITECTURE.md) — components, data flow, API, database
- [TECHSTACK.md](TECHSTACK.md) — dependency versions
- [SECURITY.md](SECURITY.md) — authentication and current security posture
- [DEPLOYMENT.md](DEPLOYMENT.md) — local, LAN, and production hosting
- [CONTRIBUTING.md](CONTRIBUTING.md) — structure, style, tests
- [Planning.md](Planning.md) — remaining product work
- [auction-frontend/README.md](auction-frontend/README.md) — Angular CLI notes
- [auction-backend/README.md](auction-backend/README.md) — API server, tests, archive import

## Current hosting

The production API URL baked into the frontend is `http://68.40.73.29:3000`. The matching UI origin is `http://68.40.73.29:4200`. See [DEPLOYMENT.md](DEPLOYMENT.md).
