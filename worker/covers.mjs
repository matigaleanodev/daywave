// Portadas bajo demanda (decisión T-4): `/covers/:date` resuelve la portada de una edición pública
// (y `/covers/extras/:date/:id`, la de una edición extraordinaria) con la Web API de Spotify y
// responde una redirección a la imagen. Nada se guarda de forma permanente: el token y los bloqueos
// viven en la memoria de la instancia, y la URL de la imagen, como máximo `coverCacheMaxAge` (1 h),
// en la memoria, en la Cache API de la ubicación y en el navegador. Las claves son la edición,
// nunca el ID de Spotify, que llega resuelto en el momento por el endpoint de reproducción de la
// API y se descarta tras la consulta.

const TOKEN_URL = 'https://accounts.spotify.com/api/token';
const TRACK_URL = 'https://api.spotify.com/v1/tracks/';
const spotifyId = /^[A-Za-z0-9]{22}$/;
/** Identificador público de una edición extraordinaria, igual que lo valida la API. */
export const extraIdPattern = /^ext_[A-Za-z0-9_-]{12}$/;
const imageHost = /^(?:i\.scdn\.co|image-cdn-[a-z]{2}\.spotifycdn\.com)$/;
const preferredWidth = 640;

const minute = 60_000;

/**
 * Máximo que la URL de una portada resuelta puede quedar en caché, en cualquier lugar (memoria,
 * Cache API de la ubicación y navegador): 1 h. Developer Terms de Spotify IV.3(2)(a): caché local
 * temporal de portadas solo en la medida estrictamente necesaria para el rendimiento; IV.3(1)(a):
 * borrado pronto. Una hora sigue evitando una consulta a Spotify por cada vista de la edición o
 * del historial; subirlo exige revisar ese respaldo.
 */
export const coverCacheMaxAge = 60 * minute;

export const coverLimits = Object.freeze({
  /** Caché temporal de la URL de la imagen: `coverCacheMaxAge`. */
  resolvedTtl: coverCacheMaxAge,
  /**
   * Navegador: el mismo máximo, y nunca más allá del vencimiento de la entrada del Worker. La
   * redirección es `private`: ninguna caché compartida guarda la URL.
   */
  browserMaxAge: coverCacheMaxAge / 1000,
  /** Errores recuperables (5xx, timeouts, respuestas inválidas). */
  retryTtl: 5 * minute,
  /** Pista inexistente o sin imágenes en Spotify. */
  missingTtl: 60 * minute,
  /** Credenciales rechazadas o endpoint no permitido (401 tras renovar, 403, token 400/401). */
  pauseTtl: 10 * minute,
  defaultRetryAfter: 60,
  maxRetryAfter: 7 * 24 * 3600,
  tokenMargin: minute,
  tokenTimeout: 2000,
  trackTimeout: 2500,
  /** Presupuesto de consultas de pista por instancia. */
  budget: 60,
  budgetWindow: 30_000,
  memoryEntries: 500,
});

const securityHeaders = {
  'Strict-Transport-Security': 'max-age=31536000',
  'X-Content-Type-Options': 'nosniff',
  'X-Robots-Tag': 'noindex',
};

export function isCoverImage(value) {
  if (typeof value !== 'string' || !URL.canParse(value)) return false;
  const url = new URL(value);
  return (
    url.protocol === 'https:' &&
    imageHost.test(url.hostname) &&
    !url.port &&
    !url.username &&
    !url.password
  );
}

export function coverResponse(outcome, method) {
  const body = (text) => (method === 'HEAD' ? null : text);
  if (outcome.kind === 'redirect') {
    if (!isCoverImage(outcome.url)) throw new TypeError('Invalid cover redirect');
    return new Response(null, {
      status: 302,
      headers: {
        ...securityHeaders,
        Location: outcome.url,
        'Cache-Control': `private, max-age=${outcome.maxAge}`,
        'Referrer-Policy': 'no-referrer',
      },
    });
  }
  const missing = outcome.kind === 'not-found';
  return new Response(body(missing ? 'Not found' : 'Cover unavailable'), {
    status: missing ? 404 : 503,
    headers: {
      ...securityHeaders,
      'Cache-Control': outcome.cacheable === false ? 'no-store' : 'public, max-age=300',
      'Content-Type': 'text/plain; charset=utf-8',
    },
  });
}

function isCalendarDate(date) {
  return (
    typeof date === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    Number.isFinite(Date.parse(date)) &&
    new Date(date).toISOString().slice(0, 10) === date
  );
}

function credentials(env) {
  const id = env?.SPOTIFY_CLIENT_ID?.trim();
  const secret = env?.SPOTIFY_CLIENT_SECRET?.trim();
  return id && secret ? { id, secret } : null;
}

/** Retry-After en segundos o como fecha HTTP; sin valor útil, un minuto. */
function retryAfterMs(response, now) {
  const value = response.headers.get('Retry-After')?.trim() ?? '';
  let seconds = /^\d+$/.test(value) ? Number(value) : NaN;
  if (!Number.isFinite(seconds) && value) seconds = (Date.parse(value) - now) / 1000;
  if (!Number.isFinite(seconds) || seconds <= 0) seconds = coverLimits.defaultRetryAfter;
  return Math.min(seconds, coverLimits.maxRetryAfter) * 1000;
}

function pickImage(images) {
  const valid = (Array.isArray(images) ? images : []).filter((image) => isCoverImage(image?.url));
  if (!valid.length) return null;
  const width = (image) => (Number.isInteger(image.width) ? image.width : preferredWidth);
  const fitting = valid.filter((image) => width(image) <= preferredWidth);
  const pool = fitting.length ? fitting : valid;
  return pool.reduce((best, image) =>
    fitting.length
      ? width(image) > width(best)
        ? image
        : best
      : width(image) < width(best)
        ? image
        : best,
  ).url;
}

const unavailable = (cacheable = true) => ({
  kind: 'unavailable',
  ...(!cacheable && { cacheable }),
});
const notFound = () => ({ kind: 'not-found' });

/**
 * @param {object} options
 * @param {(date: string, extraId?: string) => Promise<{status: 'found', track?: {spotifyTrackId?: string}, trackId?: () => Promise<string | null>} | {status: 'missing' | 'failed'}>} options.findEdition
 *   Edición pública según la API de Daywave: la diaria de la fecha o, con `extraId`, esa edición
 *   extraordinaria. Es la única fuente de visibilidad y no consulta Spotify. El ID de pista llega
 *   en `track.spotifyTrackId` (API vieja) o se pide con `trackId()` solo si la portada no está en
 *   caché. El ID solo se usa para esta consulta: no entra en ninguna caché ni en los registros.
 * @param {typeof fetch} [options.fetch]
 * @param {Cache} [options.cache] Cache API de la ubicación; sin ella, solo memoria.
 * @param {string} [options.cacheBase] Prefijo de las claves; en producción, el origen del sitio.
 * @param {() => number} [options.now]
 * @param {(entry: object) => void} [options.log] Recibe solo resultados y códigos HTTP.
 */
export function createCoverResolver({
  findEdition,
  fetch = globalThis.fetch,
  cache,
  cacheBase = 'https://daywave-covers.invalid',
  now = Date.now,
  log = () => {},
}) {
  // v3: claves por edición con el máximo de 1 h. Las entradas v2 (hasta 24 h) y v1 (por ID de
  // pista) dejan de leerse y vencen solas.
  const cacheKey = (key) => new Request(`${cacheBase}/__covers-cache/v3/${key}`);
  const resolved = new Map();
  const failures = new Map();
  const inflight = new Map();
  const budget = [];
  let token = null;
  let tokenRequest = null;
  let pausedUntil = 0;
  let rateLimitedUntil = 0;
  let blockWrite = Promise.resolve();

  const remember = (map, key, value) => {
    map.delete(key);
    map.set(key, value);
    if (map.size > coverLimits.memoryEntries) map.delete(map.keys().next().value);
  };

  async function cacheGet(key) {
    try {
      return (await cache?.match(cacheKey(key))) ?? null;
    } catch {
      return null;
    }
  }

  async function cachePut(key, body, until) {
    const seconds = Math.floor((until - now()) / 1000);
    if (!cache || seconds <= 0) return;
    try {
      await cache.put(
        cacheKey(key),
        new Response(body, {
          headers: { 'Cache-Control': `max-age=${seconds}`, 'X-Until': String(until) },
        }),
      );
    } catch {
      // La caché acelera; si falla, la resolución sigue igual.
    }
  }

  const isPaused = () => Math.max(pausedUntil, rateLimitedUntil) > now();

  async function blocked() {
    if (isPaused()) return true;
    const marker = await cacheGet('blocked');
    rateLimitedUntil = Math.max(rateLimitedUntil, Number(marker?.headers.get('X-Until')) || 0);
    return isPaused();
  }

  async function block(response, stage) {
    const until = now() + retryAfterMs(response, now());
    log({
      event: 'cover',
      outcome: 'rate-limited',
      stage,
      retryAfter: Math.round((until - now()) / 1000),
    });
    if (until > rateLimitedUntil) {
      rateLimitedUntil = until;
      // Serialize writes from this instance so a shorter marker cannot finish last.
      blockWrite = blockWrite.then(async () => {
        const marker = await cacheGet('blocked');
        rateLimitedUntil = Math.max(rateLimitedUntil, Number(marker?.headers.get('X-Until')) || 0);
        await cachePut('blocked', '', rateLimitedUntil);
      });
      await blockWrite;
    }
    return unavailable();
  }

  function pause(reason) {
    pausedUntil = Math.max(pausedUntil, now() + coverLimits.pauseTtl);
    log({ event: 'cover', outcome: 'paused', reason });
    return unavailable();
  }

  function hasBudget() {
    const since = now() - coverLimits.budgetWindow;
    while (budget.length && budget[0] <= since) budget.shift();
    return budget.length < coverLimits.budget;
  }

  async function requestToken({ id, secret }) {
    let response;
    try {
      response = await fetch(TOKEN_URL, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${btoa(`${id}:${secret}`)}`,
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
        },
        body: 'grant_type=client_credentials',
        redirect: 'manual',
        signal: AbortSignal.timeout(coverLimits.tokenTimeout),
      });
    } catch {
      return { outcome: 'retry', reason: 'token-timeout' };
    }
    if (response.status === 429) return { outcome: 'blocked', response };
    if (response.status === 400 || response.status === 401)
      return { outcome: 'pause', reason: `token-${response.status}` };
    if (!response.ok) return { outcome: 'retry', reason: `token-${response.status}` };
    const body = await response.json().catch(() => null);
    const expires = body?.expires_in;
    if (
      typeof body?.access_token !== 'string' ||
      !body.access_token ||
      body.token_type?.toLowerCase() !== 'bearer' ||
      !Number.isFinite(expires) ||
      expires <= 0
    ) {
      return { outcome: 'retry', reason: 'token-invalid' };
    }
    return {
      value: body.access_token,
      expires: now() + Math.max(expires * 1000 - coverLimits.tokenMargin, 0),
    };
  }

  async function accessToken(secrets) {
    if (token && token.expires > now()) return token;
    tokenRequest ??= requestToken(secrets)
      .then((result) => {
        if (result.value) token = result;
        return result;
      })
      .finally(() => {
        tokenRequest = null;
      });
    return tokenRequest;
  }

  async function fetchTrack(id, accessValue) {
    try {
      return await fetch(TRACK_URL + id, {
        headers: { Authorization: `Bearer ${accessValue}`, Accept: 'application/json' },
        redirect: 'manual',
        signal: AbortSignal.timeout(coverLimits.trackTimeout),
      });
    } catch {
      return null;
    }
  }

  const failed = (key, outcome, ttl, reason) => {
    remember(failures, key, { outcome, until: now() + ttl });
    log({ event: 'cover', outcome: outcome.kind, reason });
    return outcome;
  };

  function overBudget() {
    log({ event: 'cover', outcome: 'over-budget' });
    return unavailable(false);
  }

  async function lookup(key, id, secrets) {
    let response;
    for (let attempt = 0; attempt < 2; attempt++) {
      if (isPaused()) return unavailable();
      if (!hasBudget()) return overBudget();

      const credential = await accessToken(secrets);
      if (credential.outcome === 'blocked') return block(credential.response, 'token');
      if (isPaused()) return unavailable();
      if (credential.outcome === 'pause') return pause(credential.reason);
      if (credential.outcome === 'retry') {
        if (attempt > 0) return pause('track-401');
        return failed(key, unavailable(), coverLimits.retryTtl, credential.reason);
      }

      if (!hasBudget()) return overBudget();
      budget.push(now());
      response = await fetchTrack(id, credential.value);
      if (response?.status !== 401) break;

      // A late 401 for an older credential must leave its replacement intact.
      if (token === credential) token = null;
      if (attempt > 0 && !isPaused()) return pause('track-401');
    }
    if (response?.status === 401) return unavailable();
    if (!response) return failed(key, unavailable(), coverLimits.retryTtl, 'track-timeout');
    if (response.status === 429) return block(response, 'track');
    if (response.status === 403) return pause('track-403');
    if (response.status === 400 || response.status === 404) {
      return failed(key, notFound(), coverLimits.missingTtl, `track-${response.status}`);
    }
    if (response.status !== 200) {
      return failed(key, unavailable(), coverLimits.retryTtl, `track-${response.status}`);
    }
    const body = await response.json().catch(() => null);
    if (
      !body ||
      typeof body !== 'object' ||
      (body.id !== id && body.linked_from?.id !== id) ||
      typeof body.album !== 'object' ||
      !body.album
    ) {
      return failed(key, unavailable(), coverLimits.retryTtl, 'track-invalid');
    }
    const url = pickImage(body.album.images);
    if (!url) {
      const hasImages = Array.isArray(body.album.images) && body.album.images.length > 0;
      return hasImages
        ? failed(key, unavailable(), coverLimits.retryTtl, 'track-invalid-image')
        : failed(key, notFound(), coverLimits.missingTtl, 'track-without-image');
    }
    const until = now() + coverLimits.resolvedTtl;
    remember(resolved, key, { url, until });
    failures.delete(key);
    await cachePut(key, url, until);
    log({ event: 'cover', outcome: 'resolved' });
    return redirect(url, until);
  }

  const redirect = (url, until) => ({
    kind: 'redirect',
    url,
    maxAge: Math.max(1, Math.min(coverLimits.browserMaxAge, Math.floor((until - now()) / 1000))),
  });

  async function cached(key) {
    const memory = resolved.get(key);
    if (memory && memory.until > now()) return redirect(memory.url, memory.until);
    const entry = await cacheGet(key);
    const until = Number(entry?.headers.get('X-Until'));
    if (entry && until > now()) {
      const url = await entry.text();
      if (isCoverImage(url)) {
        remember(resolved, key, { url, until });
        return redirect(url, until);
      }
    }
    return null;
  }

  return {
    /** Sin `extraId`, solo la edición diaria de la fecha; nunca una extraordinaria del mismo día. */
    async resolve(date, env, extraId) {
      try {
        return await resolveCover(date, env, extraId);
      } catch {
        log({ event: 'cover', outcome: 'error' });
        return unavailable();
      }
    },
  };

  async function resolveCover(date, env, extraId) {
    if (!isCalendarDate(date)) return notFound();
    if (extraId !== undefined && !(typeof extraId === 'string' && extraIdPattern.test(extraId))) {
      return notFound();
    }
    const secrets = credentials(env);
    const disabled =
      String(env?.COVERS_DISABLED ?? '')
        .trim()
        .toLowerCase() === 'true';
    if (disabled || !secrets) return unavailable();

    // Visibilidad primero, siempre: ninguna entrada de caché responde por una fecha no pública.
    const edition = await (extraId === undefined ? findEdition(date) : findEdition(date, extraId));
    if (edition.status === 'failed') return unavailable();
    if (edition.status !== 'found') return notFound();
    const legacyId = edition.track?.spotifyTrackId;
    if (legacyId !== undefined && !(typeof legacyId === 'string' && spotifyId.test(legacyId))) {
      return notFound();
    }

    // La edición es la clave: el ID de Spotify no se guarda en ninguna caché. Una portada en caché
    // se sirve sin resolver la pista: cada vista no se convierte en consultas a Spotify.
    const key = extraId === undefined ? `daily/${date}` : `extra/${date}/${extraId}`;
    const hit = await cached(key);
    if (hit) return hit;
    const failure = failures.get(key);
    if (failure && failure.until > now()) return failure.outcome;
    if (await blocked()) return unavailable();

    const id = legacyId ?? (typeof edition.trackId === 'function' ? await edition.trackId() : null);
    if (typeof id !== 'string' || !spotifyId.test(id)) return unavailable(false);

    let pending = inflight.get(key);
    if (!pending) {
      pending = lookup(key, id, secrets).finally(() => inflight.delete(key));
      inflight.set(key, pending);
    }
    return pending;
  }
}
