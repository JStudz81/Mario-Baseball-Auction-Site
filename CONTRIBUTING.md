# Contributing

## File structure

### Frontend (`auction-frontend/`)

Angular 22 standalone app.

- `src/app/*.component.*` pages: `home`, `auction`, `tv`, `watch`, `teams`, `roster`, `schedule`, `box-score`, `stats`, `playoffs`, `results`, `login`
- `src/app/data-manager.service.ts` — primary REST client and shared TypeScript shapes
- `src/app/services/` — `auth`, `bid`, `realtime`, `league-season`, `outbid-alert`; `http.service.ts` and `auction-items.service.ts` are unused by the current pages
- `src/app/interceptors/auth.interceptor.ts` — attaches the JWT
- `src/app/models/` — leftover interfaces; current pages import shapes from `data-manager.service.ts`
- `src/app/app.module.ts` — unused; bootstrap is `main.ts` + `app.config.ts`
- `src/app/app.routes.ts` — lazy routes
- `src/environments/` — `environment.local.ts` and `environment.ts`
- `src/styles.css` — global styles

### Backend (`auction-backend/`)

- `server.js` — Express routes, auth, CORS, Socket.IO
- `database.js` — SQLite access and domain rules
- `data.js` — seed catalog
- Domain modules: `auction-timer.js`, `auction-roster.js`, `schedule.js`, `playoffs.js`, `box-score.js`, `season-archive.js`, `standings-archive.js`, `xlsx-reader.js`
- `import-season-archive.js` — CLI import
- `*.test.js` — Node assert tests

### Root docs

| File | Purpose |
|------|---------|
| [README.md](README.md) | Setup and overview |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Design, API, schema |
| [TECHSTACK.md](TECHSTACK.md) | Versions |
| [SECURITY.md](SECURITY.md) | Auth and gaps |
| [DEPLOYMENT.md](DEPLOYMENT.md) | Hosting |
| [Planning.md](Planning.md) | Product backlog |

## How to run

```bash
cd auction-backend
npm install
npm start
```

```bash
cd auction-frontend
npm install
npm start
```

UI: `http://localhost:4200/`  
API: `http://localhost:3000/`

More commands are in [README.md](README.md) and [auction-frontend/README.md](auction-frontend/README.md).

## Code style

### Frontend

- Keep components standalone. Put templates in `.html` and styles in `.css`.
- Prefer signals for page state, matching the existing components.
- Call the API through `DataService` (or `AuthService` for login/register).
- Scope league data with `LeagueSeasonService`.
- Reload on `RealtimeService.revision` after Socket.IO `state:sync`.
- Prettier: 100-character width, single quotes.

### Backend

- Keep HTTP concerns in `server.js` and rules in `database.js` or a domain module.
- Throw errors with a `status` field so `sendError` can return 4xx messages.
- After a successful mutation that other clients should see, call `emitSync`.
- Use parameterized SQL.

### Naming

- Angular components: `feature.component.ts` / `.html` / `.css`
- Backend modules: kebab-case `.js` files
- Tests: `<module>.test.js` next to the backend module

## Testing

### Backend

From `auction-backend`:

```bash
node auction-timer.test.js
node auction-roster.test.js
node schedule.test.js
node playoffs.test.js
node box-score.test.js
node season-archive.test.js
node standings-archive.test.js
```

These scripts use Node’s `assert` module and exit non-zero on failure. Add or extend a `*.test.js` file when you change draft timers, roster caps, schedules, playoffs, box scores, or archive parsing.

### Frontend

```bash
cd auction-frontend
npm test
```

The checked-in specs (`app.spec.ts`, `login.spec.ts`, `data-manager.spec.ts`) are Angular CLI leftovers and do not match the current source files. Treat a green `ng test` run as something to restore when you touch frontend tests; do not assume those specs describe the live app.

There is no e2e framework configured, even though the Angular README mentions `ng e2e`.

## Pull request checklist

- [ ] Behavior matches the selected league and season
- [ ] Admin-only actions stay admin-only on the server
- [ ] Bids, nominations, and roster caps still follow [ARCHITECTURE.md](ARCHITECTURE.md)
- [ ] Mutating league actions emit `state:sync`
- [ ] Backend tests covering the change pass
- [ ] Docs updated if routes, setup, or rules changed
- [ ] No secrets committed
- [ ] UI checked on the pages that share the changed state

## Ignore patterns

Root `.gitignore` excludes `*.db`, `node_modules`, `.env`, editor folders, and logs. Frontend `.gitignore` also excludes `dist/` and `.angular/cache`.
