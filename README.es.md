# Daywave

[![CI](https://img.shields.io/github/actions/workflow/status/matigaleanodev/daywave/ci.yml?style=flat-square&label=CI)](https://github.com/matigaleanodev/daywave/actions/workflows/ci.yml)
![Versión](https://img.shields.io/badge/versi%C3%B3n-1.3.0-blue?style=flat-square)
![Angular](https://img.shields.io/badge/Angular-22-DD0031?style=flat-square&logo=angular&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-6.0-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)
![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers-F38020?style=flat-square&logo=cloudflare&logoColor=white)

[English](README.md) · [Registro de cambios](CHANGELOG.es.md)

Frontend público de descubrimiento musical: una canción diaria compartida, una breve explicación, enlaces a Spotify e historial cronológico. El [diseño de Edición diaria](DESIGN.md) documenta la marca y sus recursos.

## Desarrollo

Usar el Node.js indicado en `.nvmrc` y npm 11.

```sh
nvm use
npm ci
npm start
```

Abrir `http://localhost:4200`. El entorno de desarrollo consume `http://localhost:3000/api`. Serví `daywave-api` por HTTP en el puerto 3000 y habilitá el origen `http://localhost:4200` en CORS. Para usar otro puerto o una API desplegada, ajustá `apiBaseUrl` en `src/environments/environment.development.ts`. El comando `npm run invoke` del backend ejecuta el handler Lambda directamente y no levanta un servidor HTTP.

```sh
npm run start:fixtures
```

Este modo local separado intercepta los endpoints de canciones y de ediciones extraordinarias. Sus canciones, fechas y portadas originales de ejemplo son ficticias y llevan un aviso de demostración. La demo oculta los enlaces ficticios a Spotify e incluye canciones con y sin portada, con nota en uno, ambos o ningún idioma, y títulos largos, acentuados y en otros alfabetos. Abrí `/?fixture=empty` o `/history?fixture=empty` para probar los estados sin publicación e historial vacío, y `/?fixture=prelaunch` para ver el prelanzamiento sin depender de la fecha del dispositivo (fuera de ese parámetro, el modo fixtures ignora la fecha de estreno). Usá `?fixture=error` en la ruta para simular HTTP 500. Las ediciones extraordinarias de ejemplo aparecen en `/history` (dos el 3 de febrero y una más tras «Cargar más canciones») y en `/extras/2027-02-03/ext_fixture00001`; `?fixture=extras-error` simula la falla de `/extras` con el historial diario intacto y `?fixture=no-extras`, una API que todavía no tiene la ruta. Los fixtures y sus recursos quedan fuera del build de producción.

```sh
npm run lint
npm run format:check
npm test
npm run build:check
```

`npm run format` aplica formato y `npm run test:watch` activa el modo observación. GitHub Actions ejecuta las mismas comprobaciones. `build:check` compila la configuración de producción con una URL de validación aislada y deja la salida en `.tmp/production-check/browser`.

## Arquitectura

Angular 22 standalone, TypeScript strict, SCSS, rutas lazy con Angular Router y HttpClient. Signals readonly exponen el estado de las vistas; computed deriva valores. RxJS combina cambios de ruta y reintentos, cancela solicitudes HTTP obsoletas y convierte respuestas a signals readonly. Componentes con OnPush e inject(). Sin librería de componentes, SSR ni reproductor propio. El único script de terceros es el iFrame API oficial de Spotify, cargado a pedido (ver [Reproductor de Spotify](#reproductor-de-spotify)).

| Ruta                      | Vista                                                   |
| ------------------------- | ------------------------------------------------------- |
| `/`                       | Canción del día, carga, error y ausencia de publicación |
| `/history`                | Historial descendente con carga incremental             |
| `/tracks/:date`           | Canción de una fecha o estado sin publicación           |
| `/extras/:date/:id`       | Edición extraordinaria, sin número de edición           |
| `/privacidad`, `/privacy` | Política de privacidad en español e inglés              |
| `/terminos`, `/terms`     | Términos de uso en español e inglés                     |
| `/es/...`, `/en/...`      | Inicio, historial y ediciones en un idioma fijo         |

`src/app/core` contiene el contrato tipado y la validación de respuestas; `pages`, las vistas enrutadas; `shared`, la portada y la presentación completa de una canción. `src/app/dev` y `dev-assets` contienen fixtures locales. El selector de tema sigue al sistema por defecto y guarda una elección explícita de Claro u Oscuro. `src/app/core/i18n` contiene los diccionarios en español e inglés y el servicio `I18n`: el idioma sale del prefijo de la dirección (`/es`, `/en`) o de la página legal, después de la elección guardada con el selector ES/EN y por último del navegador (inglés por defecto). Cambiar de idioma conserva la página y sus datos. Las fechas sin hora se presentan en UTC para evitar mostrar el día anterior en zonas negativas. El backend determina el día de publicación compartido.

## Configuración y contrato de la API

`npm run build` lee los valores públicos de producción de [`deploy/production.json`](deploy/production.json): `apiBaseUrl` es la URL pública HTTPS del output `ApiUrl` del stack del backend, con la ruta del stage si existe y `/api` al final. El build valida el archivo y lo pasa a Angular mediante un archivo de entorno temporal. Desarrollo y fixtures conservan sus propios reemplazos de archivo.

El frontend consume el contrato de `daywave-api`:

- `GET {apiBaseUrl}/tracks/today?timezone=...` y `GET {apiBaseUrl}/tracks/YYYY-MM-DD?timezone=...` devuelven `{ data: Track }`. HTTP 404 con `TRACK_NOT_FOUND` indica que la selección aún no se publicó.
- `GET {apiBaseUrl}/tracks?timezone=...&limit=30&cursor=...` devuelve `{ data: Track[], pagination: { limit, nextCursor } }`. La primera solicitud omite `cursor`. Para cargar más, enviá el `nextCursor` opaco tal como llegó. `null` marca el fin del historial descendente.
- `Track` requiere `date`, `title`, `artist`, `album`, `releaseYear`, `spotifyTrackId`, `spotifyUrl`, `selectionCriterion` y `createdAt`. `coverUrl`, `description` (nota en español) y `descriptionEn` (nota en inglés) se pueden omitir. Sin `coverUrl`, o si no carga, `AlbumCover` pide una vez la ruta `/covers/AAAA-MM-DD` del Worker y después muestra el respaldo (ver [despliegue](DEPLOYMENT.es.md)); las miniaturas del historial esperan a estar cerca de la pantalla. Sin la nota del idioma activo se muestra la otra con su `lang`; los backends desplegados que no envían `descriptionEn` siguen funcionando.
- `GET {apiBaseUrl}/extras?limit=100&cursor=...` devuelve `{ data: Extra[], pagination }` con las ediciones extraordinarias ya visibles, sin zona horaria: la API las publica según su instante absoluto `publishAt`. El historial lee todas sus páginas y las intercala con las diarias: cada extraordinaria va sobre la diaria de su fecha y, dentro de una fecha, de la más reciente a la más antigua. Las anteriores a la última diaria cargada esperan a la página siguiente. Si `/extras` falla, el historial diario se muestra igual con un aviso para reintentar; un 404 `ROUTE_NOT_FOUND`, o el 404 sin código de Daywave que da API Gateway cuando la ruta no existe, cuenta como lista vacía, para convivir con una API anterior.
- `GET {apiBaseUrl}/extras/AAAA-MM-DD/{id}` devuelve `{ data: Extra }`, o 404 `EXTRA_NOT_FOUND` si no existe o todavía no es pública. `Extra` tiene `id`, `date`, `publishAt`, `title`, `artist`, `album`, `releaseYear`, `spotifyTrackId`, `spotifyUrl`, `description`, `descriptionEn` y `coverUrl` opcional. Su portada de respaldo se pide a `/covers/extras/AAAA-MM-DD/{id}`, nunca a `/covers/AAAA-MM-DD`.
- Los errores tienen el formato `{ error: { code, message, requestId? } }`. Los fallos inesperados y las respuestas exitosas malformadas permiten reintentar.

El frontend envía la zona horaria IANA del navegador o `UTC` si falla la detección. La API determina qué publicaciones son visibles y devuelve la fecha que se muestra con cada canción. En el inicio, un cambio de fecha local vuelve a consultar `/tracks/today`, también al regresar a una pestaña oculta. Si la API todavía devuelve una fecha anterior o `TRACK_NOT_FOUND`, el inicio puede reintentar durante los primeros dos minutos del día local.

Antes del 2027-01-01 en el calendario local del visitante, el inicio muestra el prelanzamiento sin consultar `/tracks/today`. La primera consulta ocurre a la medianoche local del día de estreno, aunque la página siga abierta, o cuando una pestaña oculta vuelve a estar visible. Un reloj del dispositivo atrasado mantiene el prelanzamiento mientras dure el atraso. Es el único caso en que el reloj del dispositivo decide qué se muestra; tras el estreno, la API determina la edición. Desde entonces, `TRACK_NOT_FOUND` es un estado de espera («Todavía no hay canción de hoy»), mientras que cualquier otra falla, incluido un 404 sin ese código, muestra el estado de reintento.

El reloj del visitante programa estas consultas. Si está atrasado, la actualización puede demorarse lo que dure el desfase. Para sincronizarla con precisión, la API tendría que exponer su reloj o el instante de la próxima publicación tanto en respuestas exitosas como en `TRACK_NOT_FOUND`. JavaScript solo puede leer el encabezado HTTP `Date` de otro origen si CORS lo expone explícitamente.

## Reproductor de Spotify

Hoy, cada edición y cada playlist anual ofrecen «Escuchar acá», que abre el embed oficial de Spotify dentro de Daywave. `SpotifyListen` (`src/app/shared/spotify-listen.ts`) muestra el botón y el reproductor; `SpotifyPlayers` (`src/app/shared/spotify-players.ts`) agrega `https://open.spotify.com/embed/iframe-api/v1` una sola vez, en la primera apertura, crea un controlador por reproductor, pausa los demás cuando uno empieza y destruye cada reproductor al cerrarlo o al salir de su vista. No se pide nada a Spotify hasta que alguien abre un reproductor, y nada se reproduce solo. Si el script no carga en 15 s o el embed no queda listo en 20 s, el reproductor muestra un error con el enlace a Spotify. Los enlaces «Escuchar en Spotify» y de las playlists se mantienen siempre.

El reproductor de la canción usa el ID de la `spotifyUrl` validada, así que el reproductor y el enlace siempre coinciden, y solo se aceptan URIs `spotify:track:` o `spotify:playlist:` con IDs de 22 caracteres. Una playlist vacía se ve como un reproductor negro deshabilitado y ningún horario garantiza que la sincronización salga bien, así que las playlists anuales ofrecen el reproductor solo para los años listados en `spotifyPlaylistPlayers` (ver Archivo de Spotify). Ese script corre con los privilegios de la página y no admite Subresource Integrity, porque Spotify no lo versiona; el riesgo se acepta porque Daywave no tiene cuentas, sesiones ni datos personales guardados. La duración de la reproducción depende de Spotify: sin sesión de Spotify se escuchan muestras de unos 30 segundos. Spotify usa cookies propias y de terceros cuando se abre un reproductor, como se indica debajo de él con un enlace a la política de privacidad (`/privacidad`, `/privacy`, `src/app/pages/privacy-page.ts`). Los Widget Terms de Spotify también piden términos de uso (`/terminos`, `/terms`, `src/app/pages/terms-page.ts`); las dos páginas comparten `legal-page.scss`, se enlazan desde el colofón y usan `daywave@matiasgaleano.dev` como contacto. Actualizá la política de privacidad cada vez que Daywave trate datos nuevos o sume un servicio externo. El sitio impide que se lo enmarque. La [ruta de Player Cards](DEPLOYMENT.es.md) usa una CSP propia que permite el enmarcado por X y carga el reproductor oficial de Spotify. El modo fixtures oculta el reproductor. Limitación externa conocida: el embed registra un error interno de Spotify en la consola («Invalid call to sendMetric before initSemanticMetrics») que no viene de Daywave y no afecta la reproducción. [Spotify Embeds](https://developer.spotify.com/documentation/embeds) · [iFrame API](https://developer.spotify.com/documentation/embeds/references/iframe-api)

## Archivo en Spotify

`spotifyPlaylists` de [`deploy/production.json`](deploy/production.json) asocia años desde `2027` con URLs públicas `https://open.spotify.com/playlist/`. Agregá cada playlist cuando sea pública. `spotifyPlaylistPlayers` lista los años cuya playlist también ofrece «Escuchar acá»: agregá un año solo cuando su playlist ya muestre canciones en Spotify y desplegá el frontend. Para 2027: el 2 de enero, después de la primera sincronización diaria (12:30 UTC), abrí «Daywave 2027» en Spotify, confirmá que muestra la canción del 1 de enero, agregá `"2027"` y desplegá. Hasta entonces Historial muestra solo el enlace a la playlist. El build rechaza años que no estén en `spotifyPlaylists`. Historial muestra los enlaces en otra pestaña, del año más reciente al más antiguo, y oculta la sección si el objeto está vacío. El modo fixtures siempre la oculta.

La playlist se actualiza fuera de Angular. Una canción puede aparecer en el historial de la app antes de que se agregue a Spotify, porque la playlist espera a que la fecha de publicación termine en todas las zonas horarias. La canción del día tiene su propio enlace a Spotify. El acceso a la playlist y su sincronización no requieren un endpoint público nuevo.

## Publicación

El sitio se sirve con Cloudflare Workers y assets estáticos en `https://daywave.matiasgaleano.dev`. `npm run preview` compila para producción, verifica la salida y la sirve en local con Wrangler. Integrar un release en `main` despliega automáticamente y publica su tag y release. La [guía de despliegue](DEPLOYMENT.es.md) cubre la configuración de Workers, los valores públicos, los secretos, la configuración inicial, el rollback y el dominio propio.

Los metadatos para compartir (título, descripción, Open Graph y la tarjeta social) forman parte de `src/index.html`, así que las vistas previas de enlaces funcionan sin JavaScript. Como todas las rutas reciben el mismo HTML, la URL canónica se declara por ruta al navegar y la página 404 se marca `noindex`. `public/robots.txt` y `public/sitemap.xml` listan las rutas públicas. Los PNG de marca se generan desde las dos fuentes de la marca, `public/daywave-mark.svg` (isotipo) y `public/favicon.svg` (favicon), con `bash scripts/brand-assets.sh`.
