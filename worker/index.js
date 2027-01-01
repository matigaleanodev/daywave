import config from '../deploy/production.json';
import { coverResponse, createCoverResolver, extraIdPattern } from './covers.mjs';

const { apiBaseUrl, siteUrl } = config;

const securityHeaders = {
  'Content-Security-Policy': "frame-ancestors 'none'",
  'Strict-Transport-Security': 'max-age=31536000',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};

const playerCsp = [
  "default-src 'none'",
  "style-src 'unsafe-inline'",
  'frame-src https://open.spotify.com',
  "base-uri 'none'",
  "form-action 'none'",
  'frame-ancestors https://x.com https://*.x.com https://twitter.com https://*.twitter.com',
].join('; ');

const briefCache = 'public, max-age=60';
const spotifyId = /^[A-Za-z0-9]{22}$/;
// Página propia cuando Spotify no responde: sin scripts, sin enmarcado y sin caché.
const pageCsp = [
  "default-src 'none'",
  "style-src 'unsafe-inline'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');
const escapeHtml = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char],
  );

function isCalendarDate(date) {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(date ?? '') &&
    Number.isFinite(Date.parse(date)) &&
    new Date(date).toISOString().slice(0, 10) === date
  );
}

function notFound(method) {
  return new Response(method === 'HEAD' ? null : 'Not found', {
    status: 404,
    headers: {
      ...securityHeaders,
      'Cache-Control': 'no-store',
      'Content-Type': 'text/plain; charset=utf-8',
    },
  });
}

const isExtraId = (id) => typeof id === 'string' && extraIdPattern.test(id);
const api = apiBaseUrl.replace(/\/$/, '');

/**
 * The edition as the public API returns it for `timeZone`. The API applies the editorial cut-off;
 * this only checks the shape and the date of the returned object. `missing` is the API's 404,
 * `failed` anything else that is not a usable edition.
 */
function findEdition(date, timeZone) {
  return findPublic(`${api}/tracks/${date}?timezone=${encodeURIComponent(timeZone)}`, date);
}

/**
 * A special edition as the public API returns it. Its visibility comes from an absolute instant
 * the API compares with its own clock, so no time zone is sent. The returned edition must be the
 * one asked for: same date and same identifier.
 */
function findExtra(date, id) {
  return findPublic(`${api}/extras/${date}/${encodeURIComponent(id)}`, date, id);
}

async function findPublic(url, date, id) {
  try {
    const response = await fetch(url, {
      headers: { Accept: 'application/json' },
      redirect: 'manual',
      cache: 'no-store',
      signal: AbortSignal.timeout(1500),
    });
    if (response.status === 404) return { status: 'missing' };
    if (!response.ok) return { status: 'failed' };
    const { data } = await response.json();
    if (
      data?.date !== date ||
      (id !== undefined && data.id !== id) ||
      ![data.title, data.artist, data.album].every(
        (value) => typeof value === 'string' && value.trim(),
      ) ||
      !Number.isInteger(data.releaseYear)
    ) {
      return { status: 'failed' };
    }
    return { status: 'found', track: data };
  } catch {
    return { status: 'failed' };
  }
}

/** The edition's own page, below the language prefix. */
const editionPath = (date, extraId) =>
  extraId === undefined ? `/tracks/${date}` : `/extras/${date}/${extraId}`;

/**
 * A track ID only when it has Spotify's shape and, if a link comes with it, the link is exactly
 * `https://open.spotify.com/track/<id>`. Anything else is not used for an iframe or a redirect.
 */
function playbackTrackId(data, requireUrl = true) {
  const id = data?.spotifyTrackId;
  if (typeof id !== 'string' || !spotifyId.test(id)) return null;
  const link = data.spotifyUrl;
  if (link === undefined && !requireUrl) return id;
  if (typeof link !== 'string' || !URL.canParse(link)) return null;
  const url = new URL(link);
  return url.protocol === 'https:' &&
    url.host === 'open.spotify.com' &&
    !url.username &&
    !url.password &&
    url.pathname === `/track/${id}`
    ? id
    : null;
}

async function errorCode(response) {
  try {
    const code = (await response.json())?.error?.code;
    return typeof code === 'string' ? code : null;
  } catch {
    return null;
  }
}

/**
 * The playback of a visible edition, resolved by the API at this moment (`/tracks/:date/spotify`,
 * `/extras/:date/:id/spotify`). The request and its answer are never cached: the ID only lives in
 * this request. `legacy` is an API that does not offer the route yet.
 */
async function findPlayback(date, timeZone, extraId) {
  const url =
    extraId === undefined
      ? `${api}/tracks/${date}/spotify?timezone=${encodeURIComponent(timeZone)}`
      : `${api}/extras/${date}/${encodeURIComponent(extraId)}/spotify`;
  let response;
  try {
    response = await fetch(url, {
      headers: { Accept: 'application/json' },
      redirect: 'manual',
      cache: 'no-store',
      // La API corta su resolución a los 6 s: el Worker espera un poco más para no cortar antes.
      signal: AbortSignal.timeout(7000),
    });
  } catch {
    return { status: 'failed' };
  }
  if (response.status === 200) {
    const body = await response.json().catch(() => null);
    const trackId = playbackTrackId(body?.data);
    return trackId ? { status: 'found', trackId } : { status: 'failed' };
  }
  const code = await errorCode(response);
  if (response.status === 404 && (code === 'TRACK_NOT_FOUND' || code === 'EXTRA_NOT_FOUND')) {
    return { status: 'missing' };
  }
  if (response.status === 503 && code === 'PLAYBACK_UNAVAILABLE') return { status: 'unavailable' };
  // A route the API does not declare yet (API Gateway's 404 or its own ROUTE_NOT_FOUND).
  if (response.status === 404) return { status: 'legacy' };
  return { status: 'failed' };
}

/** An older API still sends the ID inside the edition: used as it comes, never stored. */
function legacyPlayback(edition) {
  if (edition.status !== 'found') return edition;
  const trackId = playbackTrackId(edition.track, false);
  return trackId ? { status: 'found', trackId } : { status: 'unavailable' };
}

/** Playback of the edition through the new route, or through the edition of an older API. */
async function resolvePlayback(date, timeZone, extraId) {
  const playback = await findPlayback(date, timeZone, extraId);
  if (playback.status !== 'legacy') return playback;
  return legacyPlayback(
    await (extraId === undefined ? findEdition(date, timeZone) : findExtra(date, extraId)),
  );
}

/**
 * The edition for its page and its Player Card. Only editorial data: the card's player resolves
 * its track when it is requested, so a page never asks Spotify for anything.
 */
async function publishedTrack(date, extraId) {
  // UTC fija la misma visibilidad pública para todos los lectores de tarjetas; una edición
  // extraordinaria no depende de ninguna zona horaria.
  const edition = await (extraId === undefined
    ? findEdition(date, 'UTC')
    : findExtra(date, extraId));
  return edition.status === 'found' ? edition.track : null;
}

/** The edition and its playback, for `/player`: both visible with the same UTC rule. */
async function playerEdition(date, extraId) {
  const [edition, playback] = await Promise.all([
    extraId === undefined ? findEdition(date, 'UTC') : findExtra(date, extraId),
    findPlayback(date, 'UTC', extraId),
  ]);
  if (edition.status !== 'found') return { status: edition.status };
  const resolved = playback.status === 'legacy' ? legacyPlayback(edition) : playback;
  return resolved.status === 'found'
    ? { status: 'found', track: edition.track, trackId: resolved.trackId }
    : { status: 'unavailable' };
}

// Las tarjetas sociales nunca usan la portada de Spotify: llevan la tapa del disco de Cover Art
// Archive (`/art/...`) y, si no la hay, el arte propio de Daywave.
const socialCard = `${siteUrl}/social-card.png`;
const coverArtOrigin = 'https://coverartarchive.org';
const mbidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const artCache = 'public, max-age=86400';
const maxArtBytes = 2 * 1024 * 1024;

/** `/art/...` de una edición: la imagen de su tarjeta. */
const artPath = (date, extraId) =>
  extraId === undefined ? `/art/${date}` : `/art/extras/${date}/${extraId}`;

/**
 * El `release group` de MusicBrainz del disco de una edición visible en UTC, como la tarjeta
 * (`/tracks/:date/cover-art`, `/extras/:date/:id/cover-art`). Cualquier otra respuesta: sin tapa.
 */
async function findCoverArt(date, extraId) {
  const url =
    extraId === undefined
      ? `${api}/tracks/${date}/cover-art?timezone=UTC`
      : `${api}/extras/${date}/${encodeURIComponent(extraId)}/cover-art`;
  try {
    const response = await fetch(url, {
      headers: { Accept: 'application/json' },
      redirect: 'manual',
      cache: 'no-store',
      signal: AbortSignal.timeout(1500),
    });
    if (response.status !== 200) return null;
    const mbid = (await response.json())?.data?.releaseGroupMbid;
    return typeof mbid === 'string' && mbidPattern.test(mbid) ? mbid : null;
  } catch {
    return null;
  }
}

/** La tapa frontal de 500 px del disco en Cover Art Archive, solo si es JPEG o PNG. */
async function fetchCoverImage(mbid) {
  try {
    const response = await fetch(`${coverArtOrigin}/release-group/${mbid}/front-500`, {
      redirect: 'follow',
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return null;
    const type = response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase();
    if (type !== 'image/jpeg' && type !== 'image/png') return null;
    const bytes = await response.arrayBuffer();
    if (!bytes.byteLength || bytes.byteLength > maxArtBytes) return null;
    return { bytes, type };
  } catch {
    return null;
  }
}

/**
 * `/art/...`: la tapa del disco servida desde el propio dominio, con caché de un día por edición.
 * Sin tapa (edición no visible, disco sin confirmar o sin imagen) redirige a la tarjeta genérica.
 */
async function artResponse(date, extraId, method) {
  const cache = globalThis.caches?.default;
  const key = new Request(`${siteUrl}${artPath(date, extraId)}`);
  const hit = await cache?.match(key);
  if (hit) return method === 'HEAD' ? new Response(null, hit) : hit;
  const mbid = await findCoverArt(date, extraId);
  const image = mbid && (await fetchCoverImage(mbid));
  if (!image) {
    return new Response(null, {
      status: 302,
      headers: {
        ...securityHeaders,
        Location: socialCard,
        'Cache-Control': 'public, max-age=300',
        'X-Robots-Tag': 'noindex',
      },
    });
  }
  const response = new Response(image.bytes, {
    headers: {
      ...securityHeaders,
      'Content-Type': image.type,
      'Cache-Control': artCache,
      'X-Robots-Tag': 'noindex',
    },
  });
  await cache?.put(key, response.clone());
  return method === 'HEAD' ? new Response(null, response) : response;
}

let covers;
function coverResolver() {
  // Pacific/Kiritimati (UTC+14) es la zona en la que la API publica primero cada fecha: la portada
  // existe desde que la edición puede verse en algún lugar, y nunca antes.
  covers ??= createCoverResolver({
    // `/covers/:date` solo consulta la edición diaria: nunca resuelve una extraordinaria del día.
    // El ID llega resuelto por la API en este momento y el resolvedor no lo guarda.
    // Visibilidad con el endpoint editorial (no consulta Spotify); la pista se resuelve solo si
    // la portada no está en caché.
    findEdition: async (date, extraId) => {
      const zone = 'Pacific/Kiritimati';
      const edition = await (extraId === undefined
        ? findEdition(date, zone)
        : findExtra(date, extraId));
      if (edition.status !== 'found') return edition;
      const legacyId = playbackTrackId(edition.track, false);
      if (legacyId) return { status: 'found', track: { spotifyTrackId: legacyId } };
      return {
        status: 'found',
        trackId: async () => {
          const playback = await findPlayback(date, zone, extraId);
          return playback.status === 'found' ? playback.trackId : null;
        },
      };
    },
    cache: globalThis.caches?.default,
    cacheBase: siteUrl,
    log: (entry) => console.log(JSON.stringify(entry)),
  });
  return covers;
}

const copy = {
  es: {
    lang: 'es-AR',
    locale: 'es_AR',
    site: 'Daywave · Una canción compartida cada día',
    description:
      'Daywave comparte una canción cada día, con una nota breve para escucharla de otra manera.',
    history: 'Historial · Daywave',
    edition: 'Selección del día · Daywave',
    extra: 'Edición extraordinaria · Daywave',
    privacy: 'Política de privacidad · Daywave',
    terms: 'Términos de uso · Daywave',
    spotify: 'Datos de Spotify · Daywave',
    note: (track) => track.description,
    cardAlt: 'Daywave. Una canción compartida cada día.',
    coverAlt: (track) => `Tapa del disco ${track.album}, de ${track.artist}`,
  },
  en: {
    lang: 'en',
    locale: 'en_US',
    site: 'Daywave · One song shared every day',
    description: 'Daywave shares one song every day, with a short note to hear it in a new way.',
    history: 'History · Daywave',
    edition: 'Song of the day · Daywave',
    extra: 'Special edition · Daywave',
    privacy: 'Privacy policy · Daywave',
    terms: 'Terms of use · Daywave',
    spotify: 'Spotify data · Daywave',
    note: (track) => track.descriptionEn,
    cardAlt: 'Daywave. One song shared every day.',
    coverAlt: (track) => `Cover of ${track.album} by ${track.artist}`,
  },
};

const legalPages = {
  privacidad: { language: 'es', pair: 'privacy', kind: 'privacy' },
  privacy: { language: 'en', pair: 'privacidad', kind: 'privacy' },
  terminos: { language: 'es', pair: 'terms', kind: 'terms' },
  terms: { language: 'en', pair: 'terminos', kind: 'terms' },
  'datos-de-spotify': { language: 'es', pair: 'spotify-data', kind: 'spotify' },
  'spotify-data': { language: 'en', pair: 'datos-de-spotify', kind: 'spotify' },
};

/**
 * Pages with metadata of their own. `/es/...` and `/en/...` fix the language; the same path without
 * a prefix is the `x-default` the application resolves in the browser.
 */
function sitePage(pathname) {
  const segments = pathname.split('/').filter(Boolean);
  const legal =
    segments.length === 1 && Object.hasOwn(legalPages, segments[0])
      ? legalPages[segments[0]]
      : undefined;
  if (legal) {
    const { language, pair, kind } = legal;
    return {
      kind,
      language,
      path: `/${segments[0]}`,
      alternates: { [language]: `/${segments[0]}`, [language === 'es' ? 'en' : 'es']: `/${pair}` },
    };
  }
  const language = segments[0] === 'es' || segments[0] === 'en' ? segments.shift() : null;
  const [first, date, ...extra] = segments;
  let kind;
  if (!first) kind = 'home';
  else if (first === 'history' && !date) kind = 'history';
  else if (first === 'tracks' && isCalendarDate(date) && !extra.length) kind = 'edition';
  else if (first === 'extras' && isCalendarDate(date) && extra.length === 1 && isExtraId(extra[0]))
    kind = 'extra';
  else return null;
  const rest = segments.length ? `/${segments.join('/')}` : '';
  return {
    kind,
    language,
    date: kind === 'edition' || kind === 'extra' ? date : undefined,
    extraId: kind === 'extra' ? extra[0] : undefined,
    path: language ? `/${language}${rest}` : rest || '/',
    alternates: { es: `/es${rest}`, en: `/en${rest}`, 'x-default': rest || '/' },
  };
}

function cardFor(page, track) {
  if (!track) return null;
  // Sin prefijo se conserva la tarjeta en inglés que comparten las publicaciones de X.
  const language = page.language ?? 'en';
  const note = copy[language].note(track);
  return typeof note === 'string' && note.trim() ? { language, note } : null;
}

function localizedPage(asset, page, track, method) {
  if (!asset.ok) return asset;
  const card = cardFor(page, track);
  const headers = new Headers(asset.headers);
  // Los validadores del index.html original no describen el HTML reescrito.
  for (const header of ['ETag', 'Last-Modified', 'Content-Length']) headers.delete(header);
  if (card) headers.set('Cache-Control', briefCache);
  const response = new Response(asset.body, { status: asset.status, headers });
  if (method === 'HEAD') return response;

  const language = card?.language ?? page.language;
  const text = language ? copy[language] : null;
  const url = `${siteUrl}${page.path === '/' ? '/' : page.path}`;
  const tags = [];
  if (text) {
    const title = page.kind === 'home' ? text.site : text[page.kind];
    tags.push(
      ['property', 'og:locale', text.locale],
      ['property', 'og:locale:alternate', copy[language === 'es' ? 'en' : 'es'].locale],
      ['property', 'og:url', url],
      ['property', 'og:title', title],
      ['property', 'og:description', text.description],
      ['name', 'twitter:title', title],
      ['name', 'twitter:description', text.description],
    );
  }
  if (card) {
    const title = `${track.title} · ${track.artist} (${track.releaseYear})`;
    const image = `${siteUrl}${artPath(track.date, page.extraId)}`;
    const imageAlt = copy[card.language].coverAlt(track);
    tags.push(
      ['property', 'og:type', 'music.song'],
      ['property', 'og:title', title],
      ['property', 'og:description', card.note],
      ['property', 'og:image', image],
      ['property', 'og:image:alt', imageAlt],
      ['name', 'twitter:card', 'player'],
      ['name', 'twitter:site', '@daywave365'],
      ['name', 'twitter:title', title],
      ['name', 'twitter:description', card.note],
      ['name', 'twitter:image', image],
      ['name', 'twitter:image:alt', imageAlt],
      [
        'name',
        'twitter:player',
        `${siteUrl}/player/${page.extraId ? `extras/${track.date}/${page.extraId}` : track.date}`,
      ],
      ['name', 'twitter:player:width', '1280'],
      ['name', 'twitter:player:height', '800'],
    );
  }
  const unique = new Map(tags.map(([attribute, key, value]) => [key, [attribute, key, value]]));
  const links = [
    `<link rel="canonical" href="${escapeHtml(url)}">`,
    ...Object.entries(page.alternates).map(
      ([hreflang, path]) =>
        `<link rel="alternate" hreflang="${hreflang}" href="${escapeHtml(siteUrl + path)}">`,
    ),
  ];
  const markup =
    [...unique.values()]
      .map(
        ([attribute, key, value]) => `<meta ${attribute}="${key}" content="${escapeHtml(value)}">`,
      )
      .join('') + links.join('');
  const oldTags = [
    ...[...unique.values()].map(([attribute, key]) => `meta[${attribute}="${key}"]`),
    // Tipo y medidas de la tarjeta genérica: no describen la tapa del disco.
    ...(card
      ? [
          'meta[property="og:image:type"]',
          'meta[property="og:image:width"]',
          'meta[property="og:image:height"]',
        ]
      : []),
    'link[rel="canonical"]',
    'link[rel="alternate"][hreflang]',
  ];
  const rewriter = new HTMLRewriter();
  for (const selector of oldTags) rewriter.on(selector, { element: (tag) => tag.remove() });
  if (text) {
    const title = page.kind === 'home' ? text.site : text[page.kind];
    if (page.language) {
      rewriter.on('html', { element: (html) => html.setAttribute('lang', text.lang) });
      rewriter.on('title', { element: (element) => element.setInnerContent(title) });
      rewriter.on('meta[name="description"]', {
        element: (element) => element.setAttribute('content', text.description),
      });
    }
  }
  return rewriter
    .on('head', { element: (head) => head.append(markup, { html: true }) })
    .transform(response);
}

function playerPage(track, trackId, method) {
  const title = escapeHtml(`${track.title} by ${track.artist}`);
  const src = `https://open.spotify.com/embed/track/${trackId}?utm_source=generator`;
  const body = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title} · Daywave player</title>
  <style>html,body{margin:0;height:100%;overflow:hidden;background:transparent}iframe{display:block;border:0;width:100%;height:100%}</style>
</head>
<body>
  <iframe title="Spotify: ${title}" src="${src}" allow="clipboard-write; encrypted-media; fullscreen; picture-in-picture" loading="lazy"></iframe>
</body>
</html>`;
  return new Response(method === 'HEAD' ? null : body, {
    headers: {
      ...securityHeaders,
      'Content-Security-Policy': playerCsp,
      // Carries the track ID: never kept by the CDN or a browser cache.
      'Cache-Control': 'no-store',
      'Content-Type': 'text/html; charset=utf-8',
      'X-Robots-Tag': 'noindex, nofollow',
    },
  });
}

/**
 * Daywave's own answer when Spotify does not resolve the edition right now: no provider detail,
 * a way back to the edition and another try. Both languages, since the route has none.
 */
function unavailablePage(date, extraId, method, path) {
  const edition = escapeHtml(siteUrl + editionPath(date, extraId));
  const again = escapeHtml(siteUrl + path);
  const body = `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex, nofollow">
  <title>Spotify no está disponible ahora · Daywave</title>
  <style>body{margin:0 auto;max-width:36rem;padding:2rem 1.25rem;font:1rem/1.5 system-ui,sans-serif;color:#192a42;background:#f3e8d5}a{color:inherit}</style>
</head>
<body>
  <h1>Spotify no está disponible ahora</h1>
  <p>La edición sigue en Daywave. <a href="${edition}">Volver a la edición</a> · <a href="${again}">Probar de nuevo</a></p>
  <div lang="en">
    <h2>Spotify isn't available right now</h2>
    <p>The edition is still on Daywave. <a href="${edition}">Back to the edition</a> · <a href="${again}">Try again</a></p>
  </div>
</body>
</html>`;
  return new Response(method === 'HEAD' ? null : body, {
    status: 503,
    headers: {
      ...securityHeaders,
      'Content-Security-Policy': pageCsp,
      'Cache-Control': 'no-store',
      'Content-Type': 'text/html; charset=utf-8',
      'Retry-After': '60',
      'X-Robots-Tag': 'noindex, nofollow',
    },
  });
}

/** `/listen/...`: sends the visitor to the edition on Spotify, resolved at that moment. */
function listenRedirect(trackId) {
  return new Response(null, {
    status: 302,
    headers: {
      ...securityHeaders,
      Location: `https://open.spotify.com/track/${trackId}`,
      'Cache-Control': 'no-store',
      'X-Robots-Tag': 'noindex, nofollow',
    },
  });
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    const { method } = request;
    if (method !== 'GET' && method !== 'HEAD') return notFound(method);

    if (pathname === '/covers' || pathname.startsWith('/covers/')) {
      const special = /^\/covers\/extras\/([^/]+)\/([^/]+)$/.exec(pathname);
      if (special) {
        const [, date, id] = special;
        return coverResponse(await coverResolver().resolve(date, env, id), method);
      }
      const date = /^\/covers\/([^/]+)$/.exec(pathname)?.[1];
      return coverResponse(await coverResolver().resolve(date, env), method);
    }

    if (pathname === '/art' || pathname.startsWith('/art/')) {
      const special = /^\/art\/extras\/([^/]+)\/([^/]+)$/.exec(pathname);
      const date = special?.[1] ?? /^\/art\/([^/]+)$/.exec(pathname)?.[1];
      const id = special?.[2];
      if (!isCalendarDate(date) || (id !== undefined && !isExtraId(id))) return notFound(method);
      return artResponse(date, id, method);
    }

    if (pathname === '/player' || pathname.startsWith('/player/')) {
      const special = /^\/player\/extras\/([^/]+)\/([^/]+)\/?$/.exec(pathname);
      const date = special?.[1] ?? /^\/player\/([^/]+)\/?$/.exec(pathname)?.[1];
      const id = special?.[2];
      if (!isCalendarDate(date) || (id !== undefined && !isExtraId(id))) return notFound(method);
      const player = await playerEdition(date, id);
      if (player.status === 'found') return playerPage(player.track, player.trackId, method);
      if (player.status === 'missing') return notFound(method);
      return unavailablePage(date, id, method, pathname);
    }

    if (pathname === '/listen' || pathname.startsWith('/listen/')) {
      const special = /^\/listen\/extras\/([^/]+)\/([^/]+)$/.exec(pathname);
      const date = special?.[1] ?? /^\/listen\/tracks\/([^/]+)$/.exec(pathname)?.[1];
      const id = special?.[2];
      if (!isCalendarDate(date) || (id !== undefined && !isExtraId(id))) return notFound(method);
      // Same rule as covers: the edition is public somewhere in the world.
      const playback = await resolvePlayback(date, 'Pacific/Kiritimati', id);
      if (playback.status === 'found') return listenRedirect(playback.trackId);
      if (playback.status === 'missing') return notFound(method);
      return unavailablePage(date, id, method, pathname);
    }

    // Lo que no resuelven los assets conserva el fallback de Angular para rutas sin extensión.
    if (/\.[^/]*$/.test(pathname)) return notFound(method);
    const asset = env.ASSETS.fetch(new URL('/', request.url), { method });
    const page = sitePage(pathname);
    if (!page) return asset;
    const [html, track] = await Promise.all([
      asset,
      page.date ? publishedTrack(page.date, page.extraId) : Promise.resolve(null),
    ]);
    return localizedPage(html, page, track, method);
  },
};
