# Deployment

This project does not include Docker, GitHub Actions, or a PaaS manifest. The current setup is two Node processes: the Angular UI and the Express API.

## Current hosts

| Role | Local | Production profile |
|------|-------|--------------------|
| UI | `http://localhost:4200` | `http://68.40.73.29:4200` |
| API | `http://localhost:3000` | `http://68.40.73.29:3000` |
| Database | `auction-backend/sqlite.db` | same SQLite file on the API host |

The production API URL is compiled into the frontend via `auction-frontend/src/environments/environment.ts`. Changing the public API host requires a frontend rebuild (or a local `environment` edit plus serve).

CORS on the API currently allows the production UI origin `http://68.40.73.29:4200`, localhost, and private LAN addresses on port 4200.

## Local development

```bash
# Terminal 1
cd auction-backend
npm install
npm start

# Terminal 2
cd auction-frontend
npm install
npm start
```

`npm start` in the frontend uses the `local` Angular configuration and `http://localhost:3000`.

## LAN

To let other machines on the network open the UI:

```bash
cd auction-frontend
npm run start:prod
```

That serves on `0.0.0.0:4200` and points at the production API. For a LAN API, run the backend on a reachable host and use the local frontend profile only if the browser can reach `localhost:3000` — otherwise build or serve with an API URL those browsers can open.

Port 4200 (and 3000, if the API is on the same machine) must be reachable. The backend CORS helper already allows private IPv4 origins on port 4200.

## Production-style process

1. Set `JWT_SECRET` in the API environment.
2. Install backend dependencies and start `node server.js` (or `npm start`) so it stays up on port 3000.
3. Build the frontend:

```bash
cd auction-frontend
npm install
npm run build:prod
```

4. Serve the files from `auction-frontend/dist/` with any static file server on port 4200, or keep using `ng serve --configuration prod --host 0.0.0.0` as the live UI process.

The current production profile uses HTTP. Put TLS on a reverse proxy before treating this as an internet-facing production deployment. See [SECURITY.md](SECURITY.md).

## Data

- SQLite is created on first API start.
- Back up `auction-backend/sqlite.db` before resets or archive imports.
- `*.db` is gitignored.
- Past seasons can be imported with `auction-backend/import-season-archive.js` or by an admin upload in the UI.

## What is not in the repo

- CI pipeline
- Process manager config (systemd, PM2, NSSM)
- Reverse proxy / TLS config
- PostgreSQL

Add those on the host if the league needs unattended restarts or HTTPS.

## Environment variables

| Variable | Required | Notes |
|----------|----------|-------|
| `JWT_SECRET` | Yes on shared hosts | Falls back to a default in `server.js` if unset |

The API port is hardcoded to `3000`. The frontend API host is selected by Angular configuration, not by a runtime env file.
