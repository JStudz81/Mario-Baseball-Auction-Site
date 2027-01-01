# Technology Stack Reference

Versions below come from the current `package.json` files.

## Frontend (`auction-frontend/package.json`)

### Runtime dependencies

| Package | Version |
|---------|---------|
| `@angular/common` | `^22.3.0` |
| `@angular/compiler` | `^22.3.0` |
| `@angular/core` | `^22.3.0` |
| `@angular/forms` | `^22.3.0` |
| `@angular/platform-browser` | `^22.3.0` |
| `@angular/router` | `^22.3.0` |
| `rxjs` | `~7.8.0` |
| `socket.io-client` | `^4.8.4` |
| `tslib` | `^2.3.0` |

### Dev dependencies

| Package | Version |
|---------|---------|
| `@angular/build` | `^22.3.1` |
| `@angular/cli` | `^22.3.1` |
| `@angular/compiler-cli` | `^22.3.0` |
| `typescript` | `~6.0.2` |
| `vitest` | `^5.0.0` |
| `jsdom` | `^31.0.0` |
| `prettier` | `^3.8.1` |

`packageManager` is `npm@11.21.3`.

### Frontend tooling

- **Build / serve**: Angular CLI 22 (`ng serve`, `ng build`)
- **App style**: standalone components, lazy routes in `app.routes.ts`
- **State**: Angular signals plus `sessionStorage` for auth and league/season selection
- **HTTP**: Angular `HttpClient` with a class-based `AuthInterceptor`
- **Realtime**: `socket.io-client` connected to the API origin
- **Tests**: `ng test` using `@angular/build:unit-test` and Vitest
- **Format**: Prettier (`printWidth` 100, single quotes)
- **Styles**: global `src/styles.css` plus per-component CSS

TypeScript compile target is ES2022. Angular compiler options enable strict injection and input checks. `tsconfig.json` does not set `"strict": true`.

## Backend (`auction-backend/package.json`)

| Package | Version |
|---------|---------|
| `express` | `^4.18.2` |
| `sqlite3` | `6.0.1` |
| `cors` | `2.8.6` |
| `bcrypt` | `^6.0.0` |
| `express-session` | `^1.19.0` |
| `jsonwebtoken` | `^9.0.3` |
| `socket.io` | `^4.8.4` |

- **Runtime**: Node.js (CommonJS)
- **Start**: `npm start` → `node server.js`
- **Database**: SQLite file `auction-backend/sqlite.db`
- **Auth**: bcrypt cost 10, JWT HS256-style `jsonwebtoken` tokens, 24 hour expiry
- **Uploads**: decoded Rio JSON for box scores; `.xlsx` or JSON for season archives
- **Excel**: project-local `xlsx-reader.js` (no SheetJS dependency)
- **Tests**: Node `assert` scripts (`*.test.js`); no test runner package

## Environments

| Profile | Frontend command | API host |
|---------|------------------|----------|
| local | `npm start` | `http://localhost:3000` |
| prod | `npm run start:prod` or `npm run build:prod` | `http://68.40.73.29:3000` |

`angular.json` also defines `development` and `production` configurations. The `local` / `development` builds replace `environment.ts` with `environment.local.ts`.

## Database

SQLite is used for development and the current production host. There is no PostgreSQL adapter in the codebase.

Catalog seed data lives in `auction-backend/data.js` and is written into SQLite on server start.
