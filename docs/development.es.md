# Desarrollo y fixtures

[English](development.md)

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
