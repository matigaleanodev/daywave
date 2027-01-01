// Comprueba el contrato HTTP del sitio servido por Workers: rutas profundas, 404 de archivos,
// tipos MIME, caché y metadatos sin JavaScript. Sirve para la preview local y para el sitio
// publicado. Uso: node scripts/verify-site.mjs [origen]  (por defecto http://127.0.0.1:8787)
import { readdirSync, readFileSync } from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import { fileURLToPath } from 'node:url';

const origin = (process.argv[2] ?? 'http://127.0.0.1:8787').replace(/\/$/, '');
const workspace = fileURLToPath(new URL('../', import.meta.url));
const { siteUrl, apiBaseUrl } = JSON.parse(
  readFileSync(`${workspace}deploy/production.json`, 'utf8'),
);
const browser = `${workspace}dist/daywave/browser`;
const built = readdirSync(browser);
const main = built.find((name) => /^main-[\w-]+\.js$/.test(name));
const styles = built.find((name) => /^styles-[\w-]+\.css$/.test(name));
const failures = [];
const navigate = { 'Sec-Fetch-Mode': 'navigate', Accept: 'text/html' };
const immutable = 'public, max-age=31536000, immutable';
const revalidate = 'public, max-age=0, must-revalidate';

// node:http en lugar de fetch: fetch reemplaza Sec-Fetch-Mode por `cors`, y acá importa enviar
// exactamente las cabeceras de cada variante (navegación o lector sin Sec-Fetch).
function get(url, headers, method = 'GET') {
  const client = url.startsWith('https:') ? https : http;
  return new Promise((resolve, reject) => {
    client
      .request(url, { method, headers }, (response) => {
        const chunks = [];
        response.on('data', (chunk) => chunks.push(chunk));
        response.on('end', () =>
          resolve({
            status: response.statusCode,
            headers: response.headers,
            body: Buffer.concat(chunks).toString('utf8'),
          }),
        );
        response.on('error', reject);
      })
      .on('error', reject)
      .setTimeout(15000, function () {
        this.destroy(new Error('sin respuesta en 15 s'));
      })
      .end();
  });
}

async function check(path, expected, headers = {}, label = '', method = 'GET') {
  const name = label ? `${path} (${label})` : path;
  let response;
  try {
    response = await get(origin + path, headers, method);
  } catch (error) {
    failures.push(`${name}: ${error.message}`);
    return null;
  }
  const problems = [];
  if (response.status !== expected.status) problems.push(`estado ${response.status}`);
  const type = response.headers['content-type'] ?? '';
  if (expected.type && !type.startsWith(expected.type)) problems.push(`tipo ${type}`);
  const cache = response.headers['cache-control'] ?? '';
  if (expected.cache && cache !== expected.cache) problems.push(`caché ${cache}`);
  if (response.headers['x-content-type-options'] !== 'nosniff') problems.push('sin nosniff');
  if (problems.length) failures.push(`${name}: ${problems.join(', ')}`);
  return response;
}

const reader = { 'User-Agent': 'facebookexternalhit/1.1' };
const variants = [
  [navigate, 'navegación'],
  [reader, 'lector'],
];

const page = { status: 200, type: 'text/html', cache: revalidate };
const edition = '/tracks/2027-01-05';
// Una edición extraordinaria inexistente: el Worker la deja con metadatos genéricos en su idioma.
const extra = '/es/extras/2027-01-05/ext_verificacion';
const routes = [
  '/',
  '/history',
  edition,
  extra,
  '/history/',
  '/ruta-inexistente',
  '/en',
  '/es/history',
  '/datos-de-spotify',
  '/spotify-data',
];
for (const path of routes) {
  // Navegador y lector de enlaces sin cabeceras Sec-Fetch: los dos reciben index.html completo.
  for (const [headers, label] of variants) {
    const response = await check(
      path,
      path === edition || path === extra ? { ...page, cache: undefined } : page,
      headers,
      label,
    );
    if (!response || response.status !== 200) continue;
    if (!response.body.trim()) {
      failures.push(`${path} (${label}): cuerpo vacío`);
      continue;
    }
    if (response.headers['content-security-policy'] !== "frame-ancestors 'none'") {
      failures.push(`${path} (${label}): CSP sin protección de enmarcado`);
    }
    const player =
      path === edition && response.body.includes('<meta name="twitter:card" content="player"');
    const cache = player ? 'public, max-age=60' : revalidate;
    if (response.headers['cache-control'] !== cache && path === edition) {
      failures.push(`${path} (${label}): caché incorrecta`);
    }
    const tags = player
      ? [
          `<meta property="og:url" content="${siteUrl}${edition}"`,
          `<meta name="twitter:player" content="${siteUrl}${edition.replace('/tracks/', '/player/')}"`,
        ]
      : [
          `<meta property="og:image" content="${siteUrl}/social-card.png"`,
          '<meta name="twitter:card" content="summary_large_image"',
        ];
    // Las direcciones con idioma llegan con su `lang` y su canonical sin depender de JavaScript.
    const language = path.match(/^\/(es|en)(?:\/|$)/)?.[1];
    if (language) {
      tags.push(
        `<html lang="${language === 'es' ? 'es-AR' : 'en'}"`,
        `<link rel="canonical" href="${siteUrl}${path}"`,
      );
    }
    for (const tag of tags) {
      if (!response.body.includes(tag)) failures.push(`${path} (${label}): falta ${tag}`);
    }
  }
}

for (const [path, expected] of [
  [`/${main}`, { status: 200, type: 'text/javascript', cache: immutable }],
  [`/${styles}`, { status: 200, type: 'text/css', cache: immutable }],
  ['/fonts/newsreader-latin.woff2', { status: 200, type: 'font/woff2' }],
  ['/favicon.svg', { status: 200, type: 'image/svg+xml' }],
  ['/favicon-32.png', { status: 200, type: 'image/png' }],
  ['/apple-touch-icon.png', { status: 200, type: 'image/png' }],
  ['/social-card.png', { status: 200, type: 'image/png' }],
  ['/site.webmanifest', { status: 200, type: 'application/manifest+json', cache: revalidate }],
  ['/robots.txt', { status: 200, type: 'text/plain', cache: revalidate }],
  ['/sitemap.xml', { status: 200, type: 'application/xml', cache: revalidate }],
]) {
  await check(path, expected);
}

// El Worker también atiende HEAD en las rutas de Angular.
await check('/history', page, reader, 'HEAD', 'HEAD');

// Un archivo inexistente (como un chunk de otra versión) no puede recibir index.html con caché
// inmutable, tampoco al abrirlo desde la barra de direcciones.
const missing = { status: 404, type: 'text/plain', cache: 'no-store' };
for (const path of ['/chunk-INEXISTENTE.js', '/fonts/inexistente.woff2']) {
  for (const [headers, label] of variants) await check(path, missing, headers, label);
}

// /covers solo acepta una fecha, o una fecha y un identificador bajo /covers/extras: cualquier otra
// ruta es 404 sin consultar a nadie ni cargar la app.
const noCover = { status: 404, type: 'text/plain', cache: 'public, max-age=300' };
for (const path of [
  '/covers',
  '/covers/nada',
  '/covers/2027-01-05/extra',
  '/covers/extras/2027-01-05',
  '/covers/extras/2027-01-05/_invalida',
]) {
  const response = await check(path, noCover);
  if (response && response.headers['x-robots-tag'] !== 'noindex') {
    failures.push(`${path}: sin X-Robots-Tag noindex`);
  }
}

// /listen solo acepta una fecha, o una fecha y un identificador bajo /listen/extras: cualquier otra
// ruta es 404 sin caché y sin consultar a la API.
for (const path of ['/listen', '/listen/nada', '/listen/tracks/2027-02-30', '/listen/extras/x/y']) {
  await check(path, { status: 404, type: 'text/plain', cache: 'no-store' });
}

// /art solo acepta una fecha, o una fecha y un identificador bajo /art/extras: cualquier otra ruta
// es 404 sin caché y sin consultar a la API ni a Cover Art Archive.
for (const path of ['/art', '/art/nada', '/art/2027-02-30', '/art/extras/2027-01-05']) {
  await check(path, { status: 404, type: 'text/plain', cache: 'no-store' });
}

// Contra el sitio publicado, la API tiene que aceptar su origen por CORS.
if (origin === siteUrl) {
  try {
    const response = await fetch(`${apiBaseUrl}/tracks?limit=1`, { headers: { Origin: siteUrl } });
    const allowed = response.headers.get('access-control-allow-origin');
    if (!response.ok || allowed !== siteUrl) {
      failures.push(`API: estado ${response.status}, Access-Control-Allow-Origin ${allowed}`);
    }
  } catch (error) {
    failures.push(`API: ${error.message}`);
  }
}

if (failures.length) {
  console.error(`Fallas en ${origin}:\n${failures.map((line) => `- ${line}`).join('\n')}`);
  process.exit(1);
}
console.log(`Sitio verificado en ${origin}.`);
