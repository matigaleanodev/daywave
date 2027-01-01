# Deploying to Cloudflare Workers

[Español](DEPLOYMENT.es.md)

Daywave is published as a Worker with static assets at `https://daywave.club`. The previous domain, `https://daywave.matiasgaleano.dev`, redirects to it with a 301. The configuration lives in [`wrangler.jsonc`](wrangler.jsonc) and the public build values in [`deploy/production.json`](deploy/production.json).

## How it is served

- `npm run build` produces `dist/daywave/browser`, which Wrangler uploads as assets. Cloudflare serves them without running code: static asset requests are free and do not count against the free plan's requests.
- [`worker/index.js`](worker/index.js) only receives what the assets do not resolve. `not_found_handling` is not set, so every request that matches no asset reaches it, browser navigations included, and follows the same rules: extensionless Angular routes (`/history`, `/tracks/YYYY-MM-DD`) get `index.html` with status 200, for browsers, link previewers and crawlers alike, including reloads; missing files, such as a chunk from a previous version, get an uncached 404, even when opened from the address bar. A missing chunk is never stored as HTML with immutable caching. It is stateless. Requests that reach it, such as opening `/history` directly, count against the Workers plan (the free plan includes 100,000 a day); the home page, assets and in-app navigation do not. If the daily limit is used up, direct loads of deep links fail until the next day, while the home page and assets keep working.
- On `/es/...` and `/en/...` (home, `history` and `tracks/YYYY-MM-DD`) and on the legal pages, the Worker sets `lang`, the title, the description and the Open Graph locale, title and URL of that language, plus `canonical` and `hreflang` alternates (`es`, `en` and `x-default` for the unprefixed address). Unprefixed `/history` and `/tracks/YYYY-MM-DD` keep the static page and only gain `canonical` and alternates; `/` is served straight from the assets, so the application adds its `canonical` and alternates in the browser. On every edition address, the Worker looks up the edition in the public API using UTC. When it is published and has the note of the page language (`descriptionEn` for English and unprefixed addresses, `description` for `/es/`), the Worker writes the X Player Card with the song title, artist, year, and that note. The card only needs editorial data: the page never asks for Spotify data. The card image is `/art/YYYY-MM-DD` (the album cover), never Spotify artwork. Unprefixed edition addresses keep the English card because the X posts link to them. Unpublished dates, a missing note and API failures fall back to generic metadata, so future editions are never exposed.
- `/player/YYYY-MM-DD` serves the official Spotify iframe for a published edition. It asks the edition (UTC) and `GET {apiBaseUrl}/tracks/YYYY-MM-DD/spotify?timezone=UTC` at that moment (an older API without that route: the `spotifyTrackId` of the edition), and uses the ID only if `spotifyUrl` is exactly `https://open.spotify.com/track/<id>`. The page carries the ID, so it answers `Cache-Control: no-store`. A non-visible edition is `404`; when Spotify cannot resolve it, a brief page of its own (`503`, `no-store`) links back to the edition. The Player Card page uses the generated embed markup, and its CSP blocks page scripts. The card declares it at 1280 × 800. Only this page allows framing by X or Twitter through its CSP, and the iframe does not start playback automatically.
- `/listen/tracks/YYYY-MM-DD` and `/listen/extras/YYYY-MM-DD/{id}` are the «Escuchar en Spotify» links. They ask the playback route with `timezone=Pacific/Kiritimati` (the special edition without a time zone), validate the link as above and answer `302` to `https://open.spotify.com/track/<id>` with `Cache-Control: no-store`. A non-visible edition or an invalid address is `404`; if the playback cannot be resolved, the same brief page (`503`) without provider details. The Worker caches neither the playback answer nor the ID: every request asks the API with `cache: 'no-store'`.
- `/covers/YYYY-MM-DD` resolves the cover of an edition that is already public somewhere in the world. It asks the API's playback route with `timezone=Pacific/Kiritimati` (the backend's own rule; an older API without that route: the edition's `spotifyTrackId`), uses the ID only for this lookup and calls only `GET https://api.spotify.com/v1/tracks/{id}` with a Client Credentials token. It answers `302` to an `https` image on `i.scdn.co` or `image-cdn-XX.spotifycdn.com`, `404` for anything that is not a visible edition, and `503` when the cover cannot be resolved; the page then shows its fallback. Any other path, arbitrary ID or URL is rejected without external requests. The Worker stores no image bytes. A resolved URL is kept in memory and in the Cloudflare cache for at most one hour (`coverCacheMaxAge` in `worker/covers.mjs`, the minimum that still avoids a Spotify lookup per view under the temporary caching of Spotify's Developer Terms IV.3(2)(a)), and the redirect is `private` with a `max-age` that never outlives the Worker's entry, so no shared cache keeps it. Cache keys are the edition (`v3/daily/YYYY-MM-DD`, `v3/extra/YYYY-MM-DD/{id}`), never the Spotify ID; entries written with the former 24-hour limit (`v2`) are no longer read and expire on their own; a changed reference therefore keeps the previous cover until that entry expires. A cached URL is used only after the edition's visibility is confirmed again. Failures are cached for 5 minutes, missing covers for an hour. On a Spotify `429`, the instance starts no token or track requests during its known `Retry-After` block (up to 7 days). Each track GET, including the retry after a `401`, counts towards the limit of 60 per 30 seconds per instance. Deduplication and token reuse are also per instance. The Cache API stores resolved covers and a block marker per Cloudflare location. Propagation between instances depends on the cache and has no global coordination. Social cards never use these covers.
- `/covers/extras/YYYY-MM-DD/{id}` does the same for a special edition: it asks `GET {apiBaseUrl}/extras/YYYY-MM-DD/{id}/spotify` without a time zone (an older API: the edition, which must carry that same date and identifier), and only then resolves the cover, with the same caches, limits and fallback. `/covers/YYYY-MM-DD` only asks the daily edition, so it never resolves a special edition on the same date.
- `/art/YYYY-MM-DD` and `/art/extras/YYYY-MM-DD/{id}` are the social card image. They call `GET {apiBaseUrl}/tracks/YYYY-MM-DD/cover-art?timezone=UTC` (or the special edition route), which only answers for public editions, and serve from the site's own domain the 500 px front of that release group on Cover Art Archive (JPEG or PNG, up to 2 MB), cached for a day in the Worker cache and in browsers. Without a confirmed album, without an image or on any failure they redirect to `social-card.png`, cached for 5 minutes. Nothing goes through Spotify. The API's social art uses the same route for the record sleeve.
- `/extras/YYYY-MM-DD/{id}` (with or without `/es`, `/en`) gets its metadata, canonical and language alternates like an edition, with `/art/extras/YYYY-MM-DD/{id}` as the image and `/player/extras/YYYY-MM-DD/{id}` as the Player Card player. A special edition that is not public keeps the generic metadata.
- A single public origin: `workers_dev` and `preview_urls` are disabled.
- [`public/_headers`](public/_headers) defines security headers and caching: Angular hashed files (`*.js`, `*.css`) are immutable for a year, fonts and images are cached for a week, and `index.html`, `robots.txt`, `sitemap.xml` and the manifest keep the Workers default (`public, max-age=0, must-revalidate` with ETag), so every deployment shows immediately. Workers sets MIME types by extension.

## Public values

[`deploy/production.json`](deploy/production.json) is the only source for the production build and ends up in the browser bundle. It holds no secrets.

| Key                | Use                                                                                                                                         |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `siteUrl`          | Public origin. The build checks that it matches `wrangler.jsonc`, the Open Graph image in `src/index.html`, `robots.txt` and `sitemap.xml`. |
| `apiBaseUrl`       | HTTPS URL of the `daywave-api` `ApiUrl` output, ending in `/api`.                                                                           |
| `spotifyPlaylists` | Years from 2027 and public `https://open.spotify.com/playlist/<id>` URLs. A new year is a reviewed change to this file.                     |

`npm run build:check` uses an isolated validation URL and does not read this file.

## Secrets

The deployment workflow uses credentials as secrets of the GitHub `production` environment, restricted to `main` and without reviewers: the authorized release merge is the approval. The Worker's own cover secrets live in Cloudflare (see below).

| Secret                  | Value                                                                                                                                                                                                                                                                                                                                  |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CLOUDFLARE_ACCOUNT_ID` | Account ID of the Cloudflare account that holds the `daywave.club` and `matiasgaleano.dev` zones.                                                                                                                                                                                                                                      |
| `CLOUDFLARE_API_TOKEN`  | Custom token with **Account › Workers Scripts › Edit** on that account plus **Zone › Workers Routes › Edit** and **Zone › Zone › Read** on the `daywave.club` and `matiasgaleano.dev` zones only (the read lets each custom domain resolve its zone). No other permissions or zones. Set an expiry and rotate it with the same script. |

### Cover secrets

`/covers` reads three optional Worker secrets in Cloudflare, outside GitHub and outside the repository. Without the first two, the route answers `503` without external requests and the site shows its fallback covers.

| Worker secret           | Value                                                                                                  |
| ----------------------- | ------------------------------------------------------------------------------------------------------ |
| `SPOTIFY_CLIENT_ID`     | Client ID of a Spotify app used only for covers, with Client Credentials and no user authorization.    |
| `SPOTIFY_CLIENT_SECRET` | Client secret of that app.                                                                             |
| `COVERS_DISABLED`       | Optional. `true` turns covers off without a deploy; the route answers `503` without external requests. |

Set them with `npx wrangler secret put <NAME>` from the repository root, never in `wrangler.jsonc`, `deploy/production.json` or the workflow. Use a separate Spotify app for production, not the one used for local work or the playlist sync. Turn covers off with `COVERS_DISABLED` or by deleting the Spotify secrets (`npx wrangler secret delete <NAME>`). Browsers may keep a redirect they already received for up to one hour.

## Initial setup

1. Check that the `daywave.club` and `matiasgaleano.dev` zones are active in Cloudflare and that neither `daywave.club` nor `daywave.matiasgaleano.dev` has an existing DNS record: the Workers custom domain creates the records and the certificates.
2. Create the token above in **My Profile › API Tokens › Create Token › Custom token**.
3. From WSL, at the repository root, run `bash scripts/setup-github-secrets.sh`. It creates or adjusts the `production` environment (`main` only, no reviewers) and asks for both values without echo.
4. Publish the backend first with the site origin in CORS (see [Backend dependencies](#backend-dependencies)).
5. Merge a `release/x.x.x` into `main`, with the `package.json` `version` set to `x.x.x` (CI enforces it on the pull request). The first deployment creates the `daywave` Worker and its domain.

## Automatic deployment

[`build-and-deploy.yml`](.github/workflows/build-and-deploy.yml) runs when changes land on `main` and, as a fallback, manually from `main`, without inputs:

1. Installs, validates (lint, format, tests), builds with `deploy/production.json` and verifies the output (`npm run verify:dist`: no fixtures, source maps or secrets, with the expected metadata and configuration).
2. Checks that the production API accepts the site origin through CORS (`scripts/verify-api-cors.mjs`) and stops before publishing otherwise.
3. Publishes with `wrangler deploy`, using the commit as the version message.
4. Verifies the published site with `scripts/verify-site.mjs` (deep routes, file 404s, MIME types, caching, metadata without JavaScript and API CORS for the domain), after `scripts/wait-site.mjs` waits (up to 5 minutes for DNS and 5 for the certificate) until the domain resolves on its authoritative servers and answers over HTTPS. Verification runs once, so a real site error fails right away. If verification fails after the site is published, fix the cause and rerun the workflow: deployment is idempotent and `release` runs once verification passes.
5. [`release.yml`](.github/workflows/release.yml) creates the `v<package.json version>` tag and GitHub release with the `CHANGELOG.md` notes when they do not exist yet. Version `0.0.0` is not published.

After a release, [`sync-dev.yml`](.github/workflows/sync-dev.yml) opens the `main` to `dev` pull request.

[`ci.yml`](.github/workflows/ci.yml) validates every pull request to `dev` and `main` without credentials, and checks that a `release/x.x.x` sets that `package.json` version: lint, format, tests, production build, output verification, `wrangler deploy --dry-run` and the local preview with `verify-site`. [`branch-policy.yml`](.github/workflows/branch-policy.yml) enforces the branch flow.

## Local validation and preview

```sh
npm run preview          # production build, verify:dist and wrangler dev at http://127.0.0.1:8787
npm run verify:site      # in another terminal, against the preview
node scripts/verify-site.mjs https://daywave.club   # against the published site
```

The preview uses the real API. The backend must allow the browser origin through CORS: the local preview (`http://127.0.0.1:8787`) is not on the production list, so locally the API only answers flows that forward the requests.

## Rollback

- **Previous Worker version:** `npx wrangler deployments list` and `npx wrangler rollback [version-id]` with `wrangler login` or a token holding the permissions above, or **Workers & Pages › daywave › Deployments › Rollback** in the dashboard. It is immediate and needs no build.
- **Lasting fix:** a new `release/x.x.x` to `main` with the fix or revert. The next automatic deployment replaces a manual rollback.
- Each version publishes its full set of assets, so rolling back never mixes files.

## Subdomain

`routes` declares `daywave.club` and `daywave.matiasgaleano.dev` as custom domains (`custom_domain: true`). Cloudflare manages their DNS records and certificates, and each deploy keeps exactly the listed domains: one added only in the dashboard is removed by the next deploy. `daywave.matiasgaleano.dev` stays declared so its record and certificate remain valid; the `matiasgaleano.dev` zone redirects it with a 301 to `https://daywave.club`, keeping the path and query (Redirect Rule, runs before the Worker). In the `daywave.club` zone, `www` is a proxied placeholder record (`A 192.0.2.1`) and a Redirect Rule sends it with a 301 to the apex. To remove a domain, delete the entry and deploy, or remove it in **Workers & Pages › daywave › Settings › Domains & Routes**.

## Backend dependencies

- `corsAllowedOrigins` in `daywave-api` (`deploy/production.json`) must include `https://daywave.club`, without a trailing slash.
- If the API URL changes, update `apiBaseUrl` and publish a frontend release.
- The release that publishes `/datos-de-spotify` and `/spotify-data` goes out only after the API's Spotify data cleanup (`spotify-purge` with `--verify` at 0) and after deleting the legacy `spotify-links.json` files: the page states that Daywave keeps no Spotify data. Its backup sentence holds only if the on-demand backups taken before the cleanup are deleted, and the point-in-time recovery window ends, no later than January 31, 2027.
