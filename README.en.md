# ModelProbe

Browser-local availability checks for OpenAI-compatible, Anthropic, and Gemini model endpoints.

[中文说明](README.md) · [![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

ModelProbe discovers models and probes them from the user's browser. The server only hosts the SPA and static assets: API keys, upstream requests, responses, results, and imported `cc-switch.db` contents stay in browser memory.

## Features

- OpenAI-compatible, Anthropic, and Gemini endpoints.
- HTTP, HTTPS, `localhost`, and `127.0.0.1` endpoint support.
- Configurable concurrency from 1 to 20, with a default of 10.
- Streaming first-byte and response timing in the results table.
- Import a local `cc-switch.db`, inspect providers, and select individual providers or all providers.
- No project account, server-side database, or API-key upload.
- Production Docker image with secure defaults.

## Quick start

Requirements: Node.js 22.5 or newer.

```bash
git clone https://github.com/shenwyi/model-probe.git
cd model-probe
npm ci
npm run dev
```

Open <http://127.0.0.1:4173>.

On Windows, `start-lan.cmd` installs dependencies when needed, builds the site, listens on the LAN, prints the URL, and opens the page. Each user should enter their own local API address. The upstream API must allow browser CORS requests from the ModelProbe page.

## Production and Docker

```bash
npm run build
npm start
```

```bash
docker build --tag model-probe .
docker run --rm --publish 4173:4173 model-probe
```

The container listens on `0.0.0.0:4173` and disables local CC Switch import by default. Pass configuration as environment variables when needed. Do not expose a LAN deployment without understanding the endpoint and browser security implications.

For Sakura FRP exposure, use the hardened Compose deployment in [`docs/DOCKER_DEPLOYMENT.en.md`](docs/DOCKER_DEPLOYMENT.en.md). It binds the host port to `127.0.0.1:4173` so the tunnel is the only intended public path.

## Configuration

Copy `.env.example` to `.env` for local customization. API keys are entered in the UI, kept in page memory, and never posted to the ModelProbe server. See the [Chinese README](README.md) for the complete configuration table and the [security policy](SECURITY.md) for the reporting process.

## Development and tests

```bash
npm run verify       # typecheck, unit/component tests, production build
npm run test:e2e     # Playwright browser tests
```

The Dockerfile builds the production image. Generated directories such as `dist`, `server-dist`, `coverage`, `playwright-report`, and `test-results` are intentionally ignored.

## Architecture

```text
Browser UI
  ├─ discovers models from the configured upstream
  ├─ sends probes directly to the upstream
  ├─ parses streaming responses and records timing
  └─ reads cc-switch.db locally with SQLite/WASM
        │
        ▼
Static Express/Vite host
  └─ serves HTML, JavaScript, CSS, and fonts only
```

The server does not provide model, probe, health, or CC Switch API routes. See [`SECURITY.md`](SECURITY.md) and [`CONTRIBUTING.md`](CONTRIBUTING.md).

## License

ModelProbe is released under the [MIT License](LICENSE).
