# Daywave · Daily Edition

[Español](DESIGN.md)

Daily Edition design reference. The styling foundation shares semantic tokens between SCSS and Tailwind.

Daywave is a shared daily music selection, with one listening note and a Spotify link. Running text spells the name Daywave. The visual wordmark is lowercase **daywave** in Source Sans 3 at weight 600 with −0.02 em tracking and the foreground color on one line, next to the mark: a classic vinyl record. The tagline **One day. One song. One world.** appears on the prelaunch screen and in product introductions. The interface uses Rioplatense Spanish or natural English.

### Editorial direction

Each day is an issue of a publication and a record coming out of its sleeve. The editorial composition provides the giant Newsreader edition number, the «Edición diaria» kicker over the date in tracked capitals, the rules, the note's drop cap and the archive days. The music provides the cover in its sleeve, with a vinyl record peeking from behind. Amber marks what belongs to the edition; violet marks what can be acted on.

Cover and text are the content. Decoration supports them without covering them, without frames or plate captions, and without competing with the cover's colors.

### Mark and favicon

`public/daywave-mark.svg` (symbol `#record`) is the single source for the mark. Geometry on a 120 viewBox: body r 56, five 1-unit grooves at r 49, 44, 39, 34 and 29, label r 22 and a body-colored r 3.5 spindle hole. The geometry stays identical in both themes. Only the colors change, through brand tokens that leave the general palette untouched:

| Token                            | Light     | Dark      |
| -------------------------------- | --------- | --------- |
| `--brand-record` (body and hole) | `#242326` | `#39373F` |
| `--brand-groove` (grooves)       | `#49474C` | `#605D67` |
| `--brand-label` (label)          | `#8B79C6` | `#B5A6E8` |

The light label uses a mid violet because the `#413474` accent barely contrasts with the body. Without tokens, for example inside `<img>`, the SVG falls back to the light palette.

In the header the mark sits in a 0.9 em box with a 0.2 em gap before the wordmark. Below an 18 px font size, use the mark or favicon alone. The tagline is not part of the logo: it goes in a separate composition, such as the social card or the prelaunch screen. The logo has no animation or effects. An edition's decorative vinyl is a different element: it shares the brand colors and moves according to the [Motion](#motion-and-microinteractions) criteria. Language and theme form one group at the end; when the wordmark, the navigation and that group do not fit on one row, the group moves to a second row aligned to the end. At 320 px the gaps close from 0.75 rem to 0.375 rem; from 340 px nothing changes.

`public/favicon.svg` is the optical simplification for tabs. On a 32 viewBox it keeps the body (r 16, edge to edge), the label (r 6.5) and an r 2 hole, which still reads at 3:1 at 16 px. It shows two grooves at 32 px and none at 16 px. Under `prefers-color-scheme: dark` it switches to the dark palette and adds a pixel-aligned groove-colored rim (1 px at both 32 and 16 px), because the dark body almost disappears on dark browser tabs.

`scripts/brand-assets.sh` derives the favicon PNG, touch icon, manifest icons and social card from those two SVG files with the light palette. It holds no geometry of its own: change the brand in the SVG files and rerun the script.

## Editions and surfaces

Use the API's valid ISO civil date and display it in Spanish using UTC semantics. For dates in 2027, add one to the calendar-day offset from January 1 and pad the result to three digits. Gaps in publication stay gaps in the archive. The edition masthead sits between the top rule and a hairline: the folio with the «Edición diaria» kicker over the date beside it; without a folio, only kicker and date remain. Prelaunch uses the existing prelaunch state, leads with the launch date and has no published-edition folio; the «001» on the launch sleeve is decorative and hidden from assistive technology. For an unpublished Today without an authoritative date, omit the numeric date and folio. An unpublished historical detail may show the requested date. Dates outside 2027 show their date without a folio until a new cycle is approved. A special edition has no number: its masthead shows the «Edición extraordinaria» («Special edition») kicker over the date, without a folio, and its sleeve reads «EDICIÓN EXTRAORDINARIA» with «EXTRA» on the vinyl label in place of the number. In the archive it sits above the daily edition of its date, with the same amber day, an amber small-caps kicker above the title and «Edición extraordinaria» added to the row's accessible name. It uses the same components, colors, motion and cover fallback as a daily edition.

Today and detail use the masthead, title, artist, listening actions, album and year, artwork, then the optional note, labelled in tracked capitals and opened by a drop cap when it applies. Offer «Volver al historial» from a known archive origin and «Ir al historial» for a direct visit. The monthly archive uses descending sections, each opened by an amber rule, with amber Newsreader days, whole-row links and a reserved thumbnail. Load pages by opaque cursor, extend the same month and deduplicate dates. When a public playlist is configured, the annual section sits below the archive and has a jump link beside the heading. The configured destinations open in another tab.

The Spotify player is on demand. «Escuchar acá» is a secondary button (`control-border` outline, `accent` text, 44 px) beside «Escuchar en Spotify», and a text link beside each annual playlist only for years verified to have songs (`spotifyPlaylistPlayers`). Opening it loads Spotify's official iFrame API once and the unmodified embed: 152 px for a track and 352 px for a playlist, full column width (playlists up to 40 rem), in a reserved surface box with 12 px corners. A permanent status region announces «Cargando el reproductor…» and «Reproductor de Spotify listo.», followed by the note «Spotify puede usar cookies en este reproductor.» and a «Privacidad» link. The button keeps focus, exposes `aria-expanded` and names what plays; the iframe has a `title`. Only one player sounds at a time. Closing it, changing the edition or leaving the page destroys the player and stops the audio. When it cannot load, an alert reads «No pudimos cargar el reproductor.» with a Spotify link. Nothing autoplays. The embed takes its colors from the artwork and does not follow the theme; it is never recolored, cropped or overlaid. Fixture mode hides it.

Spanish (`es-AR`) or English (`en`). The address decides: `/es/...` and `/en/...` fix the language and their links stay in it; `/privacidad` and `/terminos` are Spanish, `/privacy` and `/terms` English. Without a prefix, the choice saved in `localStorage` (`daywave-language`, only when the selector is used) applies, and otherwise the first browser language between Spanish and English, with English as the default. A small initializer sets `lang` before first paint. The selector shows «ES» and «EN» without flags, marks the active one with `aria-current` and the navigation underline, is named «Idioma» or «Language», has 44 px tall targets and keeps the page, the edition and the player when switching. The editorial note uses `description` or `descriptionEn`; when the active language is missing, the other note is shown with its `lang`, never machine translated. Dates are formatted with `Intl` in UTC, and the language never changes dates, folios or publication rules.

The colophon holds the tagline, Daywave's official profiles on X, Instagram, Threads and Facebook, in that order, and the legal links. Monochrome Simple Icons glyphs (CC0-1.0) use `currentColor` with `muted`, `accent` on hover, 44 px targets and accessible names such as «Daywave on X (opens in a new tab)». They open in a new tab with `rel="noopener noreferrer"`; no widgets, counters, SDKs or tracking. The URLs live in `core/social-links.ts`.

The privacy policy (`/privacidad`, `/privacy`) and the terms of use (`/terminos`, `/terms`) share one structure (`legal-page.scss`) and the contact `daywave@matiasgaleano.dev`; the English pages carry `lang=en`. They are linked to each other, from the colophon; the privacy policy also from the player's cookie note. It uses the editorial rule, a focused level-one title, Newsreader section headings and 65ch paragraphs. It describes only real data handling; there is no banner or consent system while Daywave sets no cookies of its own.

Prelaunch sits between amber rules and features «Estreno el 1 de enero de 2027» («Launching January 1, 2027» in English) and the title on three lines «Una canción / compartida / cada día.» («One song / shared / every day.»), the English tagline, the launch sleeve and a small masthead; the header keeps the brand, language and theme, and the colophon stays visible with the social profiles and legal links. A valid unpublished date, invalid date, empty archive, and unknown page each have their own copy and a useful exit. Static loading placeholders reserve geometry and sit alongside an accessible heading and status. The colophon appears once initial loading resolves in Today, the detail or the archive. Errors offer retry, preserve any already loaded rows and keep the pending control perceptible.

## Tokens and typography

The target CSS token architecture includes primitives, semantic aliases, theme values and interaction states. Light roles use paper #F2EFE8, deep paper #E8E2D8, ink #232040 and violet #413474. Dark uses #171620, #24222F, #F2EFE8 and lavender #B5A6E8.

Two colors with separate jobs. **Amber** identifies the edition: folio, kicker, drop cap, note label, launch date, archive days and rules. **Violet** identifies interaction: buttons, links, active navigation and focus. Amber is not used on controls, and violet is not used on the folio or the rules.

| Role                                                                                                                                                                                                                                                                                                                                                                                                              | Light     | Dark      | Use                                       |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- | --------- | ----------------------------------------- |
| `edition-accent`                                                                                                                                                                                                                                                                                                                                                                                                  | `#8A4A0C` | `#F0B25E` | Text: 5.97:1 light, 9.59:1 dark on canvas |
| `edition-line`                                                                                                                                                                                                                                                                                                                                                                                                    | `#B9772F` | `#C98D45` | Decorative editorial rules, never text    |
| Use the semantic text, surface, focus, border, action, status, selection and disabled roles. Text pairs target 4.5:1, necessary control boundaries and focus target 3:1. Active navigation also uses an underline. The theme selector begins at System, with persistent Light and Dark overrides and a System reset. Apply the preference before first paint and fall back to system when storage is unavailable. |

| Style                   | Definition                                                                                          |
| ----------------------- | --------------------------------------------------------------------------------------------------- |
| Folio                   | Newsreader 520, 4.25–8.5 rem, line height 0.78, −0.045 em, lining tabular figures, `edition-accent` |
| Kicker, date and labels | Source Sans 3 650, 0.8125 rem, CSS uppercase, 0.12 em. The launch date uses 0.875 rem and 0.1 em    |
| Drop cap                | Newsreader 520 at 3.4 em, floated, `edition-accent`                                                 |
| Archive day             | Newsreader 520, 1.45 rem, tabular figures, `edition-accent`                                         |

The drop cap applies only when the note starts with a Latin letter. Notes starting with quotes, opening punctuation, digits, emoji or other scripts keep a plain paragraph.

Newsreader uses weights 520–550 for editorial titles and headings. Short titles range from 2.4 to 5.65 rem and long titles from 2 to 3.5 rem, with full wrapping and native direction. Source Sans 3 400–750 serves body, controls, dates and wordmark. Notes use 1.065 rem / 1.54 and 57ch maximum. Host upright WOFF2 with licenses, fixed optical size for Newsreader, Unicode subsets and swap. Proposed initial Latin font budget is 90 KiB. Fall back to Georgia or Times New Roman for headlines and system UI for functional text, with system glyph fallback for other scripts. [Newsreader](https://github.com/productiontype/Newsreader) · [Source Sans](https://github.com/adobe-fonts/source-sans)

## Layout and interaction

Use the 4/8/12/16/20/24/32/40/48/64 px rhythm, 76 rem shell, 60 rem archive, 4 px corners for Spotify artwork (8 px from 69 rem, Spotify's rule) and thumbnails, 2 px for the rest of our own art, 4 px control corners and no default shadows. Below 36 rem use one column. From 36 rem the copy and art occupy parallel columns, with the note below the copy. The cover has the same geometry in loading and published states, with and without a note. At 69 rem the artwork column widens. Art is capped at 22 rem below 46 rem and 32 rem from that breakpoint, reserves a square, preserves the original image through contain and uses high priority only for the feature. A missing or failed feature cover uses an edition-and-album sleeve with a visible and accessible unavailable label. Small fallbacks use a neutral mark. Each cover source (the API's `coverUrl`, then the Worker's `/covers` route) is tried once, with no retries; thumbnails load only near the viewport.

Editorial rules use `edition-line`: a 5 px double rule opens each view, 1 px closes the masthead and opens the note, 2 px opens each archive month and prelaunch closes with 3 px. Neutral 1 px separators use `rule`.

Use a consistent 24-unit stroke icon grid, 18 px icons, 44 px targets, 2 px focus outline and 3 px offset. The skip link targets main. Place focus on the detail heading, restore the initiating archive row on return via the contextual link, header link or browser Back, focus the first appended row after load-more success, and explicitly focus the playlist heading on jump. Preserve focus on automatic Today changes and announce the update. [WCAG 2.2](https://www.w3.org/TR/WCAG22/)

## Covers, sleeves and vinyl

- The cover is shown whole, square and never recolored, and nothing overlaps it. The vinyl always stays behind.
- Sleeve: the cover takes 90% of the art column below 36 rem, 84% from 36 to 69 rem and 80% from 69 rem. The record uses the rest and may bleed into the page margin by up to `clamp(0.6rem, 2.4vw, 2rem)`, always less than the margin and without horizontal scroll. The art box is as tall as the sleeve; the record takes 94% of that height, centered, and rests 3% tucked in.
- Vinyl: the mark's geometry and colors (`--brand-record`, `--brand-groove`, `--brand-label`), a label with folio and date, and the line «DAYWAVE · ONE DAY. ONE SONG. ONE WORLD.» on the rim. It is decorative: `aria-hidden`, no pointer events and no information missing from the text.
- Prelaunch: a Daywave sleeve with the wordmark, an amber «001» and the same vinyl sliding out to the right. From 46 rem it sits beside the title (up to 21.5 rem or 43% of the column); below that width it follows the text. On entry the record rolls out once in 1.2 s, turns slowly and slows to a stop: automatic motion ends 4.45 s after the view loads and the record stays still (WCAG 2.2.2, no pause control). The view uses no data and no cover from the first song.
- Archive: a small record peeks from behind the thumbnail.
- Loading, available cover and missing cover share one geometry.

## Motion and microinteractions

Motion supports the idea of putting a record on and is never needed to understand or use the page.

- Native CSS: transitions and `@keyframes` on `translate`, `rotate`, `scale`, color and opacity. No GSAP or other animation libraries.
- Tokens (in `tailwind.css`): entrance curve `--motion-ease` = `cubic-bezier(0.2, 0.7, 0.2, 1)`; `--motion-quick` 160 ms, `--motion-peek` 220 ms, `--motion-enter` 600 ms, `--motion-draw` 700 ms, `--motion-record` 900 ms and `--motion-shift` 0.5 rem. Microinteractions use `ease-out`.
- Entrances: short, staggered and once, when the edition or the prelaunch view is created; state changes inside the view do not replay them. Short travel: 0.5 rem for text, 0.12 em for the folio, 0.15 em for the launch title lines and 0.75 rem for the sleeve. The title and the actions only move; supporting text also starts at 0.35 opacity. Nothing starts hidden, and the cover neither moves nor fades.
- Edition, in reading order (delay): folio (0), kicker and date (80 ms), masthead rule (120), title (140), artist (200), actions (260), album (320), rule (380), label (440) and note text (500). The vinyl leaves at 250 ms and arrives with the last line, around 1.15 s. The top double rule is not animated because it is already there while loading.
- Prelaunch: top rule, launch date and sleeve (0); the three title lines (80, 170 and 260 ms); slogan (360), bottom rule (380) and description (430). The vinyl rolls out at 250 ms.
- Loading, error, unpublished and history views have no entrances.
- Microinteractions: only on the Spotify actions and the history rows, 160–220 ms ease-out, the same on hover and keyboard focus. Color feedback takes 150 ms. Hover is limited to devices whose pointer supports it: on touch, rows stay at rest.
- Spotify actions: on links that open Spotify the arrow shifts 2 px diagonally; on «Escuchar acá» the icon grows to 1.15. Pressing moves the control down 1 px.
- History: the 2.3 rem vinyl peeks 0.2 rem from behind the thumbnail; on hover and focus it comes out to 0.45 rem, short of the text, and turns 120° (600 ms). The chevron advances 3 px. The day does not move and the row keeps its size. On dark the record gets a 1 px ring in `night-rule` so it reads against the background.
- Edition rotation: the vinyl slides fully out and spins at 33⅓ rpm (1.8 s per turn) only while the track player reports playback. Pausing keeps the angle.
- "Playing" requires a `playback_update` from that song's embed, with origin `https://open.spotify.com` and sent by its own iframe, not paused, not buffering and with the position before the end. When in doubt the record stays still: 2.5 s without messages (the embed reports about once per second), hidden tab, closed or failed player, edition change or leaving the view. Messages are only read; no command is sent to the player. Playlists move no record.
- Reduced motion (`prefers-reduced-motion: reduce`): no entrances, rotation or movement; state changes are instant and equally clear. The edition and prelaunch records stay still at their resting position.
- Performance and stability: text and cover are visible from first paint, no layout-affecting properties are animated, no content shift or overflow (the spinning record is clipped to a circle), no scroll-driven effects, glow, parallax or shimmer. Skeletons are static.
- The Spotify player is never animated, recolored, cropped or overlaid.
- Spotify attribution: the official full logo, unaltered and monochrome (black on light, white on dark), 5.5 rem wide (over 70 px) with half the icon's height as clear space. It sits under the album on Today and the detail view and under the History list, never over artwork and never on the prelaunch screen, and has no link: «Escuchar en Spotify» is the link. Artwork is never cropped, overlaid or animated; its 1 px outline sits outside the image.
- On mobile (below 36 rem) the player opens between the actions and the cover and pushes it down about 190 px: on short screens the record can fall out of view. This is an accepted limitation so as not to move the player or the composition.

## Angular and Tailwind

Keep the existing Angular routes, standalone OnPush components, signals and RxJS cancellation. Centralize CSS primitives and semantic custom properties globally. Map semantic properties via Tailwind 4 `@theme inline` and the shared archive breakpoint via `@theme`. Keep the edition's 36/46/69 rem composition in its layout utilities. Use complete literal class names and restrict source discovery to production templates and TypeScript. Use `@tailwindcss/postcss` in a CSS entry, starting with theme and utilities, with the existing reset and no Preflight during parity. Shared identity styles live in `tailwind.css`: the `edition-accent` and `edition-line` tokens and the `edition-rule`, `edition-caps`, `edition-folio`, `edition-art` and `edition-jacket` utilities. Encapsulate special composition and artwork behavior where native layout utilities benefit less. [Angular Tailwind guide](https://angular.dev/guide/tailwind) · [Tailwind theme variables](https://tailwindcss.com/docs/theme#referencing-other-variables)
