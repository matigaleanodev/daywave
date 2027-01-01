# Daywave

Frontend público Angular standalone, TypeScript strict y SCSS. Leer también el AGENTS.md administrativo del workspace en los directorios padre si está disponible.

- Estado local con signals privados, exposición readonly y derivados con computed. RxJS para HTTP y cancelación de solicitudes.
- Usar inject(), OnPush, control flow moderno e inputs/outputs readonly. Miembros exclusivos de lógica privados, miembros de templates protected.
- La selección y la fecha del día las determina daywave-api. No seleccionar canciones según la fecha o zona horaria del navegador. Única excepción: el día local del navegador decide el fin del prelanzamiento (antes del 2027-01-01 local no se consulta `/tracks/today`); desde el estreno, la API define la edición y `TRACK_NOT_FOUND` es un estado de espera.
- Mantener fixtures en src/app/dev y dev-assets; solo la configuración fixtures puede incluirlos.
- No agregar autenticación, administración ni integraciones directas con Spotify, OpenAI o redes sociales. Usar solo el embed oficial de Spotify. Angular carga la iFrame API cuando el visitante abre el reproductor. En el Worker, `/player/:date` sirve el iframe oficial para la Player Card de una edición publicada. Ambas superficies excluyen la Web API, credenciales, audio propio y reproducción automática. La única excepción es `/covers/:date` en el Worker (decisión T-4): resuelve la portada de una edición ya visible con Client Credentials, solo con `GET /v1/tracks/{id}`, credenciales como secretos de Cloudflare y caché de la URL de la imagen de hasta `coverCacheMaxAge` (1 h, también en el navegador, con redirección `private`), con claves por edición. No guarda portadas ni URLs, no consulta otros endpoints ni usa tokens de usuario o permisos de escritura, y las tarjetas sociales nunca usan portadas de Spotify: su imagen es `/art/:date`, la tapa del disco de Cover Art Archive según el MBID que da `GET /tracks/:date/cover-art` de la API (sin Spotify), con `social-card.png` de respaldo.
- Cero persistencia de datos de Spotify: la API no los envía con las ediciones (`spotifyTrackId`, `spotifyUrl` y `coverUrl` son opcionales, solo de APIs anteriores, y se validan si vienen). Angular resuelve la reproducción con `PlaybackApi` (`/tracks/:date/spotify`, `/extras/:date/:id/spotify`, `cache: 'no-store'`) solo al abrir el reproductor y la conserva en memoria del componente hasta cerrarlo; nada en storage, IndexedDB, service workers ni cachés propias. Si falla, la edición se ve completa y el reproductor ofrece reintentar. «Escuchar en Spotify» apunta a `/listen/...` del Worker. El Worker resuelve `/listen`, `/player` y `/covers` con esas rutas en el momento (API anterior: el campo de la edición), valida `https://open.spotify.com/track/<id>`, responde `no-store` en `/listen` y `/player` y no guarda el ID ni la respuesta en ninguna caché. La política pública está en `/datos-de-spotify` y `/spotify-data`: actualizarla con cualquier cambio de este comportamiento.
- Ningún contenido de Spotify entra a modelos de IA, incluidos los agentes de desarrollo; las verificaciones contra Spotify usan scripts deterministas que no devuelven ese contenido al modelo.
- Validar con npm run lint, npm run format:check, npm test y npm run build.
- README.md y README.es.md son la puerta de entrada; la referencia técnica está en `docs/` (EN y ES).

## Flujo Git

- `dev` es la rama predeterminada y la base de todo desarrollo. Crear desde `dev` únicamente ramas `feat/<tema>` o `fix/<tema>` y devolverlas mediante PR a `dev`.
- Para publicar una versión, crear `release/x.x.x` desde `dev` y abrir PR hacia `main`. No integrar `dev`, `feat/` ni `fix/` directamente en `main`.
- Fuera de `dev` y `main`, solo se permiten los prefijos `feat/`, `fix/` y `release/`; no usar `codex/`. Verificar el nombre antes de crear una rama.
- `dev` y `main` requieren PR, los checks `verify` y `branch-policy`, conversaciones resueltas y merge commit. No hacer push directo, force-push ni borrar estas ramas.
- Conservar commits pequeños y descriptivos. Títulos de commits y PR semánticos en español; cuerpo del PR concreto con alcance y validación.
- Commit, push, merge, release y despliegue requieren autorización del pedido vigente; este archivo no los autoriza por sí solo.
- Tras un merge autorizado, eliminar la rama remota integrada una vez comprobado que no queden cambios ni integraciones pendientes. Conservar ramas destino, tags y ramas locales.

## Releases

- En `release/X.Y.Z`: `npm version X.Y.Z --no-git-tag-version --allow-same-version`, notas en la sección `## X.Y.Z` de `CHANGELOG.md` y `CHANGELOG.es.md` y `node scripts/release.mjs check release/X.Y.Z`.
- Al integrar en `main`, `build-and-deploy.yml` valida, publica y verifica el sitio; después `release.yml` crea el tag `vX.Y.Z` y la GitHub Release. No mueve tags ni duplica; `0.0.0` no se publica.
- `sync-dev.yml` abre `fix/sync-main-<sha>` hacia `dev` con auto-merge. Requiere el secret `DEV_SYNC_PAT`; sin él falla e indica cómo abrir el PR a mano.
