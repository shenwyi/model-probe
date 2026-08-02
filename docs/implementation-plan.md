# ModelProbe Implementation Plan

## Architecture

- Vite + React + TypeScript client.
- Express + TypeScript server in the same package.
- Node built-in fetch and SQLite support; no application database.
- Vitest and Supertest for unit/API verification.
- Playwright for final browser verification.

## Build Order

1. Scaffold package configuration, TypeScript, Vite, and test setup.
2. Implement server contracts, URL security policy, redaction, model discovery, and protocol fallback.
3. Inspect and implement a read-only CC Switch schema adapter with opaque references.
4. Build the single-workspace React UI and its multi-endpoint batch controller.
5. Add responsive styles, accessibility states, stop/retry/filter flows, and dormant advertising slots.
6. Add mock-provider tests, build verification, and live endpoint smoke testing.
7. Run desktop/mobile browser checks and keep the final browser tab available for delivery.

## Streaming Upgrade

1. Add provider-native stream readers with normalized first-byte and delta hooks.
2. Expose a redacted SSE probe endpoint with heartbeat and cancellation.
3. Parse normalized SSE in the client and preserve partial previews.
4. Add the 20-second first-byte timer with seconds/minutes formatting.
5. Verify 120-second defaults, stream ordering, mobile wrapping, and live provider behavior.

## Completion Criteria

- Multiple manual and CC Switch endpoints can be selected and batch tested.
- Every discovered model receives a text probe and ends in pass, fail, or stopped state.
- Failures are specific, sanitized, and do not erase endpoint inputs.
- Keys are never persisted or returned to the client from CC Switch.
- Production blocks unsafe target URLs by default.
- Advertising is absent from the rendered page while code placements are ready.
- Tests and production build pass, and the final local server remains available.
