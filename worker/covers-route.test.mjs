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
// An edition as older API versions send it, with the track ID inside.
const edition = {
  date,
  title: 'Song',
  artist: 'Artist',
  album: 'Album',
  releaseYear: 1994,
  description: 'Nota.',
  spotifyTrackId: trackId,
  spotifyUrl: `https://open.spotify.com/track/${trackId}`,
};
const playback = (id = trackId) => ({
  data: { spotifyTrackId: id, spotifyUrl: `https://open.spotify.com/track/${id}` },
});
const editionUrl = (day) => `${config.apiBaseUrl}/tracks/${day}?timezone=Pacific%2FKiritimati`;
const playbackUrl = (day) =>
  `${config.apiBaseUrl}/tracks/${day}/spotify?timezone=Pacific%2FKiritimati`;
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
  respond('GET', playbackUrl('2027-03-01'), notFound('TRACK_NOT_FOUND'));
  const response = await instances.on.dispatchFetch(`${site}/covers/2027-03-01`);
  assert.equal(response.status, 404);
  assert.deepEqual(seen, [`GET ${playbackUrl('2027-03-01')}`]);
});

test('a public edition redirects to its image and is then served from the cache', async () => {
  respond(
    'GET',
    playbackUrl(date),
    Response.json(playback(), { headers: { 'Cache-Control': 'no-store' } }),
    Response.json(playback(), { headers: { 'Cache-Control': 'no-store' } }),
  );
  respond(
    'POST',
    'https://accounts.spotify.com/api/token',
    Response.json({ access_token: 'synthetic-token', token_type: 'Bearer', expires_in: 3600 }),
  );
  respond(
    'GET',
    `https://api.spotify.com/v1/tracks/${trackId}`,
    Response.json({ id: trackId, album: { images: [{ url: image, width: 640, height: 640 }] } }),
  );
  const first = await instances.on.dispatchFetch(`${site}/covers/${date}`, { redirect: 'manual' });
  assert.equal(first.status, 302);
  assert.equal(first.headers.get('location'), image);
  assert.equal(first.headers.get('cache-control'), 'public, max-age=3600');
  assert.equal(first.headers.get('referrer-policy'), 'no-referrer');

  const second = await instances.on.dispatchFetch(`${site}/covers/${date}`, {
    method: 'HEAD',
    redirect: 'manual',
  });
  assert.equal(second.status, 302);
  assert.equal(second.headers.get('location'), image);
  // Visibility and the track ID are asked again every time; only the image URL is cached.
  assert.deepEqual(daywaveRequests(), [`GET ${playbackUrl(date)}`, `GET ${playbackUrl(date)}`]);
  assert.equal(seen.filter((entry) => entry.includes('api.spotify.com')).length, 1);
});

test('an API without the playback route still resolves the cover from its edition', async () => {
  respond(
    'GET',
    playbackUrl('2027-01-10'),
    Response.json({ message: 'Not Found' }, { status: 404 }),
  );
  respond(
    'GET',
    editionUrl('2027-01-10'),
    Response.json({ data: { ...edition, date: '2027-01-10' } }),
  );
  respond(
    'GET',
    `https://api.spotify.com/v1/tracks/${trackId}`,
    Response.json({ id: trackId, album: { images: [{ url: image, width: 640, height: 640 }] } }),
  );
  const response = await instances.on.dispatchFetch(`${site}/covers/2027-01-10`, {
    redirect: 'manual',
  });
  assert.equal(response.status, 302);
  assert.equal(response.headers.get('location'), image);
  assert.deepEqual(daywaveRequests(), [
    `GET ${playbackUrl('2027-01-10')}`,
    `GET ${editionUrl('2027-01-10')}`,
  ]);
});

test('a failing Daywave API, or no playback, answers with the fallback status', async () => {
  respond('GET', playbackUrl('2027-01-06'), new Response(null, { status: 502 }));
  let response = await instances.on.dispatchFetch(`${site}/covers/2027-01-06`);
  assert.equal(response.status, 503);
  respond(
    'GET',
    playbackUrl('2027-01-06'),
    Response.json({ error: { code: 'PLAYBACK_UNAVAILABLE', message: 'x' } }, { status: 503 }),
  );
  response = await instances.on.dispatchFetch(`${site}/covers/2027-01-06`);
  assert.equal(response.status, 503);
  assert.deepEqual(seen, [`GET ${playbackUrl('2027-01-06')}`, `GET ${playbackUrl('2027-01-06')}`]);
});

test('other methods are rejected', async () => {
  const response = await instances.on.dispatchFetch(`${site}/covers/${date}`, { method: 'POST' });
  assert.equal(response.status, 404);
  assert.deepEqual(seen, []);
});

const extraId = 'ext_concert00000';
const extraPlaybackUrl = (day, id = extraId) => `${config.apiBaseUrl}/extras/${day}/${id}/spotify`;

test('the daily route never resolves a special edition that shares its date', async () => {
  respond('GET', playbackUrl('2027-01-07'), notFound('TRACK_NOT_FOUND'));
  const response = await instances.on.dispatchFetch(`${site}/covers/2027-01-07`);
  assert.equal(response.status, 404);
  assert.deepEqual(seen, [`GET ${playbackUrl('2027-01-07')}`]);
});

test('a special edition redirects to its image after the API confirms it', async () => {
  // The token stays in this instance's memory from an earlier test; the track is a new one.
  const special = 'x'.repeat(21) + '2';
  respond('GET', extraPlaybackUrl(date), Response.json(playback(special)));
  respond(
    'GET',
    `https://api.spotify.com/v1/tracks/${special}`,
    Response.json({ id: special, album: { images: [{ url: image, width: 640, height: 640 }] } }),
  );
  const response = await instances.on.dispatchFetch(`${site}/covers/extras/${date}/${extraId}`, {
    redirect: 'manual',
  });
  assert.equal(response.status, 302);
  assert.equal(response.headers.get('location'), image);
  assert.equal(seen[0], `GET ${extraPlaybackUrl(date)}`);
  assert.ok(!seen.some((entry) => entry.includes(`${config.apiBaseUrl}/tracks/`)));
});

test('a special edition that is not public, or an invalid playback, never reaches Spotify', async () => {
  respond('GET', extraPlaybackUrl('2027-01-08'), notFound('EXTRA_NOT_FOUND'));
  assert.equal(
    (await instances.on.dispatchFetch(`${site}/covers/extras/2027-01-08/${extraId}`)).status,
    404,
  );
  respond(
    'GET',
    extraPlaybackUrl('2027-01-09'),
    Response.json({
      data: { spotifyTrackId: trackId, spotifyUrl: 'https://open.spotify.com/track/other' },
    }),
  );
  assert.equal(
    (await instances.on.dispatchFetch(`${site}/covers/extras/2027-01-09/${extraId}`)).status,
    503,
  );
  assert.deepEqual(seen, [
    `GET ${extraPlaybackUrl('2027-01-08')}`,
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
