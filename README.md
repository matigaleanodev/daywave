# Daywave

[![CI](https://img.shields.io/github/actions/workflow/status/matigaleanodev/daywave/ci.yml?style=flat-square&label=CI)](https://github.com/matigaleanodev/daywave/actions/workflows/ci.yml)
![Version](https://img.shields.io/badge/version-1.3.0-blue?style=flat-square)
![Angular](https://img.shields.io/badge/Angular-22-DD0031?style=flat-square&logo=angular&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-6.0-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)
![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers-F38020?style=flat-square&logo=cloudflare&logoColor=white)

[Español](README.es.md) · [Changelog](CHANGELOG.md)

Public music discovery frontend: one shared daily song, a short selection note, Spotify links and a chronological archive. The [Daily Edition design](DESIGN.en.md) documents the brand and its assets.

## Development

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

## Architecture

Angular 22 standalone, strict TypeScript, SCSS, lazy Angular Router routes and HttpClient. Readonly signals expose view state; computed derives values. RxJS combines route changes and retries, cancels obsolete HTTP requests and converts responses to readonly signals. Components use OnPush and inject(). No component library, SSR or own audio player. The only third-party script is Spotify's official iFrame API, loaded on demand (see [Spotify player](#spotify-player)).

| Route                     | View                                              |
| ------------------------- | ------------------------------------------------- |
| `/`                       | Daily song, loading, error and unpublished states |
| `/history`                | Newest-first archive with incremental loading     |
| `/tracks/:date`           | Date-specific song or unpublished state           |
| `/extras/:date/:id`       | Special edition, without an edition number        |
| `/privacidad`, `/privacy` | Privacy policy in Spanish and English             |
| `/terminos`, `/terms`     | Terms of use in Spanish and English               |
| `/es/...`, `/en/...`      | Home, history and editions in a fixed language    |

`src/app/core` owns the typed API boundary and response validation; `pages` owns routed views; `shared` owns the album cover and full song presentation. `src/app/dev` and `dev-assets` contain local-only fixtures. The theme selector follows the system by default and persists an explicit Light or Dark preference. `src/app/core/i18n` holds the Spanish and English dictionaries and the `I18n` service: the language comes from the address prefix (`/es`, `/en`) or legal page, then from a choice saved with the ES/EN selector, then from the browser (English by default). Switching keeps the page and its data. Date-only values are rendered in UTC to avoid a previous-day display in negative time zones. The backend determines the shared publication day.

## API configuration and contract

`npm run build` reads the public production values from [`deploy/production.json`](deploy/production.json): `apiBaseUrl` is the public HTTPS URL of the backend stack output `ApiUrl`, including its stage path if present, with `/api` appended. The build validates the file and passes it to Angular through a temporary environment file. Development and fixtures keep their separate file replacements.

The frontend consumes the `daywave-api` contract:

- `GET {apiBaseUrl}/tracks/today?timezone=...` and `GET {apiBaseUrl}/tracks/YYYY-MM-DD?timezone=...` return `{ data: Track }`. HTTP 404 with `TRACK_NOT_FOUND` means the selection has not been published.
- `GET {apiBaseUrl}/tracks?timezone=...&limit=30&cursor=...` returns `{ data: Track[], pagination: { limit, nextCursor } }`. Omit `cursor` on the first request and send the opaque `nextCursor` unchanged when loading more. `null` marks the end of the newest-first history.
- `Track` requires `date`, `title`, `artist`, `album`, `releaseYear`, `spotifyTrackId`, `spotifyUrl`, `selectionCriterion` and `createdAt`. `coverUrl`, `description` (Spanish note) and `descriptionEn` (English note) may be omitted. Without `coverUrl`, or when it fails to load, `AlbumCover` asks the Worker's `/covers/YYYY-MM-DD` route once, and then shows the fallback (see [deployment](DEPLOYMENT.md)); history thumbnails wait until they are near the viewport. Without the note of the active language, the other one is shown with its `lang`; deployed backends that do not send `descriptionEn` keep working.
- `GET {apiBaseUrl}/extras?limit=100&cursor=...` returns `{ data: Extra[], pagination }` with the special editions that are already visible, without a time zone: the API publishes them at their absolute `publishAt` instant. The history reads every page and interleaves them with the daily editions: each special edition sits above the daily edition of its date and, within a date, from the latest to the earliest. Those older than the last loaded daily edition wait for the next page. If `/extras` fails, the daily history still shows with a retry notice; a 404 `ROUTE_NOT_FOUND`, or the 404 without a Daywave code that API Gateway returns when the route does not exist, counts as an empty list, so an older API keeps working.
- `GET {apiBaseUrl}/extras/YYYY-MM-DD/{id}` returns `{ data: Extra }`, or 404 `EXTRA_NOT_FOUND` when it does not exist or is not public yet. `Extra` has `id`, `date`, `publishAt`, `title`, `artist`, `album`, `releaseYear`, `spotifyTrackId`, `spotifyUrl`, `description`, `descriptionEn` and an optional `coverUrl`. Its fallback cover comes from `/covers/extras/YYYY-MM-DD/{id}`, never from `/covers/YYYY-MM-DD`.
- API errors have the shape `{ error: { code, message, requestId? } }`. Unexpected failures and malformed success responses show a retry action.

The frontend sends the IANA time zone reported by the browser or `UTC` if detection fails. The API determines publication visibility and supplies the date shown with each track. On the home page, a local date change triggers a fresh `/tracks/today` request, including after returning to a hidden tab. If the API still returns an older date or `TRACK_NOT_FOUND`, the home page can retry within the first two minutes of the local day.

Before 2027-01-01 in the visitor's local calendar, the home page shows the prelaunch view without requesting `/tracks/today`. The first request happens at local midnight on launch day, even if the page stays open, or when a hidden tab becomes visible again. A device clock running behind keeps the prelaunch view for as long as it lags. This is the only case where the device clock decides what the page shows; after launch, the API determines the edition. From then on, `TRACK_NOT_FOUND` is a waiting state ("no song today yet"), while any other failure, including a 404 without that code, shows the retry state.

The visitor clock schedules these checks. With a slow clock, the refresh can lag by the amount of the clock skew. Exact timing requires an API clock or a next-publication timestamp readable on both success and `TRACK_NOT_FOUND`. A gateway's HTTP `Date` header is unavailable to cross-origin JavaScript unless CORS explicitly exposes it.

## Spotify player

Today, each edition and each annual playlist offer «Escuchar acá», which opens Spotify's official embed inside Daywave. `SpotifyListen` (`src/app/shared/spotify-listen.ts`) renders the button and the player; `SpotifyPlayers` (`src/app/shared/spotify-players.ts`) adds `https://open.spotify.com/embed/iframe-api/v1` once, on the first opening, creates one controller per player, pauses the others when one starts and destroys each player when it closes or its view is left. Nothing is requested from Spotify until a visitor opens a player, and nothing autoplays. If the script does not load within 15 s or the embed is not ready within 20 s, the player shows an error with the Spotify link. The «Escuchar en Spotify» and playlist links always remain.

The edition's record turns with its song. `watchPlayback` (`src/app/shared/spotify-playback.ts`) only reads the `playback_update` messages that the embed posts to the page, and accepts them when the origin is `https://open.spotify.com`, the source is that player's iframe and the track is the edition's; the iFrame API itself does not check the origin. The record stops on pause, buffering, the end of the track, a hidden tab, a closed player or 2.5 s without messages. The message shape is not a contract: if Spotify changes it, the record stays still and playback is unaffected. See [Motion](DESIGN.en.md#motion-and-microinteractions).

The track player uses the ID in the validated `spotifyUrl`, so the player and the link always match, and only `spotify:track:` or `spotify:playlist:` URIs with 22-character IDs are accepted. An empty playlist renders as a disabled black player and no schedule guarantees a successful sync, so annual playlists offer the player only for the years listed in `spotifyPlaylistPlayers` (see Spotify archive). That script runs with page privileges and cannot use Subresource Integrity, because Spotify does not version it; the risk is accepted since Daywave has no accounts, sessions or stored personal data. Playback length depends on Spotify: visitors without a Spotify session get previews of about 30 seconds. Spotify sets its own and third-party cookies once a player opens, as noted under the player, which links to the privacy policy (`/privacidad`, `/privacy`, `src/app/pages/privacy-page.ts`). Spotify's Widget Terms also require terms of use (`/terminos`, `/terms`, `src/app/pages/terms-page.ts`); both pages share `legal-page.scss`, are linked from the colophon and use `daywave@matiasgaleano.dev` as the contact address. Update the privacy policy whenever Daywave processes new data or adds an external service. The site prevents framing. The [Player Card route](DEPLOYMENT.md) uses a separate CSP that allows framing by X and loads the official Spotify embed. Fixture mode hides the player. Known external limitation: the embed logs an internal Spotify console error («Invalid call to sendMetric before initSemanticMetrics») that does not come from Daywave and does not affect playback. [Spotify Embeds](https://developer.spotify.com/documentation/embeds) · [iFrame API](https://developer.spotify.com/documentation/embeds/references/iframe-api)

## Spotify archive

`spotifyPlaylists` in [`deploy/production.json`](deploy/production.json) maps years starting with `2027` to public `https://open.spotify.com/playlist/` URLs. Add each playlist once it is public. `spotifyPlaylistPlayers` lists the years whose playlist also offers «Escuchar acá»: add a year only after its playlist shows songs in Spotify, then deploy the frontend. For 2027: on January 2, after the first daily sync (12:30 UTC), open «Daywave 2027» in Spotify, confirm it lists the January 1 song, add `"2027"` and deploy. Until then History shows only the playlist link. The build rejects years missing from `spotifyPlaylists`. History displays the links newest year first in separate tabs and hides the section when the object is empty. Fixture mode always hides it.

The playlist is updated outside Angular. A track can appear in the app's history before Spotify adds it, since the playlist waits for the publication date to end in every time zone. The daily song has its own Spotify track link. Neither the playlist nor synchronization requires a new public API endpoint.

## Publishing

The site is served by Cloudflare Workers with static assets at `https://daywave.matiasgaleano.dev`. `npm run preview` builds for production, verifies the output and serves it locally with Wrangler. Merging a release into `main` deploys automatically and publishes its tag and release. [Deployment guide](DEPLOYMENT.md) covers the Workers setup, public values, secrets, initial setup, rollback and the custom domain.

Sharing metadata (title, description, Open Graph and the social card) is part of `src/index.html`, so link previews work without JavaScript. Since every route receives the same HTML, the canonical URL is declared per route on navigation and the 404 page is marked `noindex`. `public/robots.txt` and `public/sitemap.xml` list the public routes. Brand PNGs are generated from the two brand sources, `public/daywave-mark.svg` (mark) and `public/favicon.svg` (favicon), with `bash scripts/brand-assets.sh`.
