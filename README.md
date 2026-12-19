# Daywave

[![CI](https://img.shields.io/github/actions/workflow/status/matigaleanodev/daywave/ci.yml?style=flat-square&label=CI)](https://github.com/matigaleanodev/daywave/actions/workflows/ci.yml)
![Version](https://img.shields.io/badge/version-1.4.0-blue?style=flat-square)
![Angular](https://img.shields.io/badge/Angular-22-DD0031?style=flat-square&logo=angular&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-6.0-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)
![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers-F38020?style=flat-square&logo=cloudflare&logoColor=white)

[Español](README.es.md) · [Changelog](CHANGELOG.md)

Public music discovery frontend for [Daywave](https://daywave.matiasgaleano.dev): one shared daily song, a short selection note, Spotify links and a chronological archive. The backend is [daywave-api](https://github.com/matigaleanodev/daywave-api); the brand is documented in the [Daily Edition design](DESIGN.en.md).

[![Daywave](public/social-card.png)](https://daywave.matiasgaleano.dev)

## Stack

Angular 22 (standalone, signals, lazy routes), strict TypeScript, SCSS with Tailwind CSS 4, and Cloudflare Workers with static assets. The only third-party script is Spotify's official embed, loaded when a visitor opens the player.

## Architecture

A static single-page app served by a Cloudflare Worker. The frontend only reads the public `daywave-api` contract, which decides the shared daily edition, and renders it with Spanish and English dictionaries and a light/dark theme. It has no accounts, no SSR and no audio player of its own.

## Getting started

Requires the Node.js in `.nvmrc` and npm 11.

```sh
nvm use
npm ci
npm start                # http://localhost:4200, expects daywave-api on :3000
npm run start:fixtures   # no backend: fictional demo data
```

Check a change with:

```sh
npm run lint && npm run format:check && npm test && npm run build:check
```

## Documentation

- [Development and fixtures](docs/development.md)
- [Architecture and publishing](docs/architecture.md)
- [API contract](docs/api-contract.md)
- [Spotify player and archive](docs/spotify.md)
- [Deployment](DEPLOYMENT.md), [design](DESIGN.en.md) and [changelog](CHANGELOG.md)

## License

No license file is published in this repository.
