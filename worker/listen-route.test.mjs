import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { after, afterEach, before, test } from 'node:test';
import { convertV4MiniflareOptions, Miniflare } from 'miniflare';
import config from '../deploy/production.json' with { type: 'json' };

// `/listen/...` as deployed, with synthetic upstream responses only: no real Spotify data.
const site = config.siteUrl;
const api = config.apiBaseUrl;
const date = '2027-01-05';
const extraId = 'ext_concert00000';
const trackId = 'x'.repeat(21) + '1';
const trackUrl = `https://open.spotify.com/track/${trackId}`;
const playbackUrl = (day) => `${api}/tracks/${day}/spotify?timezone=Pacific%2FKiritimati`;
const extraPlaybackUrl = (day, id = extraId) => `${api}/extras/${day}/${id}/spotify`;
const playback = (url = trackUrl, id = trackId) => ({
  data: { spotifyTrackId: id, spotifyUrl: url },
});
const apiError = (status, code) =>
  Response.json({ error: { code, message: 'Provider detail', requestId: 'r' } }, { status });
const upstream = new Map();
const seen = [];
let mf;

before(async () => {
  const [worker, covers] = await Promise.all([
    readFile(new URL('./index.js', import.meta.url), 'utf8'),
    readFile(new URL('./covers.mjs', import.meta.url), 'utf8'),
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
        seen.push(`${request.method} ${request.url}`);
        return upstream.get(request.url)?.shift() ?? new Response(null, { status: 599 });
      },
      serviceBindings: { ASSETS: () => new Response('<!doctype html><html><head></head></html>') },
    }),
  );
});
after(async () => {
  await mf?.dispose();
});
afterEach(() => {
  const pending = [...upstream].filter(([, queue]) => queue.length).map(([key]) => key);
  upstream.clear();
  seen.length = 0;
  assert.deepEqual(pending, []);
});

function respond(url, ...responses) {
  upstream.set(url, responses);
}

const listen = (path, init) => mf.dispatchFetch(site + path, { redirect: 'manual', ...init });

test('redirects to the track Spotify resolves at this moment, without any cache', async () => {
  respond(playbackUrl(date), Response.json(playback()), Response.json(playback()));
  for (let i = 0; i < 2; i++) {
    const response = await listen(`/listen/tracks/${date}`);
    assert.equal(response.status, 302);
    assert.equal(response.headers.get('location'), trackUrl);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(response.headers.get('x-robots-tag'), 'noindex, nofollow');
  }
  // Each visit asks the API again: nothing in the Worker keeps the answer.
  assert.deepEqual(seen, [`GET ${playbackUrl(date)}`, `GET ${playbackUrl(date)}`]);
});

test('redirects a special edition through its own playback route', async () => {
  respond(extraPlaybackUrl(date), Response.json(playback()));
  const response = await listen(`/listen/extras/${date}/${extraId}`, { method: 'HEAD' });
  assert.equal(response.status, 302);
  assert.equal(response.headers.get('location'), trackUrl);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(await response.text(), '');
  assert.ok(!seen.some((entry) => entry.includes(`${api}/tracks/`)));
});

test('never redirects to anything but a Spotify track link for the same ID', async () => {
  for (const body of [
    playback(`https://open.spotify.com.example.test/track/${trackId}`),
    playback(`http://open.spotify.com/track/${trackId}`),
    playback(`https://user@open.spotify.com/track/${trackId}`),
    playback(`https://open.spotify.com/album/${trackId}`),
    playback(`https://open.spotify.com/track/${'y'.repeat(22)}`),
    playback('javascript:alert(1)'),
    playback(trackUrl, 'invalid/id'),
    { data: { spotifyTrackId: trackId } },
    { data: null },
  ]) {
    respond(playbackUrl(date), Response.json(body));
    const response = await listen(`/listen/tracks/${date}`);
    assert.equal(response.status, 503, JSON.stringify(body));
    assert.equal(response.headers.get('location'), null);
  }
});

test('when Spotify cannot resolve it, answers with a page of its own without provider detail', async () => {
  respond(playbackUrl(date), apiError(503, 'PLAYBACK_UNAVAILABLE'));
  const response = await listen(`/listen/tracks/${date}`);
  assert.equal(response.status, 503);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(response.headers.get('location'), null);
  assert.ok(response.headers.get('content-security-policy').includes("default-src 'none'"));
  assert.match(response.headers.get('content-type'), /^text\/html/);
  const body = await response.text();
  assert.doesNotMatch(body, /Provider detail|<script|<iframe/);
  assert.match(body, new RegExp(`href="${site}/tracks/${date}"`));
  assert.match(body, new RegExp(`href="${site}/listen/tracks/${date}"`));

  respond(extraPlaybackUrl(date), new Response(null, { status: 502 }));
  const special = await listen(`/listen/extras/${date}/${extraId}`);
  assert.equal(special.status, 503);
  assert.match(await special.text(), new RegExp(`href="${site}/extras/${date}/${extraId}"`));
});

test('an edition that is not visible is not found', async () => {
  respond(playbackUrl('2099-01-01'), apiError(404, 'TRACK_NOT_FOUND'));
  respond(extraPlaybackUrl(date), apiError(404, 'EXTRA_NOT_FOUND'));
  assert.equal((await listen('/listen/tracks/2099-01-01')).status, 404);
  assert.equal((await listen(`/listen/extras/${date}/${extraId}`)).status, 404);
});

test('an API without the playback route still sends the visitor to its edition link', async () => {
  respond(playbackUrl(date), Response.json({ message: 'Not Found' }, { status: 404 }));
  respond(
    `${api}/tracks/${date}?timezone=Pacific%2FKiritimati`,
    Response.json({
      data: {
        date,
        title: 'Song',
        artist: 'Artist',
        album: 'Album',
        releaseYear: 1994,
        spotifyTrackId: trackId,
        spotifyUrl: trackUrl,
      },
    }),
  );
  const response = await listen(`/listen/tracks/${date}`);
  assert.equal(response.status, 302);
  assert.equal(response.headers.get('location'), trackUrl);
  assert.equal(response.headers.get('cache-control'), 'no-store');
});

test('only a calendar date, and a valid identifier for special editions, are accepted', async () => {
  for (const path of [
    '/listen',
    '/listen/',
    `/listen/${date}`,
    '/listen/tracks/2027-02-30',
    `/listen/tracks/${date}/more`,
    `/listen/tracks/${trackId}`,
    `/listen/extras/${date}`,
    `/listen/extras/${date}/_bad`,
    `/listen/extras/${date}/${extraId}/more`,
  ]) {
    const response = await listen(path);
    assert.equal(response.status, 404, path);
    assert.equal(response.headers.get('location'), null, path);
  }
  assert.equal((await listen(`/listen/tracks/${date}`, { method: 'POST' })).status, 404);
  assert.deepEqual(seen, []);
});
