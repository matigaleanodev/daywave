# Architecture

[Español](architecture.es.md)

Angular 22 standalone, strict TypeScript, SCSS, lazy Angular Router routes and HttpClient. Readonly signals expose view state; computed derives values. RxJS combines route changes and retries, cancels obsolete HTTP requests and converts responses to readonly signals. Components use OnPush and inject(). No component library, SSR or own audio player. The only third-party script is Spotify's official iFrame API, loaded on demand (see [Spotify player](spotify.md#spotify-player)).

| Route                                | View                                                  |
| ------------------------------------ | ----------------------------------------------------- |
| `/`                                  | Daily song, loading, error and unpublished states     |
| `/history`                           | Newest-first archive with incremental loading         |
| `/tracks/:date`                      | Date-specific song or unpublished state               |
| `/extras/:date/:id`                  | Special edition, without an edition number            |
| `/privacidad`, `/privacy`            | Privacy policy in Spanish and English                 |
| `/terminos`, `/terms`                | Terms of use in Spanish and English                   |
| `/datos-de-spotify`, `/spotify-data` | How Daywave uses Spotify data, in Spanish and English |
| `/es/...`, `/en/...`                 | Home, history and editions in a fixed language        |

`src/app/core` owns the typed API boundary and response validation; `pages` owns routed views; `shared` owns the album cover and full song presentation. `src/app/dev` and `dev-assets` contain local-only fixtures. The theme selector follows the system by default and persists an explicit Light or Dark preference. `src/app/core/i18n` holds the Spanish and English dictionaries and the `I18n` service: the language comes from the address prefix (`/es`, `/en`) or legal page, then from a choice saved with the ES/EN selector, then from the browser (English by default). Switching keeps the page and its data. Date-only values are rendered in UTC to avoid a previous-day display in negative time zones. The backend determines the shared publication day.

## Publishing

The site is served by Cloudflare Workers with static assets at `https://daywave.matiasgaleano.dev`. `npm run preview` builds for production, verifies the output and serves it locally with Wrangler. Merging a release into `main` deploys automatically and publishes its tag and release. [Deployment guide](../DEPLOYMENT.md) covers the Workers setup, public values, secrets, initial setup, rollback and the custom domain.

Sharing metadata (title, description, Open Graph and the social card) is part of `src/index.html`, so link previews work without JavaScript. Since every route receives the same HTML, the canonical URL is declared per route on navigation and the 404 page is marked `noindex`. `public/robots.txt` and `public/sitemap.xml` list the public routes. Brand PNGs are generated from the two brand sources, `public/daywave-mark.svg` (mark) and `public/favicon.svg` (favicon), with `bash scripts/brand-assets.sh`.
