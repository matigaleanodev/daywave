# Development and fixtures

[Español](development.es.md)

Use Node.js from `.nvmrc` and npm 11.

```sh
nvm use
npm ci
npm start
```

Open `http://localhost:4200`. The development environment calls `http://localhost:3000/api`. Run `daywave-api` through an HTTP listener on port 3000 and allow the origin `http://localhost:4200` via CORS. To use another listener or a deployed API, set `apiBaseUrl` in `src/environments/environment.development.ts`. The backend command `npm run invoke` invokes the Lambda handler directly without starting a listener.

```sh
npm run start:fixtures
```

This separate local mode intercepts the track and special edition endpoints. Its invented songs, dates and original sample artwork are labeled as a demonstration. The demo hides its fictional Spotify links and includes tracks with and without artwork, with notes in one, both or neither language, and long, accented and non-Latin titles. Open `/?fixture=empty` or `/history?fixture=empty` to see unpublished and empty states, and `/?fixture=prelaunch` to preview prelaunch regardless of the device date (fixture mode otherwise ignores the launch date). Use `?fixture=error` on the route to simulate HTTP 500. Sample special editions appear in `/history` (two on February 3 and one more after «Load more songs») and at `/extras/2027-02-03/ext_fixture00001`; `?fixture=extras-error` simulates a failing `/extras` with the daily history intact and `?fixture=no-extras` an API that does not have the route yet. Fixtures and their assets are excluded from the production build.

```sh
npm run lint
npm run format:check
npm test
npm run build:check
```

`npm run format` formats sources; `npm run test:watch` starts watch mode. GitHub Actions runs the same checks. `build:check` compiles the production configuration with an isolated validation URL and writes its output to `.tmp/production-check/browser`.
