import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { after, afterEach, before, test } from 'node:test';
import { convertV4MiniflareOptions, Miniflare } from 'miniflare';
import config from '../deploy/production.json' with { type: 'json' };

// The route as deployed: worker/index.js on Miniflare, with synthetic upstream responses only.
const site = config.siteUrl;
const date = '2027-01-05';
const trackId = '4JlpoTqWdPewEGsnKcZ6ZG';
const image = 'https://i.scdn.co/image/ab67616d0000b273synthetic640';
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
const editionUrl = (day) => `${config.apiBaseUrl}/tracks/${day}?timezone=Pacific%2FKiritimati`;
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
  respond(
    'GET',
    editionUrl('2027-03-01'),
    Response.json({ error: { code: 'TRACK_NOT_FOUND', message: 'x' } }, { status: 404 }),
  );
  const response = await instances.on.dispatchFetch(`${site}/covers/2027-03-01`);
  assert.equal(response.status, 404);
  assert.deepEqual(seen, [`GET ${editionUrl('2027-03-01')}`]);
});

test('a public edition redirects to its image and is then served from the cache', async () => {
  respond(
    'GET',
    editionUrl(date),
    Response.json({ data: edition }),
    Response.json({ data: edition }),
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
  assert.deepEqual(
    seen.filter((entry) => !entry.includes('spotify')),
    [`GET ${editionUrl(date)}`, `GET ${editionUrl(date)}`],
  );
  assert.equal(seen.filter((entry) => entry.includes('api.spotify.com')).length, 1);
});

test('a failing Daywave API answers with the fallback status', async () => {
  respond('GET', editionUrl('2027-01-06'), new Response(null, { status: 502 }));
  const response = await instances.on.dispatchFetch(`${site}/covers/2027-01-06`);
  assert.equal(response.status, 503);
  assert.deepEqual(seen, [`GET ${editionUrl('2027-01-06')}`]);
});

test('other methods are rejected', async () => {
  const response = await instances.on.dispatchFetch(`${site}/covers/${date}`, { method: 'POST' });
  assert.equal(response.status, 404);
  assert.deepEqual(seen, []);
});
