# Daywave

[![CI](https://img.shields.io/github/actions/workflow/status/matigaleanodev/daywave/ci.yml?style=flat-square&label=CI)](https://github.com/matigaleanodev/daywave/actions/workflows/ci.yml)
![Versión](https://img.shields.io/badge/versi%C3%B3n-1.4.0-blue?style=flat-square)
![Angular](https://img.shields.io/badge/Angular-22-DD0031?style=flat-square&logo=angular&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-6.0-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)
![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers-F38020?style=flat-square&logo=cloudflare&logoColor=white)

[English](README.md) · [Registro de cambios](CHANGELOG.es.md)

Frontend público de descubrimiento musical de [Daywave](https://daywave.matiasgaleano.dev): una canción diaria compartida, una breve explicación, enlaces a Spotify e historial cronológico. El backend es [daywave-api](https://github.com/matigaleanodev/daywave-api); la marca está documentada en el [diseño de Edición diaria](DESIGN.md).

[![Daywave](public/social-card.png)](https://daywave.matiasgaleano.dev)

## Stack

Angular 22 (standalone, signals, rutas lazy), TypeScript estricto, SCSS con Tailwind CSS 4 y Cloudflare Workers con assets estáticos. El único script de terceros es el embed oficial de Spotify, que se carga cuando el visitante abre el reproductor.

## Arquitectura

Aplicación estática de una sola página servida por un Worker de Cloudflare. El frontend solo lee el contrato público de `daywave-api`, que decide la edición diaria compartida, y la muestra con diccionarios en español e inglés y tema claro/oscuro. No tiene cuentas, SSR ni reproductor de audio propio.

## Primeros pasos

Requiere el Node.js de `.nvmrc` y npm 11.

```sh
nvm use
npm ci
npm start                # http://localhost:4200, espera daywave-api en :3000
npm run start:fixtures   # sin backend: datos ficticios de demostración
```

Para comprobar un cambio:

```sh
npm run lint && npm run format:check && npm test && npm run build:check
```

## Documentación

- [Desarrollo y fixtures](docs/development.es.md)
- [Arquitectura y publicación](docs/architecture.es.md)
- [Contrato de la API](docs/api-contract.es.md)
- [Reproductor y archivo de Spotify](docs/spotify.es.md)
- [Despliegue](DEPLOYMENT.es.md), [diseño](DESIGN.md) y [registro de cambios](CHANGELOG.es.md)

## Licencia

Este repositorio no publica un archivo de licencia.
