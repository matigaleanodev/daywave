# Changelog

[Español](CHANGELOG.es.md)

## 1.7.0

- Shared edition links use the album cover from Cover Art Archive for Open Graph and X cards when available. The Worker serves the image from `daywave.club` and falls back to the Daywave social card.

## 1.6.3

- Daywave moves to `https://daywave.club`: canonical links, Open Graph, Player Cards, sitemap, robots, the social card and the legal pages use it. The Worker keeps `daywave.matiasgaleano.dev` as a custom domain so it can redirect to the new one.

## 1.6.2

- Removes the architecture diagram pages: the interactive diagrams now live on the portfolio.

## 1.6.1

- Publishes the interactive architecture diagram at `/architecture/en` and `/architecture/es`.

## 1.6.0

- Resolves playback and cover art for visible editions through the Daywave API, on demand.
- Adds a public Spotify data policy in English and Spanish and uses Daywave artwork for social previews.

## 1.5.1

- Header, footer and archive logos now show the final navy and amber mark: the mark and icons are versioned so browsers drop the previous identity from cache.
- The header logo gets a light edge in dark mode so the vinyl stands out against the navy background.

## 1.5.0

- Final visual identity: linen, navy and amber palette across the interface, favicon, app icons, web manifest and social preview card.
- Editorial layout refinements for the daily edition, the pre-launch page, the archive and the footer, with better readability on mobile and at large text sizes.

## 1.4.0

- Adds Spanish and English navigation, language-specific metadata, and official profiles in the footer.
- Shows on-demand cover art with a Daywave fallback.
- Adds special editions to the archive with dedicated pages, metadata, and playback.

## 1.3.0

- New editorial identity in light and dark themes: serif and sans typography, edition numbers and a record sleeve with its vinyl on every edition.
- A pre-launch page is shown until the first edition, with a short, limited intro motion that stops by itself.
- Entrance animations and microinteractions. The record turns in sync with the embedded Spotify player. All motion is removed when the visitor prefers reduced motion.
- History grouped by month, with a stable layout while it loads and a header that stays on one row down to 320 px.
- Spotify attribution with its logo, and cover corner radii that follow Spotify's design guidelines.

## 1.2.0

- Published editions with an English editorial note can show an X Player Card with album artwork and the official Spotify embed.
- Edition pages keep the Spanish editorial note. Unpublished editions continue to use generic social metadata.
