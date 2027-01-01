# Despliegue en Cloudflare Workers

[English](DEPLOYMENT.md)

Daywave se publica como un Worker con assets estáticos en `https://daywave.club`. El dominio anterior, `https://daywave.matiasgaleano.dev`, redirige a él con un 301. La configuración vive en [`wrangler.jsonc`](wrangler.jsonc) y los valores públicos del build en [`deploy/production.json`](deploy/production.json).

## Cómo se sirve

- `npm run build` genera `dist/daywave/browser`, que Wrangler sube como assets. Cloudflare los sirve sin ejecutar código: las solicitudes a assets estáticos no tienen costo ni consumen las solicitudes del plan gratuito.
- [`worker/index.js`](worker/index.js) solo recibe lo que los assets no resuelven. `not_found_handling` no está definido, así que le llega toda petición que no coincide con un asset, navegaciones de navegador incluidas, con las mismas reglas: las rutas de Angular sin extensión (`/history`, `/tracks/AAAA-MM-DD`) reciben `index.html` con estado 200, sean de navegadores, lectores de enlaces o buscadores, también al recargar; los archivos inexistentes, por ejemplo un chunk de una versión anterior, reciben un 404 sin caché, aunque se abran desde la barra de direcciones. Así un chunk faltante nunca queda guardado como HTML con caché inmutable. No tiene estado. Las peticiones que llegan a él, como abrir `/history` directamente, cuentan en el plan de Workers (el gratuito incluye 100.000 por día); la página de inicio, los assets y la navegación dentro de la app no. Si se agota el límite diario, la carga directa de enlaces profundos falla hasta el día siguiente, mientras la página de inicio y los assets siguen funcionando.
- En `/es/...` y `/en/...` (inicio, `history` y `tracks/AAAA-MM-DD`) y en las páginas legales, el Worker fija `lang`, el título, la descripción y el locale, título y URL de Open Graph de ese idioma, más `canonical` y alternativas `hreflang` (`es`, `en` y `x-default` para la dirección sin prefijo). `/history` y `/tracks/AAAA-MM-DD` sin prefijo conservan la página estática y solo suman `canonical` y alternativas; `/` sale directo de los assets, así que la aplicación agrega su `canonical` y alternativas en el navegador. En toda dirección de edición, el Worker consulta el detalle de la API pública en UTC. Si está publicada y trae la nota del idioma de la página (`descriptionEn` para inglés y para las direcciones sin prefijo, `description` para `/es/`), escribe la X Player Card con el título, artista y año, y esa nota. La tarjeta solo necesita datos editoriales: la página nunca pide datos de Spotify. La imagen de la tarjeta es `/art/AAAA-MM-DD` (la tapa del disco), nunca una portada de Spotify. Las direcciones de edición sin prefijo conservan la tarjeta en inglés porque los posts de X enlazan a ellas. Ante una fecha no publicada, una nota ausente o un fallo de la API, devuelve los metadatos genéricos, así que nunca expone ediciones futuras.
- `/player/AAAA-MM-DD` sirve el iframe oficial de Spotify para una edición publicada. Consulta en ese momento la edición (UTC) y `GET {apiBaseUrl}/tracks/AAAA-MM-DD/spotify?timezone=UTC` (con una API anterior sin esa ruta, el `spotifyTrackId` de la edición) y usa el ID solo si `spotifyUrl` es exactamente `https://open.spotify.com/track/<id>`. La página lleva el ID, así que responde `Cache-Control: no-store`. Una edición no visible es `404`; si Spotify no la resuelve, una página breve propia (`503`, `no-store`) enlaza de vuelta a la edición. La página de la Player Card usa el código del generador de embeds y su CSP bloquea los scripts de la página. La tarjeta lo declara en 1280 × 800. Solo esa página permite que X o Twitter la enmarquen, mediante su CSP, y el iframe no inicia la reproducción automáticamente.
- `/listen/tracks/AAAA-MM-DD` y `/listen/extras/AAAA-MM-DD/{id}` son los enlaces «Escuchar en Spotify». Consultan la ruta de reproducción con `timezone=Pacific/Kiritimati` (la extraordinaria, sin zona horaria), validan el enlace como arriba y responden `302` a `https://open.spotify.com/track/<id>` con `Cache-Control: no-store`. Una edición no visible o una dirección inválida es `404`; si la reproducción no se puede resolver, la misma página breve (`503`) sin detalles del proveedor. El Worker no guarda en caché ni la respuesta de reproducción ni el ID: cada pedido consulta la API con `cache: 'no-store'`.
- `/covers/AAAA-MM-DD` resuelve la portada de una edición que ya es pública en alguna zona del mundo. Consulta la ruta de reproducción de la API con `timezone=Pacific/Kiritimati` (la misma regla del backend; con una API anterior sin esa ruta, el `spotifyTrackId` de la edición), usa el ID solo para esta consulta y llama solo a `GET https://api.spotify.com/v1/tracks/{id}` con un token de Client Credentials. Responde `302` a una imagen `https` de `i.scdn.co` o `image-cdn-XX.spotifycdn.com`, `404` para todo lo que no sea una edición visible y `503` cuando no puede resolver la portada; la página muestra entonces su respaldo. Cualquier otra ruta, ID arbitrario o URL se rechaza sin pedidos externos. Los bytes de las portadas no se guardan en el Worker. Una URL resuelta queda en memoria y en la caché de Cloudflare como máximo una hora (`coverCacheMaxAge` en `worker/covers.mjs`, el mínimo que sigue evitando una consulta a Spotify por vista dentro de la caché temporal de los Developer Terms de Spotify, IV.3(2)(a)), y la redirección es `private`, con un `max-age` que nunca supera la entrada del Worker, así que ninguna caché compartida la guarda. Las claves de caché son la edición (`v3/daily/AAAA-MM-DD`, `v3/extra/AAAA-MM-DD/{id}`), nunca el ID de Spotify; las entradas escritas con el límite anterior de 24 horas (`v2`) dejan de leerse y vencen solas; por eso, si cambia la referencia, la portada anterior sigue hasta que vence esa entrada. Una URL en caché solo se usa después de volver a confirmar que la edición es visible. Los fallos quedan en caché 5 minutos y las portadas ausentes, una hora. Ante un `429` de Spotify, la instancia no inicia pedidos de token ni de pista mientras dure el bloqueo conocido por `Retry-After` (hasta 7 días). Cada GET de pista, incluido el reintento tras un `401`, cuenta para el límite de 60 en 30 segundos por instancia. La deduplicación y el token también son por instancia. La Cache API guarda las portadas resueltas y una marca de bloqueo por ubicación de Cloudflare. La propagación de esa marca entre instancias depende de la caché y carece de coordinación global. Las tarjetas sociales nunca usan estas portadas.
- `/covers/extras/AAAA-MM-DD/{id}` hace lo mismo para una edición extraordinaria: consulta `GET {apiBaseUrl}/extras/AAAA-MM-DD/{id}/spotify` sin zona horaria (con una API anterior, la edición, que debe traer esa misma fecha y ese identificador) y solo entonces resuelve la portada, con las mismas cachés, límites y respaldo. `/covers/AAAA-MM-DD` solo consulta la edición diaria, así que nunca resuelve una extraordinaria de la misma fecha.
- `/art/AAAA-MM-DD` y `/art/extras/AAAA-MM-DD/{id}` son la imagen de las tarjetas sociales. Consultan `GET {apiBaseUrl}/tracks/AAAA-MM-DD/cover-art?timezone=UTC` (o la ruta de la extraordinaria), que solo responde por ediciones públicas, y sirven desde el propio dominio la tapa frontal de 500 px de ese release group en Cover Art Archive (JPEG o PNG, hasta 2 MB), con caché de un día en la caché del Worker y en el navegador. Sin disco confirmado, sin imagen o ante cualquier falla redirigen a `social-card.png` con caché de 5 minutos. Nada pasa por Spotify. El arte de redes de la API usa la misma ruta para la funda del vinilo.
- `/extras/AAAA-MM-DD/{id}` (con o sin `/es`, `/en`) recibe sus metadatos, canonical y alternativas de idioma como una edición, con `/art/extras/AAAA-MM-DD/{id}` como imagen y `/player/extras/AAAA-MM-DD/{id}` como reproductor de la Player Card. Una extraordinaria que no es pública conserva los metadatos genéricos.
- Un único origen público: `workers_dev` y `preview_urls` están deshabilitados.
- [`public/_headers`](public/_headers) define los encabezados de seguridad y la caché: archivos con hash de Angular (`*.js`, `*.css`) inmutables por un año, fuentes e imágenes por una semana, y `index.html`, `robots.txt`, `sitemap.xml` y el manifiesto con el valor predeterminado de Workers (`public, max-age=0, must-revalidate` con ETag), para que cada despliegue se vea de inmediato. Workers asigna los tipos MIME por extensión.

## Valores públicos

[`deploy/production.json`](deploy/production.json) es la única fuente del build productivo y queda en el bundle del navegador. No contiene secretos.

| Clave              | Uso                                                                                                                                              |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `siteUrl`          | Origen público. El build comprueba que coincida con `wrangler.jsonc`, la imagen de Open Graph de `src/index.html`, `robots.txt` y `sitemap.xml`. |
| `apiBaseUrl`       | URL HTTPS del output `ApiUrl` de `daywave-api`, con `/api` al final.                                                                             |
| `spotifyPlaylists` | Años desde 2027 y URLs públicas `https://open.spotify.com/playlist/<id>`. Un año nuevo es un cambio revisado a este archivo.                     |

`npm run build:check` usa una URL de validación aislada y no lee este archivo.

## Secretos

El workflow de despliegue usa credenciales como secretos del entorno `production` de GitHub, limitado a `main` y sin revisores: el merge autorizado del release es la aprobación. Los secretos de portadas del Worker viven en Cloudflare (ver abajo).

| Secreto                 | Valor                                                                                                                                                                                                                                                                                                                                                                 |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CLOUDFLARE_ACCOUNT_ID` | Account ID de la cuenta de Cloudflare que contiene las zonas `daywave.club` y `matiasgaleano.dev`.                                                                                                                                                                                                                                                                    |
| `CLOUDFLARE_API_TOKEN`  | Token propio (Custom token) con **Account › Workers Scripts › Edit** sobre esa cuenta más **Zone › Workers Routes › Edit** y **Zone › Zone › Read** solo sobre las zonas `daywave.club` y `matiasgaleano.dev` (la lectura permite que cada dominio propio resuelva su zona). Sin otros permisos ni zonas. Conviene fijarle vencimiento y rotarlo con el mismo script. |

### Secretos de portadas

`/covers` lee tres secretos opcionales del Worker en Cloudflare, fuera de GitHub y del repositorio. Sin los dos primeros, la ruta responde `503` sin pedidos externos y el sitio muestra sus portadas de respaldo.

| Secreto del Worker      | Valor                                                                                                          |
| ----------------------- | -------------------------------------------------------------------------------------------------------------- |
| `SPOTIFY_CLIENT_ID`     | Client ID de una app de Spotify dedicada a las portadas, con Client Credentials y sin autorización de usuario. |
| `SPOTIFY_CLIENT_SECRET` | Client secret de esa app.                                                                                      |
| `COVERS_DISABLED`       | Opcional. `true` apaga las portadas sin desplegar; la ruta responde `503` sin pedidos externos.                |

Configuralos con `npx wrangler secret put <NOMBRE>` desde la raíz del repositorio, nunca en `wrangler.jsonc`, `deploy/production.json` ni el workflow. Usá una app de Spotify propia para producción, distinta de la de trabajo local y de la sincronización de playlists. Para apagar las portadas, definí `COVERS_DISABLED` o borrá los secretos de Spotify (`npx wrangler secret delete <NOMBRE>`). Los navegadores pueden conservar hasta una hora una redirección que ya recibieron.

## Configuración inicial

1. Verificar que las zonas `daywave.club` y `matiasgaleano.dev` estén activas en Cloudflare y que ni `daywave.club` ni `daywave.matiasgaleano.dev` tengan un registro DNS existente: el dominio propio de Workers crea los registros y los certificados.
2. Crear el token del cuadro anterior en **My Profile › API Tokens › Create Token › Custom token**.
3. Desde WSL, en la raíz del repositorio, ejecutar `bash scripts/setup-github-secrets.sh`. Crea o ajusta el entorno `production` (solo `main`, sin revisores) y pide ambos valores sin eco.
4. Publicar antes el backend con el origen del sitio en CORS (ver [Dependencias del backend](#dependencias-del-backend)).
5. Integrar un `release/x.x.x` en `main`, con `version` de `package.json` igual a `x.x.x` (CI lo exige en el pull request). El primer despliegue crea el Worker `daywave` y su dominio.

## Despliegue automático

[`build-and-deploy.yml`](.github/workflows/build-and-deploy.yml) corre al integrar en `main` y, como alternativa, a mano desde `main`, sin inputs:

1. Instala, valida (lint, formato, tests), compila con `deploy/production.json` y verifica la distribución (`npm run verify:dist`: sin fixtures, source maps ni secretos, con los metadatos y la configuración esperados).
2. Comprueba que la API de producción acepta el origen del sitio por CORS (`scripts/verify-api-cors.mjs`) y se detiene antes de publicar si no lo acepta.
3. Publica con `wrangler deploy`, usando el commit como mensaje de la versión.
4. Verifica el sitio publicado con `scripts/verify-site.mjs` (rutas profundas, 404 de archivos, tipos MIME, caché, metadatos sin JavaScript y CORS de la API para el dominio), después de esperar con `scripts/wait-site.mjs` (hasta 5 minutos para el DNS y 5 para el certificado) a que el dominio resuelva en sus servidores autoritativos y responda por HTTPS. La verificación corre una sola vez, así que un error real del sitio falla en el momento. Si la verificación falla con el sitio ya publicado, corregir la causa y volver a ejecutar el workflow: el despliegue es idempotente y `release` corre cuando la verificación pasa.
5. [`release.yml`](.github/workflows/release.yml) crea el tag `v<versión de package.json>` y la release de GitHub con las notas de `CHANGELOG.md` cuando todavía no existen. La versión `0.0.0` no se publica.

Después de una release, [`sync-dev.yml`](.github/workflows/sync-dev.yml) abre el pull request de `main` hacia `dev`.

[`ci.yml`](.github/workflows/ci.yml) valida cada pull request hacia `dev` y `main` sin credenciales, y en un `release/x.x.x` que `package.json` tenga esa versión: lint, formato, tests, build productivo, verificación de la distribución, `wrangler deploy --dry-run` y la preview local con `verify-site`. [`branch-policy.yml`](.github/workflows/branch-policy.yml) controla el flujo de ramas.

## Validación local y preview

```sh
npm run preview          # build productivo, verify:dist y wrangler dev en http://127.0.0.1:8787
npm run verify:site      # en otra terminal, contra la preview
node scripts/verify-site.mjs https://daywave.club   # contra el sitio publicado
```

La preview usa la API real. El backend debe permitir el origen del navegador por CORS: la preview local (`http://127.0.0.1:8787`) no figura en la lista productiva, así que en local la API solo responde a recorridos que reenvíen las solicitudes.

## Rollback

- **Versión anterior del Worker:** `npx wrangler deployments list` y `npx wrangler rollback [version-id]` con `wrangler login` o un token con los permisos anteriores, o **Workers & Pages › daywave › Deployments › Rollback** en el panel. Es inmediato y no requiere build.
- **Corrección definitiva:** un nuevo `release/x.x.x` hacia `main` con el arreglo o la reversión. Un rollback manual queda reemplazado por el siguiente despliegue automático.
- Los assets de cada versión se publican completos, así que volver a una versión anterior no mezcla archivos.

## Subdominio

`routes` declara `daywave.club` y `daywave.matiasgaleano.dev` como dominios propios (`custom_domain: true`). Cloudflare administra sus registros DNS y certificados, y cada despliegue deja exactamente los dominios listados: uno agregado solo desde el panel se elimina en el siguiente despliegue. `daywave.matiasgaleano.dev` sigue declarado para conservar su registro y su certificado; la zona `matiasgaleano.dev` lo redirige con un 301 a `https://daywave.club` conservando ruta y query (Redirect Rule, corre antes del Worker). En la zona `daywave.club`, `www` es un registro de relleno con proxy (`A 192.0.2.1`) y una Redirect Rule lo envía con un 301 al apex. Para retirar un dominio, quitar la entrada y desplegar, o eliminarlo en **Workers & Pages › daywave › Settings › Domains & Routes**.

## Dependencias del backend

- `corsAllowedOrigins` de `daywave-api` (`deploy/production.json`) debe incluir `https://daywave.club`, sin barra final.
- Si cambia la URL de la API, actualizar `apiBaseUrl` y publicar un release del frontend.
- El release que publica `/datos-de-spotify` y `/spotify-data` sale solo después de la limpieza de datos de Spotify de la API (`spotify-purge` con `--verify` en 0) y de borrar los archivos legados `spotify-links.json`: la página afirma que Daywave no guarda datos de Spotify. Su frase sobre copias de seguridad vale solo si las copias bajo demanda hechas antes de la limpieza se borran, y la ventana de recuperación a un punto en el tiempo vence, a más tardar el 31 de enero de 2027.
