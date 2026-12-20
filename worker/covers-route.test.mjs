import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { after, afterEach, before, test } from 'node:test';
import { convertV4MiniflareOptions, Miniflare } from 'miniflare';
import config from '../deploy/production.json' with { type: 'json' };

// The route as deployed: worker/index.js on Miniflare, with synthetic upstream responses only.
const site = config.siteUrl;
const date = '2027-01-05';
const trackId = 'x'.repeat(21) + '1';
const image = 'https://i.scdn.co/image/ab67616d0000b273synthetic640';
// An edition as the editorial endpoint sends it now: no track ID inside.
const edition = (day = date, extra = {}) => ({
  data: {
    date: day,
    title: 'Song',
    artist: 'Artist',
    album: 'Album',
    releaseYear: 1994,
    description: 'Nota.',
    ...extra,
  },
});
// An edition as older API versions send it, with the track ID inside.
const legacyEdition = (day) =>
  edition(day, {
    spotifyTrackId: trackId,
    spotifyUrl: `https://open.spotify.com/track/${trackId}`,
  });
const playback = (id = trackId) => ({
  data: { spotifyTrackId: id, spotifyUrl: `https://open.spotify.com/track/${id}` },
});
const editionUrl = (day) => `${config.apiBaseUrl}/tracks/${day}?timezone=Pacific%2FKiritimati`;
const playbackUrl = (day) =>
  `${config.apiBaseUrl}/tracks/${day}/spotify?timezone=Pacific%2FKiritimati`;
const spotifyTrack = (id) =>
  Response.json({ id, album: { images: [{ url: image, width: 640, height: 640 }] } });
const notFound = (code) => Response.json({ error: { code, message: 'x' } }, { status: 404 });
const daywaveRequests = () => seen.filter((entry) => !entry.includes('spotify.com'));
const upstream = new Map();
const seen = [];
const instances = {};

async function start(bindings) {
  const [worker, covers] = await Promise.all([
    readFile(new URL('./index.js', import.meta.url), 'utf8'),
    readFile(new URL('./covers.mjs', import.meta.url), 'utf8'),
  ]);
  return new Miniflare(
    convertV4MiniflareOptions({
      compatibilityDate: '2026-11-01',
      cf: false,
      bindings,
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
        seen.push(`${request.method} ${request.url}`);
        const queue = upstream.get(`${request.method} ${request.url}`);
        return queue?.shift() ?? new Response(null, { status: 599 });
      },
      serviceBindings: { ASSETS: () => new Response('<!doctype html><html><head></head></html>') },
    }),
  );
}

before(async () => {
  instances.off = await start({});
  instances.on = await start({
    SPOTIFY_CLIENT_ID: 'synthetic-client-id',
    SPOTIFY_CLIENT_SECRET: 'synthetic-client-secret',
  });
});
after(async () => {
  await Promise.all(Object.values(instances).map((mf) => mf.dispose()));
});
afterEach(() => {
  const pending = [...upstream].filter(([, queue]) => queue.length).map(([key]) => key);
  upstream.clear();
  seen.length = 0;
  assert.deepEqual(pending, []);
});

function respond(method, url, ...responses) {
  upstream.set(`${method} ${url}`, responses);
}

test('without credentials the route degrades without any external request', async () => {
  const response = await instances.off.dispatchFetch(`${site}/covers/${date}`);
  assert.equal(response.status, 503);
  assert.equal(response.headers.get('cache-control'), 'public, max-age=300');
  assert.equal(await response.text(), 'Cover unavailable');
  assert.deepEqual(seen, []);
});

test('only a calendar date is accepted, never an identifier or a URL', async () => {
  for (const path of [
    '/covers',
    '/covers/',
    `/covers/${trackId}`,
    '/covers/https%3A%2F%2Fevil.example%2Fimage',
    `/covers/${date}/extra`,
    `/covers/${date}.jpg`,
    '/covers/2027-02-30',
  ]) {
    const response = await instances.on.dispatchFetch(site + path);
    assert.equal(response.status, 404, path);
    assert.equal(response.headers.get('location'), null);
  }
  assert.deepEqual(seen, []);
});

test('a date that is not public yet never reaches Spotify', async () => {
  respond('GET', editionUrl('2027-03-01'), notFound('TRACK_NOT_FOUND'));
  const response = await instances.on.dispatchFetch(`${site}/covers/2027-03-01`);
  assert.equal(response.status, 404);
  // Only the editorial endpoint: neither the playback route nor Spotify.
  assert.deepEqual(seen, [`GET ${editionUrl('2027-03-01')}`]);
});

test('a public edition redirects to its image and is then served from the cache', async () => {
  respond('GET', editionUrl(date), Response.json(edition()), Response.json(edition()));
  respond(
    'GET',
    playbackUrl(date),
    Response.json(playback(), { headers: { 'Cache-Control': 'no-store' } }),
  );
  respond(
    'POST',
    'https://accounts.spotify.com/api/token',
    Response.json({ access_token: 'synthetic-token', token_type: 'Bearer', expires_in: 3600 }),
  );
  respond('GET', `https://api.spotify.com/v1/tracks/${trackId}`, spotifyTrack(trackId));
  const first = await instances.on.dispatchFetch(`${site}/covers/${date}`, { redirect: 'manual' });
  assert.equal(first.status, 302);
  assert.equal(first.headers.get('location'), image);
  // At most the Worker's own hour (a second may pass while it stores the entry), never shared.
  assert.match(first.headers.get('cache-control'), /^private, max-age=(?:3599|3600)$/);
  assert.equal(first.headers.get('referrer-policy'), 'no-referrer');
  assert.deepEqual(daywaveRequests(), [`GET ${editionUrl(date)}`, `GET ${playbackUrl(date)}`]);

  seen.length = 0;
  const second = await instances.on.dispatchFetch(`${site}/covers/${date}`, {
    method: 'HEAD',
    redirect: 'manual',
  });
  assert.equal(second.status, 302);
  assert.equal(second.headers.get('location'), image);
  // Visibility is asked again every time; a cached cover never resolves the track again.
  assert.deepEqual(seen, [`GET ${editionUrl(date)}`]);
});

test('a cached cover is still served when the playback route is down', async () => {
  const day = '2027-01-11';
  respond('GET', editionUrl(day), Response.json(edition(day)), Response.json(edition(day)));
  respond('GET', playbackUrl(day), Response.json(playback()));
  respond('GET', `https://api.spotify.com/v1/tracks/${trackId}`, spotifyTrack(trackId));
  const first = await instances.on.dispatchFetch(`${site}/covers/${day}`, { redirect: 'manual' });
  assert.equal(first.status, 302);

  // From here the playback route answers 503: it is never asked while the cover is cached.
  respond(
    'GET',
    playbackUrl(day),
    Response.json({ error: { code: 'PLAYBACK_UNAVAILABLE', message: 'x' } }, { status: 503 }),
  );
  seen.length = 0;
  const second = await instances.on.dispatchFetch(`${site}/covers/${day}`, { redirect: 'manual' });
  assert.equal(second.status, 302);
  assert.equal(second.headers.get('location'), image);
  assert.deepEqual(seen, [`GET ${editionUrl(day)}`]);
  // The unused 503 is dropped so the queue check after each test stays meaningful.
  upstream.delete(`GET ${playbackUrl(day)}`);
});

test('an API without the playback route still resolves the cover from its edition', async () => {
  respond('GET', editionUrl('2027-01-10'), Response.json(legacyEdition('2027-01-10')));
  respond('GET', `https://api.spotify.com/v1/tracks/${trackId}`, spotifyTrack(trackId));
  const response = await instances.on.dispatchFetch(`${site}/covers/2027-01-10`, {
    redirect: 'manual',
  });
  assert.equal(response.status, 302);
  assert.equal(response.headers.get('location'), image);
  // The ID inside the edition is used as it comes: the playback route is never asked.
  assert.deepEqual(daywaveRequests(), [`GET ${editionUrl('2027-01-10')}`]);
});

test('a failing Daywave API, or no playback, answers with the fallback status', async () => {
  respond('GET', editionUrl('2027-01-06'), new Response(null, { status: 502 }));
  let response = await instances.on.dispatchFetch(`${site}/covers/2027-01-06`);
  assert.equal(response.status, 503);
  assert.equal(await response.text(), 'Cover unavailable');
  assert.deepEqual(seen, [`GET ${editionUrl('2027-01-06')}`]);

  seen.length = 0;
  respond('GET', editionUrl('2027-01-06'), Response.json(edition('2027-01-06')));
  respond(
    'GET',
    playbackUrl('2027-01-06'),
    Response.json({ error: { code: 'PLAYBACK_UNAVAILABLE', message: 'x' } }, { status: 503 }),
  );
  response = await instances.on.dispatchFetch(`${site}/covers/2027-01-06`);
  assert.equal(response.status, 503);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(await response.text(), 'Cover unavailable');
  assert.deepEqual(seen, [`GET ${editionUrl('2027-01-06')}`, `GET ${playbackUrl('2027-01-06')}`]);

  // Not remembered: once the playback route recovers, the same date resolves.
  seen.length = 0;
  respond('GET', editionUrl('2027-01-06'), Response.json(edition('2027-01-06')));
  respond('GET', playbackUrl('2027-01-06'), Response.json(playback()));
  respond('GET', `https://api.spotify.com/v1/tracks/${trackId}`, spotifyTrack(trackId));
  response = await instances.on.dispatchFetch(`${site}/covers/2027-01-06`, { redirect: 'manual' });
  assert.equal(response.status, 302);
});

test('other methods are rejected', async () => {
  const response = await instances.on.dispatchFetch(`${site}/covers/${date}`, { method: 'POST' });
  assert.equal(response.status, 404);
  assert.deepEqual(seen, []);
});

const extraId = 'ext_concert00000';
const extraEditionUrl = (day, id = extraId) => `${config.apiBaseUrl}/extras/${day}/${id}`;
const extraPlaybackUrl = (day, id = extraId) => `${extraEditionUrl(day, id)}/spotify`;
const extraEdition = (day) => edition(day, { id: extraId });

test('the daily route never resolves a special edition that shares its date', async () => {
  respond('GET', editionUrl('2027-01-07'), notFound('TRACK_NOT_FOUND'));
  const response = await instances.on.dispatchFetch(`${site}/covers/2027-01-07`);
  assert.equal(response.status, 404);
  assert.deepEqual(seen, [`GET ${editionUrl('2027-01-07')}`]);
});

test('a special edition redirects to its image after the API confirms it', async () => {
  // The token stays in this instance's memory from an earlier test; the track is a new one.
  const special = 'x'.repeat(21) + '2';
  respond('GET', extraEditionUrl(date), Response.json(extraEdition(date)));
  respond('GET', extraPlaybackUrl(date), Response.json(playback(special)));
  respond('GET', `https://api.spotify.com/v1/tracks/${special}`, spotifyTrack(special));
  const response = await instances.on.dispatchFetch(`${site}/covers/extras/${date}/${extraId}`, {
    redirect: 'manual',
  });
  assert.equal(response.status, 302);
  assert.equal(response.headers.get('location'), image);
  assert.deepEqual(daywaveRequests(), [
    `GET ${extraEditionUrl(date)}`,
    `GET ${extraPlaybackUrl(date)}`,
  ]);
  assert.ok(!seen.some((entry) => entry.includes(`${config.apiBaseUrl}/tracks/`)));
});

test('a special edition that is not public, or an invalid playback, never reaches Spotify', async () => {
  respond('GET', extraEditionUrl('2027-01-08'), notFound('EXTRA_NOT_FOUND'));
  assert.equal(
    (await instances.on.dispatchFetch(`${site}/covers/extras/2027-01-08/${extraId}`)).status,
    404,
  );
  respond('GET', extraEditionUrl('2027-01-09'), Response.json(extraEdition('2027-01-09')));
  respond(
    'GET',
    extraPlaybackUrl('2027-01-09'),
    Response.json({
      data: { spotifyTrackId: trackId, spotifyUrl: 'https://open.spotify.com/track/other' },
    }),
  );
  const invalid = await instances.on.dispatchFetch(`${site}/covers/extras/2027-01-09/${extraId}`);
  assert.equal(invalid.status, 503);
  assert.equal(invalid.headers.get('cache-control'), 'no-store');
  assert.deepEqual(seen, [
    `GET ${extraEditionUrl('2027-01-08')}`,
    `GET ${extraEditionUrl('2027-01-09')}`,
    `GET ${extraPlaybackUrl('2027-01-09')}`,
  ]);
});

test('a special edition route accepts only a date and a valid identifier', async () => {
  for (const path of [
    '/covers/extras',
    `/covers/extras/${date}`,
    `/covers/extras/2027-02-30/${extraId}`,
    `/covers/extras/${date}/_bad`,
    `/covers/extras/${date}/${extraId}/more`,
    `/covers/extras/${date}/ext%2F..`,
    // Ids the public API rejects with 400: answered here as 404 without asking it.
    `/covers/extras/${date}/abc`,
    `/covers/extras/${date}/ext_short`,
    `/covers/extras/${date}/ext_0123456789abc`,
    `/covers/extras/${date}/ext_0123.56789ab`,
  ]) {
    const response = await instances.on.dispatchFetch(site + path);
    assert.equal(response.status, 404, path);
  }
  const off = await instances.off.dispatchFetch(`${site}/covers/extras/${date}/${extraId}`);
  assert.equal(off.status, 503);
  assert.deepEqual(seen, []);
});
