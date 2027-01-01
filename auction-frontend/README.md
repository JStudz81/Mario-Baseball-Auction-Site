# Auction frontend

Angular 22 single-page app for the Mario Superstar Baseball auction site. Project-level setup lives in the [root README](../README.md).

This project was generated with Angular CLI 22.3.1.

## Development server

Start the backend first (`auction-backend`, port 3000). Then, against the local API:

```bash
npm start
```

That runs `ng serve --configuration local` and uses `src/environments/environment.local.ts` (`http://localhost:3000`).

To point the same UI at the production API (`http://68.40.73.29:3000`) and listen on all network interfaces:

```bash
npm run start:prod
```

Other machines on the LAN can open `http://<this-pc-ip>:4200/`. The API CORS allowlist includes private LAN origins on port 4200.

API hosts:

- `src/environments/environment.local.ts` — local profile (`ng serve --configuration local`)
- `src/environments/environment.ts` — prod profile (`ng build --configuration prod`)

Open `http://localhost:4200/`. The app reloads when you change source files.

## Auth in the UI

Login and register call the API with `fetch` and store the JWT in `sessionStorage`. Other API calls use `HttpClient` and the auth interceptor. There are no route guards; write actions are checked in the page and again on the server.

## League and season

The header dropdowns select the league (`Main`, `Fantasy`, `Noob`) and season. That context is stored in `sessionStorage` and sent on API requests.

## Code scaffolding

```bash
ng generate component component-name
```

```bash
ng generate --help
```

## Building

```bash
npm run build:prod
```

Artifacts go to `dist/`. The production build uses the prod API host. Use `npm run build:local` for a local-API build.

## Unit tests

```bash
npm test
```

This uses the Angular unit-test builder and Vitest. The existing spec files are leftover scaffolds and do not import the current components.

## End-to-end tests

No e2e runner is configured in this project.

## Additional resources

- [Root README](../README.md)
- [ARCHITECTURE.md](../ARCHITECTURE.md)
- [Angular CLI overview](https://angular.dev/tools/cli)
