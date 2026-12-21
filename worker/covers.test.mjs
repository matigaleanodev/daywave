import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { coverLimits, createCoverResolver, coverResponse } from './covers.mjs';

// Synthetic responses only: nothing here comes from or reaches Spotify.
const clientId = 'synthetic-client-id';
const clientSecret = 'synthetic-client-secret-value';
const env = { SPOTIFY_CLIENT_ID: clientId, SPOTIFY_CLIENT_SECRET: clientSecret };
const date = '2027-01-05';
const trackId = 'x'.repeat(21) + '1';
const otherId = 'x'.repeat(21) + '2';
const image640 = 'https://i.scdn.co/image/ab67616d0000b273synthetic640';
const tokenUrl = 'https://accounts.spotify.com/api/token';
const trackUrl = (id) => `https://api.spotify.com/v1/tracks/${id}`;

let clock;
let calls;
let routes;
let logs;
let editions;
let cache;

const spotifyTrack = (id = trackId, images) => ({
  id,
  name: 'Synthetic',
  album: {
    images: images ?? [
      { url: 'https://i.scdn.co/image/synthetic64', width: 64, height: 64 },
      { url: image640, width: 640, height: 640 },
      { url: 'https://i.scdn.co/image/synthetic300', width: 300, height: 300 },
    ],
  },
});
const tokenBody = (token = 'synthetic-access-token-1', expires = 3600) => ({
  access_token: token,
  token_type: 'Bearer',
  expires_in: expires,
});

function memoryCache() {
  const entries = new Map();
  return {
    entries,
    async match(request) {
      const entry = entries.get(typeof request === 'string' ? request : request.url);
      return entry?.clone();
    },
    async put(request, response) {
      entries.set(typeof request === 'string' ? request : request.url, response.clone());
    },
  };
}

function respond(url, ...responses) {
  routes.set(url, [...(routes.get(url) ?? []), ...responses]);
}

async function fakeFetch(input, init = {}) {
  const url = typeof input === 'string' ? input : input.url;
  calls.push({ url, init });
  const queue = routes.get(url);
  if (!queue?.length) throw new Error(`unexpected request to ${url}`);
  const next = queue.shift();
  if (typeof next === 'function') return next(init);
  return next.clone();
}

function resolver(overrides = {}) {
  return createCoverResolver({
    findEdition: async (requested) => {
      calls.push({ url: `edition:${requested}` });
      return editions.get(requested) ?? { status: 'missing' };
    },
    fetch: fakeFetch,
    cache,
    now: () => clock,
    log: (entry) => logs.push(JSON.stringify(entry)),
    ...overrides,
  });
}

const published = (id = trackId) => ({ status: 'found', track: { date, spotifyTrackId: id } });
const spotifyCalls = () => calls.filter(({ url }) => url.startsWith('https://'));

beforeEach(() => {
  clock = Date.UTC(2027, 0, 5, 12);
  calls = [];
  routes = new Map();
  logs = [];
  editions = new Map([[date, published()]]);
  cache = memoryCache();
});

test('resolves a public edition to a redirect towards the Spotify image', async () => {
  respond(tokenUrl, Response.json(tokenBody()));
  respond(trackUrl(trackId), Response.json(spotifyTrack()));
  const outcome = await resolver().resolve(date, env);
  assert.deepEqual(outcome, { kind: 'redirect', url: image640, maxAge: 3600 });
  const [token, track] = spotifyCalls();
  assert.equal(token.init.method, 'POST');
  assert.equal(token.init.headers.Authorization, `Basic ${btoa(`${clientId}:${clientSecret}`)}`);
  assert.equal(String(token.init.body), 'grant_type=client_credentials');
  assert.equal(track.init.headers.Authorization, 'Bearer synthetic-access-token-1');
  assert.equal(track.init.redirect, 'manual');
  assert.ok(track.init.signal instanceof AbortSignal);
});

test('invalid dates are rejected before any request', async () => {
  for (const value of ['2027-02-30', '2027-1-05', 'today', '', '../x', undefined]) {
    assert.deepEqual(await resolver().resolve(value, env), { kind: 'not-found' }, value);
  }
  assert.deepEqual(calls, []);
});

test('missing, future or unpublished editions never reach Spotify', async () => {
  editions.set(date, { status: 'missing' });
  assert.deepEqual(await resolver().resolve(date, env), { kind: 'not-found' });
  assert.deepEqual(spotifyCalls(), []);
});

const invalidIds = ['', 'invalid/id', trackId.slice(0, 21), `${trackId}?market=AR`];

test('an edition without a usable Spotify reference is not resolved', async () => {
  // Un ID inválido dentro de la edición (API vieja) es una edición sin portada.
  for (const id of invalidIds) {
    editions.set(date, { status: 'found', track: { date, spotifyTrackId: id } });
    assert.deepEqual(await resolver().resolve(date, env), { kind: 'not-found' });
  }
  // Sin ID en la edición, la pista que no se puede resolver deja la portada no disponible, sin
  // cachear: puede resolverse en el pedido siguiente.
  for (const id of [undefined, null, ...invalidIds]) {
    editions.set(date, { status: 'found', trackId: async () => id });
    assert.deepEqual(await resolver().resolve(date, env), {
      kind: 'unavailable',
      cacheable: false,
    });
  }
  editions.set(date, { status: 'found', track: { date } });
  assert.deepEqual(await resolver().resolve(date, env), { kind: 'unavailable', cacheable: false });
  assert.deepEqual(spotifyCalls(), []);
  assert.deepEqual([...cache.entries.keys()], []);
});

test('an unresolved track is not remembered: the next request can still resolve it', async () => {
  const covers = resolver();
  editions.set(date, { status: 'found', trackId: async () => null });
  assert.equal((await covers.resolve(date, env)).kind, 'unavailable');
  respond(tokenUrl, Response.json(tokenBody()));
  respond(trackUrl(trackId), Response.json(spotifyTrack()));
  editions.set(date, { status: 'found', trackId: async () => trackId });
  assert.deepEqual(await covers.resolve(date, env), {
    kind: 'redirect',
    url: image640,
    maxAge: 3600,
  });
});

test('a cached cover is served without resolving the track again', async () => {
  let resolutions = 0;
  const resolving = (id) => ({
    status: 'found',
    trackId: async () => {
      resolutions += 1;
      return id;
    },
  });
  respond(tokenUrl, Response.json(tokenBody()));
  respond(trackUrl(trackId), Response.json(spotifyTrack()));
  editions.set(date, resolving(trackId));
  assert.equal((await resolver().resolve(date, env)).url, image640);
  assert.equal(resolutions, 1);

  // Con la portada en caché, una resolución caída (null) no impide servirla.
  editions.set(date, resolving(null));
  const outcome = await resolver().resolve(date, env);
  assert.deepEqual(outcome, { kind: 'redirect', url: image640, maxAge: 3600 });
  assert.equal(resolutions, 1);
  assert.equal(spotifyCalls().length, 2);

  // La visibilidad se sigue consultando antes que la caché.
  editions.set(date, { status: 'missing' });
  assert.deepEqual(await resolver().resolve(date, env), { kind: 'not-found' });
  assert.equal(resolutions, 1);
});

test('a failing Daywave API degrades to the fallback without calling Spotify', async () => {
  editions.set(date, { status: 'failed' });
  const outcome = await resolver().resolve(date, env);
  assert.equal(outcome.kind, 'unavailable');
  assert.deepEqual(spotifyCalls(), []);
});

test('without credentials, or switched off, nothing external is requested', async () => {
  for (const variables of [
    {},
    { SPOTIFY_CLIENT_ID: clientId },
    { SPOTIFY_CLIENT_SECRET: clientSecret },
    { SPOTIFY_CLIENT_ID: ' ', SPOTIFY_CLIENT_SECRET: clientSecret },
    { ...env, COVERS_DISABLED: 'true' },
  ]) {
    assert.equal((await resolver().resolve(date, variables)).kind, 'unavailable');
  }
  assert.deepEqual(calls, []);
});

test('reuses the access token until shortly before it expires', async () => {
  const covers = resolver();
  respond(tokenUrl, Response.json(tokenBody('synthetic-access-token-1', 3600)));
  respond(trackUrl(trackId), Response.json(spotifyTrack()));
  await covers.resolve(date, env);
  editions.set('2027-01-06', {
    status: 'found',
    track: { date: '2027-01-06', spotifyTrackId: otherId },
  });
  respond(trackUrl(otherId), Response.json(spotifyTrack(otherId)));
  clock += 30 * 60_000;
  await covers.resolve('2027-01-06', env);
  assert.equal(spotifyCalls().filter(({ url }) => url === tokenUrl).length, 1);

  const thirdId = 'x'.repeat(21) + '3';
  editions.set('2027-01-07', {
    status: 'found',
    track: { date: '2027-01-07', spotifyTrackId: thirdId },
  });
  respond(tokenUrl, Response.json(tokenBody('synthetic-access-token-2', 3600)));
  respond(trackUrl(thirdId), Response.json(spotifyTrack(thirdId)));
  clock += 29.5 * 60_000;
  await covers.resolve('2027-01-07', env);
  const tokens = spotifyCalls().filter(({ url }) => url === tokenUrl);
  assert.equal(tokens.length, 2);
  assert.equal(spotifyCalls().at(-1).init.headers.Authorization, 'Bearer synthetic-access-token-2');
});

test('a 401 renews the token once and then gives up', async () => {
  respond(tokenUrl, Response.json(tokenBody('stale')), Response.json(tokenBody('fresh')));
  respond(trackUrl(trackId), new Response(null, { status: 401 }), Response.json(spotifyTrack()));
  assert.equal((await resolver().resolve(date, env)).kind, 'redirect');

  calls = [];
  cache = memoryCache();
  respond(tokenUrl, Response.json(tokenBody('a')), Response.json(tokenBody('b')));
  respond(
    trackUrl(trackId),
    new Response(null, { status: 401 }),
    new Response(null, { status: 401 }),
  );
  const covers = resolver();
  assert.equal((await covers.resolve(date, env)).kind, 'unavailable');
  assert.equal(spotifyCalls().length, 4);
  // Credentials that keep failing pause the resolver instead of retrying on every view.
  calls = [];
  assert.equal((await covers.resolve(date, env)).kind, 'unavailable');
  assert.deepEqual(spotifyCalls(), []);
});

test('rejected credentials at the token endpoint pause the resolver', async () => {
  const covers = resolver();
  respond(tokenUrl, Response.json({ error: 'invalid_client' }, { status: 400 }));
  assert.equal((await covers.resolve(date, env)).kind, 'unavailable');
  assert.equal((await covers.resolve(date, env)).kind, 'unavailable');
  assert.equal(spotifyCalls().length, 1);
  clock += 11 * 60_000;
  respond(tokenUrl, Response.json(tokenBody()));
  respond(trackUrl(trackId), Response.json(spotifyTrack()));
  assert.equal((await covers.resolve(date, env)).kind, 'redirect');
});

test('a 403 pauses the resolver like rejected credentials', async () => {
  const covers = resolver();
  respond(tokenUrl, Response.json(tokenBody()));
  respond(trackUrl(trackId), new Response(null, { status: 403 }));
  assert.equal((await covers.resolve(date, env)).kind, 'unavailable');
  assert.equal((await covers.resolve(date, env)).kind, 'unavailable');
  assert.equal(spotifyCalls().length, 2);
});

test('a track Spotify does not find, or without images, falls back for an hour', async () => {
  for (const response of [
    new Response(null, { status: 404 }),
    Response.json(spotifyTrack(trackId, [])),
    Response.json({ id: trackId, album: {} }),
  ]) {
    calls = [];
    cache = memoryCache();
    const covers = resolver();
    respond(tokenUrl, Response.json(tokenBody()));
    respond(trackUrl(trackId), response);
    assert.deepEqual(await covers.resolve(date, env), { kind: 'not-found' });
    clock += 59 * 60_000;
    assert.deepEqual(await covers.resolve(date, env), { kind: 'not-found' });
    assert.equal(spotifyCalls().length, 2);
    clock -= 59 * 60_000;
  }
});

test('incomplete or invalid Spotify responses never produce a redirect', async () => {
  const bodies = [
    new Response('not json', { headers: { 'Content-Type': 'application/json' } }),
    Response.json(null),
    Response.json({ ...spotifyTrack(), id: otherId }),
    Response.json(spotifyTrack(trackId, [{ url: 'http://i.scdn.co/image/plain', width: 640 }])),
    Response.json(spotifyTrack(trackId, [{ url: 'https://evil.example/image', width: 640 }])),
    Response.json(spotifyTrack(trackId, [{ url: 'https://u:p@i.scdn.co/image/x', width: 640 }])),
    Response.json(spotifyTrack(trackId, [{ url: 'https://i.scdn.co:8443/image/x', width: 640 }])),
    Response.json(spotifyTrack(trackId, [{ url: 'https://i.scdn.co.evil.example/x', width: 640 }])),
    Response.json(spotifyTrack(trackId, [{ url: 42 }])),
    new Response(null, { status: 302, headers: { Location: 'https://evil.example/' } }),
  ];
  for (const body of bodies) {
    calls = [];
    cache = memoryCache();
    respond(tokenUrl, Response.json(tokenBody()));
    respond(trackUrl(trackId), body);
    const outcome = await resolver().resolve(date, env);
    assert.notEqual(outcome.kind, 'redirect');
  }
});

test('prefers the 640 px image and accepts the Spotify image CDN hosts', async () => {
  respond(tokenUrl, Response.json(tokenBody()));
  respond(
    trackUrl(trackId),
    Response.json(
      spotifyTrack(trackId, [
        { url: 'https://image-cdn-ak.spotifycdn.com/image/big', width: 1000, height: 1000 },
        { url: 'https://image-cdn-fa.spotifycdn.com/image/mid', width: 640, height: 640 },
      ]),
    ),
  );
  const outcome = await resolver().resolve(date, env);
  assert.equal(outcome.url, 'https://image-cdn-fa.spotifycdn.com/image/mid');
});

test('serves a resolved cover from the cache, still checking visibility first', async () => {
  respond(tokenUrl, Response.json(tokenBody()));
  respond(trackUrl(trackId), Response.json(spotifyTrack()));
  await resolver().resolve(date, env);
  calls = [];
  // A new instance only shares the Cache API with the previous one.
  const outcome = await resolver().resolve(date, env);
  assert.equal(outcome.kind, 'redirect');
  assert.deepEqual(calls, [{ url: `edition:${date}` }]);

  editions.set(date, { status: 'missing' });
  assert.deepEqual(await resolver().resolve(date, env), { kind: 'not-found' });
});

test('the cover URL is kept at most one hour after it was resolved, in the browser too', async () => {
  // Terms IV.3(2)(a): solo la caché temporal estrictamente necesaria para el rendimiento.
  assert.equal(coverLimits.resolvedTtl, 60 * 60_000);
  assert.equal(coverLimits.browserMaxAge * 1000, coverLimits.resolvedTtl);
  const covers = resolver();
  respond(tokenUrl, Response.json(tokenBody()));
  respond(trackUrl(trackId), Response.json(spotifyTrack()));
  assert.equal((await covers.resolve(date, env)).maxAge, 3600);
  const [stored] = [...cache.entries.values()];
  assert.equal(stored.headers.get('cache-control'), 'max-age=3600');

  clock += 30 * 60_000;
  const outcome = await covers.resolve(date, env);
  assert.equal(outcome.kind, 'redirect');
  // The browser keeps the redirect only until the Worker's own entry expires.
  assert.equal(outcome.maxAge, 1800);
  assert.equal(spotifyCalls().filter(({ url }) => url === trackUrl(trackId)).length, 1);

  clock += 30 * 60_000;
  respond(tokenUrl, Response.json(tokenBody('synthetic-access-token-2')));
  respond(trackUrl(trackId), Response.json(spotifyTrack()));
  assert.equal((await covers.resolve(date, env)).maxAge, 3600);
  assert.equal(spotifyCalls().filter(({ url }) => url === trackUrl(trackId)).length, 2);
});

test('entries written with the former 24-hour limit are never read again', async () => {
  await cache.put(
    `https://daywave-covers.invalid/__covers-cache/v2/daily/${date}`,
    new Response('https://i.scdn.co/image/synthetic-old', {
      headers: { 'Cache-Control': 'max-age=86400', 'X-Until': String(clock + 86_400_000) },
    }),
  );
  respond(tokenUrl, Response.json(tokenBody()));
  respond(trackUrl(trackId), Response.json(spotifyTrack()));
  assert.deepEqual(await resolver().resolve(date, env), {
    kind: 'redirect',
    url: image640,
    maxAge: 3600,
  });
});

test('caches the cover by edition and never keeps the Spotify track ID', async () => {
  const covers = resolver();
  respond(tokenUrl, Response.json(tokenBody()));
  respond(trackUrl(trackId), Response.json(spotifyTrack()));
  await covers.resolve(date, env);
  const stored = await Promise.all(
    [...cache.entries].map(async ([key, response]) => key + ' ' + (await response.clone().text())),
  );
  assert.deepEqual(
    [...cache.entries.keys()],
    [`https://daywave-covers.invalid/__covers-cache/v3/daily/${date}`],
  );
  assert.ok(stored.every((entry) => !entry.includes(trackId)));
  assert.ok(logs.every((entry) => !entry.includes(trackId)));

  // Until it expires, the edition keeps its cached cover even if its reference changes.
  editions.set(date, published(otherId));
  assert.equal((await covers.resolve(date, env)).url, image640);
  assert.ok(!spotifyCalls().some(({ url }) => url === trackUrl(otherId)));
});

test('recoverable errors are cached briefly per track', async () => {
  for (const failure of [
    () => new Response(null, { status: 500 }),
    () => new Response(null, { status: 503 }),
    () => Promise.reject(new DOMException('The operation timed out.', 'TimeoutError')),
  ]) {
    calls = [];
    cache = memoryCache();
    const covers = resolver();
    respond(tokenUrl, Response.json(tokenBody()));
    respond(trackUrl(trackId), failure);
    assert.equal((await covers.resolve(date, env)).kind, 'unavailable');
    clock += 4 * 60_000;
    assert.equal((await covers.resolve(date, env)).kind, 'unavailable');
    assert.equal(spotifyCalls().length, 2);
    clock += 2 * 60_000;
    respond(trackUrl(trackId), Response.json(spotifyTrack()));
    assert.equal((await covers.resolve(date, env)).kind, 'redirect');
    clock -= 6 * 60_000;
  }
});

test('a token endpoint that times out degrades without pausing other tracks for long', async () => {
  const covers = resolver();
  respond(tokenUrl, () => Promise.reject(new DOMException('timeout', 'TimeoutError')));
  assert.equal((await covers.resolve(date, env)).kind, 'unavailable');
  clock += 6 * 60_000;
  respond(tokenUrl, Response.json(tokenBody()));
  respond(trackUrl(trackId), Response.json(spotifyTrack()));
  assert.equal((await covers.resolve(date, env)).kind, 'redirect');
});

test('a 429 honours Retry-After and stops every Spotify request until it ends', async () => {
  const covers = resolver();
  respond(tokenUrl, Response.json(tokenBody()));
  respond(
    trackUrl(trackId),
    new Response(null, { status: 429, headers: { 'Retry-After': '83238' } }),
  );
  assert.equal((await covers.resolve(date, env)).kind, 'unavailable');

  // During the block no track, cached token or not, reaches Spotify.
  editions.set('2027-01-06', {
    status: 'found',
    track: { date: '2027-01-06', spotifyTrackId: otherId },
  });
  calls = [];
  clock += 23 * 3_600_000;
  assert.equal((await covers.resolve('2027-01-06', env)).kind, 'unavailable');
  assert.equal((await covers.resolve(date, env)).kind, 'unavailable');
  // Another instance in the same location sees the block through the Cache API.
  assert.equal((await resolver().resolve(date, env)).kind, 'unavailable');
  assert.deepEqual(spotifyCalls(), []);

  clock += 3_600_000;
  respond(tokenUrl, Response.json(tokenBody('synthetic-access-token-2')));
  respond(trackUrl(otherId), Response.json(spotifyTrack(otherId)));
  assert.equal((await covers.resolve('2027-01-06', env)).kind, 'redirect');
});

test('a 429 at the token endpoint also blocks, and Retry-After accepts an HTTP date', async () => {
  const covers = resolver();
  const until = new Date(clock + 2 * 3_600_000).toUTCString();
  respond(tokenUrl, new Response(null, { status: 429, headers: { 'Retry-After': until } }));
  assert.equal((await covers.resolve(date, env)).kind, 'unavailable');
  clock += 3_600_000;
  assert.equal((await covers.resolve(date, env)).kind, 'unavailable');
  assert.equal(spotifyCalls().length, 1);
});

test('a 429 without Retry-After still waits before trying again', async () => {
  const covers = resolver();
  respond(tokenUrl, Response.json(tokenBody()));
  respond(trackUrl(trackId), new Response(null, { status: 429 }));
  await covers.resolve(date, env);
  clock += 30_000;
  assert.equal((await covers.resolve(date, env)).kind, 'unavailable');
  assert.equal(spotifyCalls().length, 2);
});

test('simultaneous requests for the same edition share one Spotify request', async () => {
  const covers = resolver();
  let release;
  respond(tokenUrl, Response.json(tokenBody()));
  respond(
    trackUrl(trackId),
    () =>
      new Promise((resolve) => {
        release = () => resolve(Response.json(spotifyTrack()));
      }),
  );
  const pending = Array.from({ length: 5 }, () => covers.resolve(date, env));
  while (!release) await new Promise((resolve) => setTimeout(resolve, 1));
  release();
  const outcomes = await Promise.all(pending);
  assert.ok(outcomes.every((outcome) => outcome.url === image640));
  assert.equal(spotifyCalls().filter(({ url }) => url === trackUrl(trackId)).length, 1);
  assert.equal(spotifyCalls().filter(({ url }) => url === tokenUrl).length, 1);
});

test('a burst of distinct tracks is capped by a per-instance request budget', async () => {
  const covers = resolver();
  respond(tokenUrl, Response.json(tokenBody()));
  const total = coverLimits.budget + 5;
  const days = Array.from({ length: total }, (_, index) =>
    new Date(Date.UTC(2026, 0, 1 + index)).toISOString().slice(0, 10),
  );
  const ids = days.map((_, index) => `${'A'.repeat(19)}${String(index).padStart(3, '0')}`);
  for (const [index, day] of days.entries()) {
    editions.set(day, { status: 'found', track: { date: day, spotifyTrackId: ids[index] } });
    respond(trackUrl(ids[index]), Response.json(spotifyTrack(ids[index])));
  }
  const outcomes = [];
  for (const day of days) outcomes.push(await covers.resolve(day, env));
  assert.ok(coverLimits.budget >= 40, 'one history page must fit in the budget');
  assert.equal(outcomes.filter(({ kind }) => kind === 'redirect').length, coverLimits.budget);
  assert.ok(
    outcomes
      .slice(coverLimits.budget)
      .every(({ kind, cacheable }) => kind === 'unavailable' && cacheable === false),
  );
  for (const id of ids.slice(coverLimits.budget)) routes.delete(trackUrl(id));
});

test('a 429 while renewing the token after a 401 blocks for the full Retry-After', async () => {
  const covers = resolver();
  respond(tokenUrl, Response.json(tokenBody()));
  respond(trackUrl(trackId), new Response(null, { status: 401 }));
  respond(tokenUrl, new Response(null, { status: 429, headers: { 'Retry-After': '7200' } }));
  assert.equal((await covers.resolve(date, env)).kind, 'unavailable');
  clock += 30 * 60_000;
  const before = spotifyCalls().length;
  assert.equal((await covers.resolve(date, env)).kind, 'unavailable');
  assert.equal(spotifyCalls().length, before);
  assert.ok(await cache.match('https://daywave-covers.invalid/__covers-cache/v3/blocked'));
});

test('no lookup already under way calls Spotify after another one hits a 429', async () => {
  const covers = resolver();
  const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
  let releaseOther;
  let releaseToken;
  editions.set('2027-01-04', published(otherId));
  respond(tokenUrl, Response.json(tokenBody()));
  respond(trackUrl(otherId), () => new Promise((resolve) => (releaseOther = resolve)));
  respond(trackUrl(trackId), new Response(null, { status: 401 }));
  respond(tokenUrl, () => new Promise((resolve) => (releaseToken = resolve)));

  const other = covers.resolve('2027-01-04', env);
  await tick();
  const renewing = covers.resolve(date, env);
  await tick();
  releaseOther(new Response(null, { status: 429, headers: { 'Retry-After': '600' } }));
  assert.equal((await other).kind, 'unavailable');
  releaseToken(Response.json(tokenBody('synthetic-access-token-2')));
  assert.equal((await renewing).kind, 'unavailable');
  assert.equal(spotifyCalls().filter(({ url }) => url === trackUrl(trackId)).length, 1);
});

test('a relinked track is accepted when Spotify reports the requested id in linked_from', async () => {
  respond(tokenUrl, Response.json(tokenBody()));
  respond(
    trackUrl(trackId),
    Response.json({ ...spotifyTrack(otherId), linked_from: { id: trackId } }),
  );
  const outcome = await resolver().resolve(date, env);
  assert.equal(outcome.kind, 'redirect');
  assert.equal(outcome.url, image640);
});

test('an unexpected failure inside the resolver degrades to the fallback', async () => {
  const covers = resolver({
    findEdition: async () => {
      throw new Error('synthetic failure');
    },
  });
  const outcome = await covers.resolve(date, env);
  assert.equal(outcome.kind, 'unavailable');
  assert.equal(spotifyCalls().length, 0);
  assert.ok(logs.every((line) => !line.includes('synthetic failure')));
});

test('the switch accepts true in any letter case', async () => {
  for (const value of ['TRUE', ' True ']) {
    const outcome = await resolver().resolve(date, { ...env, COVERS_DISABLED: value });
    assert.equal(outcome.kind, 'unavailable');
  }
  assert.equal(calls.length, 0);
});

test('logs never contain credentials, tokens or Spotify bodies', async () => {
  respond(tokenUrl, Response.json(tokenBody('synthetic-access-token-secret')));
  respond(trackUrl(trackId), new Response(null, { status: 429, headers: { 'Retry-After': '10' } }));
  await resolver().resolve(date, env);
  cache = memoryCache();
  respond(
    tokenUrl,
    Response.json({ error: 'invalid_client', error_description: clientSecret }, { status: 401 }),
  );
  await resolver().resolve(date, env);
  const text = logs.join('\n');
  assert.ok(logs.length > 0);
  for (const secret of [
    clientId,
    clientSecret,
    'synthetic-access-token-secret',
    btoa(`${clientId}:${clientSecret}`),
    'invalid_client',
  ]) {
    assert.ok(!text.includes(secret), secret);
  }
});

test('responses expose no internal detail and redirect only to the image', async () => {
  const redirect = coverResponse({ kind: 'redirect', url: image640, maxAge: 1200 }, 'GET');
  assert.equal(redirect.status, 302);
  assert.equal(redirect.headers.get('location'), image640);
  // Only the visitor's browser may keep the image URL: never a shared cache.
  assert.equal(redirect.headers.get('cache-control'), 'private, max-age=1200');
  assert.equal(redirect.headers.get('referrer-policy'), 'no-referrer');
  assert.equal(redirect.headers.get('x-content-type-options'), 'nosniff');

  const missing = coverResponse({ kind: 'not-found' }, 'GET');
  assert.equal(missing.status, 404);
  assert.equal(missing.headers.get('cache-control'), 'public, max-age=300');
  assert.equal(await missing.text(), 'Not found');

  const unavailable = coverResponse({ kind: 'unavailable' }, 'GET');
  assert.equal(unavailable.status, 503);
  assert.equal(unavailable.headers.get('cache-control'), 'public, max-age=300');
  assert.equal(unavailable.headers.get('retry-after'), null);
  assert.equal(await unavailable.text(), 'Cover unavailable');

  const busy = coverResponse({ kind: 'unavailable', cacheable: false }, 'HEAD');
  assert.equal(busy.headers.get('cache-control'), 'no-store');
  assert.equal(busy.body, null);

  assert.throws(() =>
    coverResponse({ kind: 'redirect', url: 'https://evil.example/x', maxAge: 1 }, 'GET'),
  );
});

for (const lateStatus of [401, 429]) {
  test(`a late ${lateStatus} preserves the active Retry-After`, async () => {
    const covers = resolver();
    editions.set('2027-01-04', published(otherId));
    let finishTrack;
    let startTrack;
    const trackStarted = new Promise((resolve) => (startTrack = resolve));
    respond(tokenUrl, Response.json(tokenBody()));
    respond(trackUrl(trackId), () => {
      startTrack();
      return new Promise((resolve) => (finishTrack = resolve));
    });
    respond(
      trackUrl(otherId),
      new Response(null, { status: 429, headers: { 'Retry-After': '600' } }),
    );
    const pending = covers.resolve(date, env);
    await trackStarted;
    assert.equal((await covers.resolve('2027-01-04', env)).kind, 'unavailable');
    const before = spotifyCalls().length;
    finishTrack(new Response(null, { status: lateStatus, headers: { 'Retry-After': '10' } }));
    assert.equal((await pending).kind, 'unavailable');
    clock += 599_000;
    assert.equal((await covers.resolve(date, env)).kind, 'unavailable');
    assert.equal((await resolver().resolve(date, env)).kind, 'unavailable');
    assert.equal(spotifyCalls().length, before);
    clock += 1000;
    respond(tokenUrl, Response.json(tokenBody('renewed')));
    respond(trackUrl(trackId), Response.json(spotifyTrack()));
    assert.equal((await covers.resolve(date, env)).kind, 'redirect');
  });
}

test('each track attempt consumes budget, including the retry after a 401', async () => {
  const covers = resolver();
  respond(tokenUrl, Response.json(tokenBody()), Response.json(tokenBody('renewed')));
  for (let index = 0; index < coverLimits.budget; index++) {
    const day = new Date(Date.UTC(2027, 0, index + 5)).toISOString().slice(0, 10);
    const id = String(index).padStart(22, '0');
    editions.set(day, published(id));
    const responses = [Response.json(spotifyTrack(id))];
    if (index === 0 || index === coverLimits.budget - 2) {
      responses.unshift(new Response(null, { status: 401 }));
    }
    respond(trackUrl(id), ...responses);
    const outcome = await covers.resolve(day, env);
    assert.equal(outcome.kind, index < coverLimits.budget - 2 ? 'redirect' : 'unavailable');
  }
  assert.equal(
    spotifyCalls().filter(({ url }) => url.includes('/v1/tracks/')).length,
    coverLimits.budget,
  );
  assert.equal(spotifyCalls().filter(({ url }) => url === tokenUrl).length, 2);
});

test('a late 401 reuses the replacement token fetched by another lookup', async () => {
  const covers = resolver();
  editions.set('2027-01-04', published(otherId));
  let finishTrack;
  let startTrack;
  const trackStarted = new Promise((resolve) => (startTrack = resolve));
  respond(tokenUrl, Response.json(tokenBody()), Response.json(tokenBody('renewed')));
  respond(
    trackUrl(trackId),
    () => {
      startTrack();
      return new Promise((resolve) => (finishTrack = resolve));
    },
    Response.json(spotifyTrack()),
  );
  respond(
    trackUrl(otherId),
    new Response(null, { status: 401 }),
    Response.json(spotifyTrack(otherId)),
  );
  const pending = covers.resolve(date, env);
  await trackStarted;
  assert.equal((await covers.resolve('2027-01-04', env)).kind, 'redirect');
  finishTrack(new Response(null, { status: 401 }));
  assert.equal((await pending).kind, 'redirect');
  assert.equal(spotifyCalls().filter(({ url }) => url === tokenUrl).length, 2);
});

test('a special edition resolves only through its own date and identifier', async () => {
  const extraId = 'ext_concert00000';
  const lookups = [];
  const special = resolver({
    findEdition: async (...args) => {
      lookups.push(args);
      return args.length === 2 ? published(otherId) : { status: 'missing' };
    },
  });
  respond(tokenUrl, Response.json(tokenBody()));
  respond(trackUrl(otherId), Response.json(spotifyTrack(otherId)));
  assert.equal((await special.resolve(date, env, extraId)).kind, 'redirect');
  // The daily route never asks for a special edition, even when one exists on the same date.
  assert.deepEqual(await special.resolve(date, env), { kind: 'not-found' });
  assert.deepEqual(lookups, [[date, extraId], [date]]);
});

test('an invalid special edition identifier is rejected before any request', async () => {
  let looked = false;
  const special = resolver({
    findEdition: async () => {
      looked = true;
      return published();
    },
  });
  for (const value of ['', '_x', '../x', 'a/b', 'a'.repeat(101), 'ext x', null, 1]) {
    assert.deepEqual(await special.resolve(date, env, value), { kind: 'not-found' }, value);
  }
  assert.equal(looked, false);
  assert.deepEqual(calls, []);
});

test('a special edition keeps the covers disabled without credentials', async () => {
  assert.deepEqual(await resolver().resolve(date, {}, 'ext_concert00000'), { kind: 'unavailable' });
  assert.deepEqual(calls, []);
});
