import config from '../deploy/production.json';
import { coverResponse, createCoverResolver } from './covers.mjs';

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

/**
 * The edition as the public API returns it for `timeZone`. The API applies the editorial cut-off;
 * this only checks the shape and the date of the returned object. `missing` is the API's 404,
 * `failed` anything else that is not a usable edition.
 */
async function findEdition(date, timeZone) {
  try {
    const response = await fetch(
      `${apiBaseUrl.replace(/\/$/, '')}/tracks/${date}?timezone=${encodeURIComponent(timeZone)}`,
      {
        headers: { Accept: 'application/json' },
        redirect: 'manual',
        cache: 'no-store',
        signal: AbortSignal.timeout(1500),
      },
    );
    if (response.status === 404) return { status: 'missing' };
    if (!response.ok) return { status: 'failed' };
    const { data } = await response.json();
    if (
      data?.date !== date ||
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

async function publishedTrack(date) {
  // UTC fija la misma visibilidad pública para todos los lectores de tarjetas.
  const edition = await findEdition(date, 'UTC');
  return edition.status === 'found' &&
    typeof edition.track.spotifyTrackId === 'string' &&
    spotifyId.test(edition.track.spotifyTrackId)
    ? edition.track
    : null;
}

// Las tarjetas sociales usan siempre arte propio de Daywave, nunca la portada de Spotify.
const socialCard = `${siteUrl}/social-card.png`;

let covers;
function coverResolver() {
  // Pacific/Kiritimati (UTC+14) es la zona en la que la API publica primero cada fecha: la portada
  // existe desde que la edición puede verse en algún lugar, y nunca antes.
  covers ??= createCoverResolver({
    findEdition: (date) => findEdition(date, 'Pacific/Kiritimati'),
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
    privacy: 'Política de privacidad · Daywave',
    terms: 'Términos de uso · Daywave',
    note: (track) => track.description,
    cardAlt: 'Daywave. Una canción compartida cada día.',
  },
  en: {
    lang: 'en',
    locale: 'en_US',
    site: 'Daywave · One song shared every day',
    description: 'Daywave shares one song every day, with a short note to hear it in a new way.',
    history: 'History · Daywave',
    edition: 'Song of the day · Daywave',
    privacy: 'Privacy policy · Daywave',
    terms: 'Terms of use · Daywave',
    note: (track) => track.descriptionEn,
    cardAlt: 'Daywave. One song shared every day.',
  },
};

const legalPages = {
  privacidad: { language: 'es', pair: 'privacy', kind: 'privacy' },
  privacy: { language: 'en', pair: 'privacidad', kind: 'privacy' },
  terminos: { language: 'es', pair: 'terms', kind: 'terms' },
  terms: { language: 'en', pair: 'terminos', kind: 'terms' },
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
  else return null;
  const rest = segments.length ? `/${segments.join('/')}` : '';
  return {
    kind,
    language,
    date: kind === 'edition' ? date : undefined,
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
    const image = socialCard;
    const imageAlt = copy[card.language].cardAlt;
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
      ['name', 'twitter:player', `${siteUrl}/player/${track.date}`],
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

function playerPage(track, method) {
  const title = escapeHtml(`${track.title} by ${track.artist}`);
  const src = `https://open.spotify.com/embed/track/${track.spotifyTrackId}?utm_source=generator`;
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
      'Cache-Control': briefCache,
      'Content-Type': 'text/html; charset=utf-8',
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
      const date = /^\/covers\/([^/]+)$/.exec(pathname)?.[1];
      return coverResponse(await coverResolver().resolve(date, env), method);
    }

    if (pathname === '/player' || pathname.startsWith('/player/')) {
      const date = /^\/player\/([^/]+)\/?$/.exec(pathname)?.[1];
      const track = isCalendarDate(date) ? await publishedTrack(date) : null;
      return track ? playerPage(track, method) : notFound(method);
    }

    // Lo que no resuelven los assets conserva el fallback de Angular para rutas sin extensión.
    if (/\.[^/]*$/.test(pathname)) return notFound(method);
    const asset = env.ASSETS.fetch(new URL('/', request.url), { method });
    const page = sitePage(pathname);
    if (!page) return asset;
    const [html, track] = await Promise.all([
      asset,
      page.date ? publishedTrack(page.date) : Promise.resolve(null),
    ]);
    return localizedPage(html, page, track, method);
  },
};
