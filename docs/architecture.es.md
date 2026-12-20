# Arquitectura

[English](architecture.md)

Angular 22 standalone, TypeScript strict, SCSS, rutas lazy con Angular Router y HttpClient. Signals readonly exponen el estado de las vistas; computed deriva valores. RxJS combina cambios de ruta y reintentos, cancela solicitudes HTTP obsoletas y convierte respuestas a signals readonly. Componentes con OnPush e inject(). Sin librería de componentes, SSR ni reproductor propio. El único script de terceros es el iFrame API oficial de Spotify, cargado a pedido (ver [Reproductor de Spotify](spotify.es.md#reproductor-de-spotify)).

| Ruta                                 | Vista                                                      |
| ------------------------------------ | ---------------------------------------------------------- |
| `/`                                  | Canción del día, carga, error y ausencia de publicación    |
| `/history`                           | Historial descendente con carga incremental                |
| `/tracks/:date`                      | Canción de una fecha o estado sin publicación              |
| `/extras/:date/:id`                  | Edición extraordinaria, sin número de edición              |
| `/privacidad`, `/privacy`            | Política de privacidad en español e inglés                 |
| `/terminos`, `/terms`                | Términos de uso en español e inglés                        |
| `/datos-de-spotify`, `/spotify-data` | Cómo usa Daywave los datos de Spotify, en español e inglés |
| `/es/...`, `/en/...`                 | Inicio, historial y ediciones en un idioma fijo            |

`src/app/core` contiene el contrato tipado y la validación de respuestas; `pages`, las vistas enrutadas; `shared`, la portada y la presentación completa de una canción. `src/app/dev` y `dev-assets` contienen fixtures locales. El selector de tema sigue al sistema por defecto y guarda una elección explícita de Claro u Oscuro. `src/app/core/i18n` contiene los diccionarios en español e inglés y el servicio `I18n`: el idioma sale del prefijo de la dirección (`/es`, `/en`) o de la página legal, después de la elección guardada con el selector ES/EN y por último del navegador (inglés por defecto). Cambiar de idioma conserva la página y sus datos. Las fechas sin hora se presentan en UTC para evitar mostrar el día anterior en zonas negativas. El backend determina el día de publicación compartido.

## Publicación

El sitio se sirve con Cloudflare Workers y assets estáticos en `https://daywave.matiasgaleano.dev`. `npm run preview` compila para producción, verifica la salida y la sirve en local con Wrangler. Integrar un release en `main` despliega automáticamente y publica su tag y release. La [guía de despliegue](../DEPLOYMENT.es.md) cubre la configuración de Workers, los valores públicos, los secretos, la configuración inicial, el rollback y el dominio propio.

Los metadatos para compartir (título, descripción, Open Graph y la tarjeta social) forman parte de `src/index.html`, así que las vistas previas de enlaces funcionan sin JavaScript. Como todas las rutas reciben el mismo HTML, la URL canónica se declara por ruta al navegar y la página 404 se marca `noindex`. `public/robots.txt` y `public/sitemap.xml` listan las rutas públicas. Los PNG de marca se generan desde las dos fuentes de la marca, `public/daywave-mark.svg` (isotipo) y `public/favicon.svg` (favicon), con `bash scripts/brand-assets.sh`.
