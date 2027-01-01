import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { after, afterEach, before, test } from 'node:test';
import { convertV4MiniflareOptions, Miniflare } from 'miniflare';
import config from '../deploy/production.json' with { type: 'json' };

// `/art/...` as deployed: worker/index.js on Miniflare, with synthetic upstream responses only.
const site = config.siteUrl;
const mbid = '00000000-0000-4000-8000-000000000001';
const extraId = 'ext_concert00000';
const coverArtUrl = (id = mbid) => `https://coverartarchive.org/release-group/${id}/front-500`;
const trackArt = (day) => `${config.apiBaseUrl}/tracks/${day}/cover-art?timezone=UTC`;
const extraArt = (day, id = extraId) => `${config.apiBaseUrl}/extras/${day}/${id}/cover-art`;
const found = (id = mbid) => Response.json({ data: { releaseGroupMbid: id } });
const notFound = (code) => Response.json({ error: { code, message: 'x' } }, { status: 404 });
const jpeg = () =>
  new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]), {
    headers: { 'Content-Type': 'image/jpeg' },
  });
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
        const queue = upstream.get(`${request.method} ${request.url}`);
        return queue?.shift() ?? new Response(null, { status: 599 });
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
  upstream.set(`GET ${url}`, responses);
}

const art = (path, init) => mf.dispatchFetch(site + path, { redirect: 'manual', ...init });

test('only a calendar date, or a date and a special edition id, is accepted', async () => {
  for (const path of [
    '/art',
    '/art/',
    '/art/nada',
    '/art/2027-02-30',
    '/art/2027-01-05/extra',
    '/art/2027-01-05.jpg',
    '/art/extras/2027-01-05',
    '/art/extras/2027-01-05/_invalida',
  ]) {
    const response = await art(path);
    assert.equal(response.status, 404, path);
    assert.equal(response.headers.get('location'), null, path);
  }
  assert.deepEqual(seen, []);
});

test('a visible edition serves its Cover Art Archive front from the site and then from the cache', async () => {
  const day = '2027-01-05';
  respond(trackArt(day), found());
  respond(coverArtUrl(), jpeg());
  const first = await art(`/art/${day}`);
  assert.equal(first.status, 200);
  assert.equal(first.headers.get('content-type'), 'image/jpeg');
  assert.equal(first.headers.get('cache-control'), 'public, max-age=86400');
  assert.equal(first.headers.get('x-robots-tag'), 'noindex');
  assert.deepEqual([...new Uint8Array(await first.arrayBuffer())].slice(0, 3), [0xff, 0xd8, 0xff]);
  assert.deepEqual(seen, [`GET ${trackArt(day)}`, `GET ${coverArtUrl()}`]);

  seen.length = 0;
  const second = await art(`/art/${day}`);
  assert.equal(second.status, 200);
  await second.arrayBuffer();
  assert.deepEqual(seen, []);
});

test('without a known cover it redirects to the generic card and never asks Cover Art Archive', async () => {
  for (const [day, answer] of [
    ['2027-01-06', notFound('COVER_ART_NOT_FOUND')],
    ['2027-01-07', notFound('TRACK_NOT_FOUND')],
    ['2027-01-08', new Response(null, { status: 503 })],
    ['2027-01-09', found('not-an-mbid')],
  ]) {
    respond(trackArt(day), answer);
    const response = await art(`/art/${day}`);
    assert.equal(response.status, 302, day);
    assert.equal(response.headers.get('location'), `${site}/social-card.png`);
    assert.equal(response.headers.get('cache-control'), 'public, max-age=300');
    assert.ok(!seen.some((entry) => entry.includes('coverartarchive.org')), day);
    seen.length = 0;
  }
});

test('a missing or unexpected image from Cover Art Archive falls back to the generic card', async () => {
  for (const [day, answer] of [
    ['2027-01-10', new Response('Not found', { status: 404 })],
    ['2027-01-11', new Response('<html>', { headers: { 'Content-Type': 'text/html' } })],
    ['2027-01-12', new Response(new Uint8Array(0), { headers: { 'Content-Type': 'image/png' } })],
  ]) {
    respond(trackArt(day), found());
    respond(coverArtUrl(), answer);
    const response = await art(`/art/${day}`);
    assert.equal(response.status, 302, day);
    assert.equal(response.headers.get('location'), `${site}/social-card.png`);
  }
});

test('a special edition asks for its own cover', async () => {
  const day = '2027-01-13';
  respond(extraArt(day), found());
  respond(coverArtUrl(), jpeg());
  const response = await art(`/art/extras/${day}/${extraId}`);
  assert.equal(response.status, 200);
  await response.arrayBuffer();
  assert.deepEqual(seen, [`GET ${extraArt(day)}`, `GET ${coverArtUrl()}`]);
});

test('HEAD answers without a body', async () => {
  const day = '2027-01-14';
  respond(trackArt(day), found());
  respond(coverArtUrl(), jpeg());
  const response = await art(`/art/${day}`, { method: 'HEAD' });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'image/jpeg');
  assert.equal(await response.text(), '');
});
