# Contributing to ModelProbe

Thanks for helping improve ModelProbe.

## Development setup

Requirements:

- Node.js 22.5 or newer
- npm

```bash
npm ci
npm run dev
```

Open `http://127.0.0.1:4173` in a browser. Copy `.env.example` to `.env` only when you need to change server defaults; never commit the resulting file.

## Before opening a pull request

Run the project checks before opening a pull request:

```bash
npm run verify
npm run test:e2e
```

Keep pull requests focused, explain user-visible changes, and include tests for changed behavior. Do not include API keys, provider databases, screenshots containing secrets, or generated build output.

## Commit and review expectations

Use a concise imperative commit subject, describe why a change is needed, and call out security or compatibility implications. Reviewers will pay special attention to browser data boundaries, endpoint validation, CORS behavior, and changes that could expose credentials.
