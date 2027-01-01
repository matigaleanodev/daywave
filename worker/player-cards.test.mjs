import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { after, afterEach, before, test } from 'node:test';
import { JSDOM } from 'jsdom';
import { convertV4MiniflareOptions, Miniflare } from 'miniflare';
import config from '../deploy/production.json' with { type: 'json' };

const site = config.siteUrl;
const date = '2027-01-05';
const track = {
  date,
  title: 'Song & <Test>',
  artist: 'Artist',
  album: 'Album "Name"',
  releaseYear: 1994,
  description: 'Esta nota en español se muestra en la aplicación.',
  descriptionEn: 'We picked it for the words "stay" and <return>.',
};
// Synthetic only: the current API sends no Spotify data with the edition.
const trackId = 'x'.repeat(21) + '1';
const spotifyUrl = `https://open.spotify.com/track/${trackId}`;
const legacyTrack = { ...track, spotifyTrackId: trackId, spotifyUrl };
const headers = {
  'Content-Type': 'text/html; charset=utf-8',
  'Content-Security-Policy': "frame-ancestors 'none'",
  'Cache-Control': 'public, max-age=0, must-revalidate',
  ETag: '"generic"',
};
const upstream = new Map();
let mf;

before(async () => {
  const [worker, covers, template] = await Promise.all([
    readFile(new URL('./index.js', import.meta.url), 'utf8'),
    readFile(new URL('./covers.mjs', import.meta.url), 'utf8'),
    readFile(new URL('../src/index.html', import.meta.url), 'utf8'),
  ]);
  mf = new Miniflare(
    convertV4MiniflareOptions({
      compatibilityDate: '2026-11-01',
      cf: false,
      modules: [
        { type: 'ESModule', path: 'worker/index.js', contents: worker },
        { type: 'ESModule', path: 'worker/covers.mjs', contents: covers },
        {
          type: 'ESModule',
          path: 'deploy/production.json',
          contents: `export default ${JSON.stringify(config)};`,
        },
      ],
      outboundService: (request) => {
        const response = upstream.get(request.url);
        if (!response || request.method !== 'GET') return new Response(null, { status: 500 });
        upstream.delete(request.url);
        return response;
      },
      serviceBindings: {
        ASSETS: (request) => new Response(request.method === 'HEAD' ? null : template, { headers }),
      },
    }),
  );
});
after(async () => {
  await mf?.dispose();
});
afterEach(() => {
  const pending = [...upstream.keys()];
  upstream.clear();
  assert.deepEqual(pending, []);
});

function mockTrack(date, status, body) {
  upstream.set(`${config.apiBaseUrl}/tracks/${date}?timezone=UTC`, Response.json(body, { status }));
}

function mockPlayback(date, status, body) {
  upstream.set(
    `${config.apiBaseUrl}/tracks/${date}/spotify?timezone=UTC`,
    Response.json(body, { status }),
  );
}
const playback = (id = trackId) => ({
  data: { spotifyTrackId: id, spotifyUrl: `https://open.spotify.com/track/${id}` },
});

const request = (path, init) => mf.dispatchFetch(site + path, init);

function links(document) {
  const entries = Array.from(document.querySelectorAll('link[rel="alternate"][hreflang]'), (l) => [
    l.getAttribute('hreflang'),
    l.getAttribute('href'),
  ]);
  const canonical = document.querySelectorAll('link[rel="canonical"]');
  assert.ok(canonical.length <= 1);
  return {
    ...(canonical[0] && { canonical: canonical[0].getAttribute('href') }),
    ...Object.fromEntries(entries),
  };
}

function meta(document, key) {
  return document
    .querySelector(`meta[name="${key}"],meta[property="${key}"]`)
    ?.getAttribute('content');
}

test('renders an editorial Player Card on the Angular edition and preserves frame protection', async () => {
  mockTrack(date, 200, { data: track });
  const response = await request(`/tracks/${date}?timezone=Pacific%2FKiritimati`);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-security-policy'), "frame-ancestors 'none'");
  assert.equal(response.headers.get('cache-control'), 'public, max-age=60');
  assert.equal(response.headers.get('etag'), null);
  const { document } = new JSDOM(await response.text()).window;
  assert.equal(meta(document, 'twitter:card'), 'player');
  assert.equal(meta(document, 'twitter:title'), 'Song & <Test> · Artist (1994)');
  assert.equal(meta(document, 'twitter:description'), track.descriptionEn);
  assert.equal(meta(document, 'twitter:image'), `${site}/art/${date}`);
  assert.equal(meta(document, 'og:image'), `${site}/art/${date}`);
  assert.equal(meta(document, 'og:image:alt'), 'Cover of Album "Name" by Artist');
  // Las medidas de la tarjeta genérica no describen la tapa.
  assert.equal(meta(document, 'og:image:width'), undefined);
  assert.equal(meta(document, 'og:image:height'), undefined);
  assert.equal(meta(document, 'og:image:type'), undefined);
  assert.equal(meta(document, 'twitter:player'), `${site}/player/${date}`);
  assert.equal(meta(document, 'twitter:player:width'), '1280');
  assert.equal(meta(document, 'twitter:player:height'), '800');
  assert.equal(meta(document, 'og:url'), `${site}/tracks/${date}`);
  assert.equal(meta(document, 'og:locale'), 'en_US');
  assert.equal(document.querySelectorAll('meta[name="twitter:card"]').length, 1);
  assert.ok(document.querySelector('app-root'));
  assert.equal(document.querySelector('iframe'), null);
  assert.equal(document.documentElement.lang, 'es-AR');
  assert.deepEqual(links(document), {
    canonical: `${site}/tracks/${date}`,
    es: `${site}/es/tracks/${date}`,
    en: `${site}/en/tracks/${date}`,
    'x-default': `${site}/tracks/${date}`,
  });
});

test('serves the Spotify embed with frame permission limited to X and without autoplay', async () => {
  mockTrack(date, 200, { data: track });
  mockPlayback(date, 200, playback());
  const response = await request(`/player/${date}`);
  assert.equal(response.status, 200);
  // The page carries the track ID: no CDN or browser keeps it.
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const policy = response.headers.get('content-security-policy');
  assert.ok(policy.includes("default-src 'none'"));
  assert.ok(policy.includes('frame-src https://open.spotify.com'));
  assert.equal(
    policy.split('; ').find((part) => part.startsWith('frame-ancestors')),
    'frame-ancestors https://x.com https://*.x.com https://twitter.com https://*.twitter.com',
  );
  assert.equal(response.headers.get('x-frame-options'), null);
  const { document } = new JSDOM(await response.text()).window;
  const iframe = document.querySelector('iframe');
  assert.equal(iframe.src, `https://open.spotify.com/embed/track/${trackId}?utm_source=generator`);
  assert.equal(iframe.title, 'Spotify: Song & <Test> by Artist');
  assert.doesNotMatch(iframe.getAttribute('allow'), /autoplay/);
});

test('unpublished or missing editions never emit editorial fields, including in the player', async () => {
  const missing = '2099-01-05';
  for (const path of ['tracks', 'player']) {
    mockTrack(missing, 404, { data: { ...track, date: missing, title: 'Secret future edition' } });
    if (path === 'player') {
      mockPlayback(missing, 404, { error: { code: 'TRACK_NOT_FOUND', message: 'x' } });
    }
    const response = await request(`/${path}/${missing}`);
    assert.equal(response.status, path === 'tracks' ? 200 : 404);
    assert.equal(response.headers.get('content-security-policy'), "frame-ancestors 'none'");
    const body = await response.text();
    assert.doesNotMatch(body, /Secret future edition|twitter:player|open\.spotify\.com\/embed/);
    if (path === 'tracks') assert.match(body, /summary_large_image/);
  }
});

test('published editions without an English note keep generic metadata', async () => {
  mockTrack(date, 200, { data: { ...track, descriptionEn: undefined } });
  const response = await request(`/tracks/${date}`);
  assert.equal(response.headers.get('cache-control'), headers['Cache-Control']);
  const { document } = new JSDOM(await response.text()).window;
  assert.equal(meta(document, 'twitter:card'), 'summary_large_image');
  assert.equal(meta(document, 'twitter:player'), undefined);
  assert.notEqual(meta(document, 'twitter:description'), track.description);
});

test('upstream mismatched dates cannot substitute a different edition', async () => {
  mockTrack(date, 200, { data: { ...track, date: '2027-01-06' } });
  const response = await request(`/tracks/${date}`);
  assert.match(await response.text(), /summary_large_image/);
});

test('missing player routes do not fall through to Angular', async () => {
  const response = await request('/player/2027-02-30');
  assert.equal(response.status, 404);
  assert.equal(response.headers.get('content-security-policy'), "frame-ancestors 'none'");
});

test('HEAD keeps the same dynamic cache policy and omits the response body', async () => {
  for (const path of ['tracks', 'player']) {
    mockTrack(date, 200, { data: track });
    if (path === 'player') mockPlayback(date, 200, playback());
    const response = await request(`/${path}/${date}`, { method: 'HEAD' });
    assert.equal(response.status, 200);
    assert.equal(
      response.headers.get('cache-control'),
      path === 'player' ? 'no-store' : 'public, max-age=60',
    );
    assert.equal(await response.text(), '');
  }
});

test('social cards use the /art route, never the Spotify cover of an older API', async () => {
  for (const coverUrl of [
    'https://i.scdn.co/image/album',
    'https://user:password@invalid.example/image',
    undefined,
  ]) {
    mockTrack(date, 200, { data: { ...track, coverUrl } });
    const response = await request(`/tracks/${date}`);
    const html = await response.text();
    const { document } = new JSDOM(html).window;
    assert.equal(meta(document, 'twitter:card'), 'player');
    assert.equal(meta(document, 'twitter:image'), `${site}/art/${date}`);
    assert.equal(meta(document, 'og:image'), `${site}/art/${date}`);
    assert.doesNotMatch(html, /scdn\.co/);
  }
});

test('an upstream redirect does not supply metadata', async () => {
  upstream.set(
    `${config.apiBaseUrl}/tracks/${date}?timezone=UTC`,
    Response.redirect('https://invalid.example/another-edition'),
  );
  const response = await request(`/tracks/${date}`);
  assert.match(await response.text(), /summary_large_image/);
});

test('an invalid Spotify ID cannot escape the iframe URL', async () => {
  for (const data of [
    { spotifyTrackId: 'invalid/id', spotifyUrl: 'https://open.spotify.com/track/invalid/id' },
    {
      spotifyTrackId: trackId,
      spotifyUrl: `https://open.spotify.com.example.test/track/${trackId}`,
    },
    { spotifyTrackId: trackId, spotifyUrl: `http://open.spotify.com/track/${trackId}` },
    { spotifyTrackId: trackId, spotifyUrl: `https://open.spotify.com/album/${trackId}` },
  ]) {
    mockTrack(date, 200, { data: track });
    mockPlayback(date, 200, { data });
    const response = await request(`/player/${date}`);
    assert.equal(response.status, 503);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.doesNotMatch(await response.text(), /<iframe|open\.spotify\.com/);
  }
  // An older API that sends an invalid ID inside the edition is refused the same way.
  mockTrack(date, 200, { data: { ...legacyTrack, spotifyTrackId: 'invalid/id' } });
  mockPlayback(date, 404, { message: 'Not Found' });
  assert.equal((await request(`/player/${date}`)).status, 503);
});

test('the player of an older API reads the ID from the edition, without caching it', async () => {
  mockTrack(date, 200, { data: legacyTrack });
  mockPlayback(date, 404, { message: 'Not Found' });
  const response = await request(`/player/${date}`);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const iframe = new JSDOM(await response.text()).window.document.querySelector('iframe');
  assert.equal(iframe.src, `https://open.spotify.com/embed/track/${trackId}?utm_source=generator`);
});

test('a player Spotify cannot resolve now answers with a page of its own', async () => {
  mockTrack(date, 200, { data: track });
  mockPlayback(date, 503, { error: { code: 'PLAYBACK_UNAVAILABLE', message: 'Provider detail' } });
  const response = await request(`/player/${date}`);
  assert.equal(response.status, 503);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(
    response.headers.get('content-security-policy').includes("default-src 'none'"),
    true,
  );
  const body = await response.text();
  assert.doesNotMatch(body, /<iframe|Provider detail|<script/);
  assert.match(body, new RegExp(`href="${site}/tracks/${date}"`));
});

test('an edition page gets its Player Card without asking for Spotify data', async () => {
  mockTrack(date, 200, { data: track });
  const response = await request(`/en/tracks/${date}`);
  const { document } = new JSDOM(await response.text()).window;
  assert.equal(meta(document, 'twitter:card'), 'player');
  assert.equal(meta(document, 'twitter:player'), `${site}/player/${date}`);
});

test('an English edition address opens with an English card and English page metadata', async () => {
  mockTrack(date, 200, { data: track });
  const response = await request(`/en/tracks/${date}`);
  assert.equal(response.headers.get('cache-control'), 'public, max-age=60');
  const { document } = new JSDOM(await response.text()).window;
  assert.equal(document.documentElement.lang, 'en');
  assert.equal(document.title, 'Song of the day · Daywave');
  assert.equal(meta(document, 'og:url'), `${site}/en/tracks/${date}`);
  assert.equal(meta(document, 'og:locale'), 'en_US');
  assert.equal(meta(document, 'og:locale:alternate'), 'es_AR');
  assert.equal(meta(document, 'og:description'), track.descriptionEn);
  assert.equal(meta(document, 'twitter:card'), 'player');
  assert.equal(meta(document, 'og:image:alt'), 'Cover of Album "Name" by Artist');
  assert.equal(document.querySelectorAll('meta[property="og:title"]').length, 1);
  assert.deepEqual(links(document), {
    canonical: `${site}/en/tracks/${date}`,
    es: `${site}/es/tracks/${date}`,
    en: `${site}/en/tracks/${date}`,
    'x-default': `${site}/tracks/${date}`,
  });
});

test('a Spanish edition address opens with the Spanish note', async () => {
  mockTrack(date, 200, { data: track });
  const response = await request(`/es/tracks/${date}`);
  const { document } = new JSDOM(await response.text()).window;
  assert.equal(document.documentElement.lang, 'es-AR');
  assert.equal(document.title, 'Selección del día · Daywave');
  assert.equal(meta(document, 'og:locale'), 'es_AR');
  assert.equal(meta(document, 'og:url'), `${site}/es/tracks/${date}`);
  assert.equal(meta(document, 'og:description'), track.description);
  assert.equal(meta(document, 'twitter:description'), track.description);
  assert.equal(meta(document, 'og:image:alt'), 'Tapa del disco Album "Name", de Artist');
  assert.equal(links(document).canonical, `${site}/es/tracks/${date}`);
});

test('an edition without a note in the address language keeps generic metadata in that language', async () => {
  mockTrack(date, 200, { data: { ...track, description: undefined } });
  const response = await request(`/es/tracks/${date}`);
  assert.equal(response.headers.get('cache-control'), headers['Cache-Control']);
  const { document } = new JSDOM(await response.text()).window;
  assert.equal(meta(document, 'twitter:card'), 'summary_large_image');
  assert.equal(
    meta(document, 'og:description'),
    'Daywave comparte una canción cada día, con una nota breve para escucharla de otra manera.',
  );
  assert.doesNotMatch(document.head.innerHTML, /We picked it/);
});

test('future editions stay hidden in both languages', async () => {
  const future = '2099-01-05';
  for (const language of ['es', 'en']) {
    mockTrack(future, 404, { data: { ...track, date: future, title: 'Secret future edition' } });
    const response = await request(`/${language}/tracks/${future}`);
    assert.equal(response.status, 200);
    const body = await response.text();
    assert.doesNotMatch(body, /Secret future edition|twitter:player|We picked it|Esta nota/);
    assert.match(body, /summary_large_image/);
  }
});

test('each language has its own history, home and legal metadata without calling the API', async () => {
  const cases = [
    ['/en/history', 'en', 'History · Daywave', `${site}/en/history`, 'Daywave shares one song'],
    ['/es/history', 'es-AR', 'Historial · Daywave', `${site}/es/history`, 'Daywave comparte una'],
    ['/en', 'en', 'Daywave · One song shared every day', `${site}/en`, 'Daywave shares one song'],
    [
      '/es/',
      'es-AR',
      'Daywave · Una canción compartida cada día',
      `${site}/es`,
      'Daywave comparte',
    ],
    ['/privacy', 'en', 'Privacy policy · Daywave', `${site}/privacy`, 'Daywave shares one song'],
    ['/terminos', 'es-AR', 'Términos de uso · Daywave', `${site}/terminos`, 'Daywave comparte'],
    [
      '/datos-de-spotify',
      'es-AR',
      'Datos de Spotify · Daywave',
      `${site}/datos-de-spotify`,
      'Daywave comparte',
    ],
    ['/spotify-data', 'en', 'Spotify data · Daywave', `${site}/spotify-data`, 'Daywave shares one'],
  ];
  for (const [path, lang, title, canonical, description] of cases) {
    const response = await request(path);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('etag'), null);
    const { document } = new JSDOM(await response.text()).window;
    assert.equal(document.documentElement.lang, lang, path);
    assert.equal(document.title, title, path);
    assert.equal(meta(document, 'og:title'), title, path);
    assert.equal(meta(document, 'og:url'), canonical, path);
    assert.ok(meta(document, 'description').startsWith(description), path);
    assert.ok(meta(document, 'og:description').startsWith(description), path);
    assert.equal(links(document).canonical, canonical, path);
    assert.equal(meta(document, 'twitter:card'), 'summary_large_image', path);
  }
  const { document } = new JSDOM(await (await request('/privacy')).text()).window;
  assert.deepEqual(links(document), {
    canonical: `${site}/privacy`,
    en: `${site}/privacy`,
    es: `${site}/privacidad`,
  });
  const spotify = new JSDOM(await (await request('/spotify-data')).text()).window.document;
  assert.deepEqual(links(spotify), {
    canonical: `${site}/spotify-data`,
    en: `${site}/spotify-data`,
    es: `${site}/datos-de-spotify`,
  });
});

test('addresses without a language keep the static page and declare their alternates', async () => {
  const response = await request('/history');
  const { document } = new JSDOM(await response.text()).window;
  assert.equal(document.documentElement.lang, 'es-AR');
  assert.equal(document.title, 'Daywave · Una canción compartida cada día');
  assert.deepEqual(links(document), {
    canonical: `${site}/history`,
    es: `${site}/es/history`,
    en: `${site}/en/history`,
    'x-default': `${site}/history`,
  });
});

test('unknown addresses, with or without a language, are left to the application', async () => {
  for (const path of ['/en/unknown', '/fr/history', '/es/tracks/2027-02-30', '/en/privacy']) {
    const response = await request(path);
    assert.equal(response.headers.get('etag'), '"generic"', path);
    const { document } = new JSDOM(await response.text()).window;
    assert.deepEqual(links(document), {}, path);
    assert.equal(document.documentElement.lang, 'es-AR', path);
  }
});

test('HEAD on a localized page keeps headers and omits the body', async () => {
  const response = await request('/en/history', { method: 'HEAD' });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-security-policy'), "frame-ancestors 'none'");
  assert.equal(await response.text(), '');
});

test('inherited object keys are not legal pages', async () => {
  for (const path of ['/constructor', '/toString', '/__proto__']) {
    const response = await request(path);
    const { document } = new JSDOM(await response.text()).window;
    assert.deepEqual(links(document), {}, path);
  }
});

const extraId = 'ext_concert00000';
const extra = { ...track, id: extraId, publishAt: `${date}T18:00:00.000Z` };
function mockExtra(day, status, body, id = extraId) {
  upstream.set(`${config.apiBaseUrl}/extras/${day}/${id}`, Response.json(body, { status }));
}

test('a special edition address gets its own card with its cover and its own player', async () => {
  mockExtra(date, 200, { data: extra });
  const response = await request(`/en/extras/${date}/${extraId}`);
  assert.equal(response.headers.get('cache-control'), 'public, max-age=60');
  const { document } = new JSDOM(await response.text()).window;
  assert.equal(document.title, 'Special edition · Daywave');
  assert.equal(meta(document, 'twitter:card'), 'player');
  assert.equal(meta(document, 'og:description'), track.descriptionEn);
  assert.equal(meta(document, 'og:image'), `${site}/art/extras/${date}/${extraId}`);
  assert.equal(meta(document, 'twitter:image'), `${site}/art/extras/${date}/${extraId}`);
  assert.equal(meta(document, 'twitter:player'), `${site}/player/extras/${date}/${extraId}`);
  assert.deepEqual(links(document), {
    canonical: `${site}/en/extras/${date}/${extraId}`,
    es: `${site}/es/extras/${date}/${extraId}`,
    en: `${site}/en/extras/${date}/${extraId}`,
    'x-default': `${site}/extras/${date}/${extraId}`,
  });

  mockExtra(date, 200, { data: extra });
  const spanish = new JSDOM(await (await request(`/es/extras/${date}/${extraId}`)).text()).window
    .document;
  assert.equal(spanish.title, 'Edición extraordinaria · Daywave');
  assert.equal(meta(spanish, 'og:description'), track.description);

  mockExtra(date, 200, { data: extra });
  upstream.set(
    `${config.apiBaseUrl}/extras/${date}/${extraId}/spotify`,
    Response.json(playback('x'.repeat(21) + '2')),
  );
  const player = await request(`/player/extras/${date}/${extraId}`);
  assert.equal(player.status, 200);
  assert.equal(player.headers.get('cache-control'), 'no-store');
  const iframe = new JSDOM(await player.text()).window.document.querySelector('iframe');
  assert.equal(
    iframe.src,
    `https://open.spotify.com/embed/track/${'x'.repeat(21)}2?utm_source=generator`,
  );
});

test('a special edition that is not public or answers for another one stays generic', async () => {
  mockExtra(date, 404, { error: { code: 'EXTRA_NOT_FOUND', message: 'x' } });
  let body = await (await request(`/extras/${date}/${extraId}`)).text();
  assert.doesNotMatch(body, /twitter:player|We picked it/);
  assert.match(body, /summary_large_image/);

  mockExtra(date, 200, { data: { ...extra, id: 'ext_other0000000' } });
  body = await (await request(`/extras/${date}/${extraId}`)).text();
  assert.doesNotMatch(body, /twitter:player/);

  mockExtra(date, 404, { error: { code: 'EXTRA_NOT_FOUND', message: 'x' } });
  assert.equal((await request(`/player/extras/${date}/${extraId}`)).status, 404);
  for (const path of [`/player/extras/${date}/_bad`, `/player/extras/2027-02-30/${extraId}`]) {
    assert.equal((await request(path)).status, 404, path);
  }
});

test('invalid special edition addresses are left to the application', async () => {
  for (const path of [`/extras/${date}`, `/extras/${date}/_bad`, `/en/extras/2027-02-30/x`]) {
    const response = await request(path);
    assert.equal(response.headers.get('etag'), '"generic"', path);
  }
});
