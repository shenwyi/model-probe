# ModelProbe Design Specification

Date: 2026-07-29
Status: Approved by the user's instruction to make product decisions autonomously and deliver end to end.

## Summary

ModelProbe is a focused Chinese-language utility for developers and operators who need to verify OpenAI-compatible API endpoints. A user adds one or more endpoints, discovers every advertised model, sends a minimal text probe to every model, and receives a clear pass/fail result with latency and actionable error details.

The product is free and prepared for future commercial advertising. Advertising integration points exist in code but render nothing, reserve no visible whitespace, and send no advertising requests while disabled.

## Product Goal

Help a technically capable user answer one question quickly: which models at these API endpoints can return text right now?

Success feels like adding connection details once, starting a batch, and seeing trustworthy results update without needing documentation or interpreting raw API responses.

## Primary User

A developer, API reseller, or operations owner who already has endpoint URLs and API keys, understands that test calls may incur provider charges, and needs a fast compatibility check before using or sharing those endpoints.

## Product Decisions and Alternatives

### Selected: same-origin Node proxy plus React client

- Works around provider CORS restrictions.
- Keeps request orchestration observable and cancellable.
- Allows server-side URL validation, timeouts, rate limiting, and redaction.
- Deploys as one process with no database.

### Rejected: browser-only requests

This is cheaper to host but fails against many valid providers because they do not allow browser cross-origin requests. It also cannot read local CC Switch configuration.

### Rejected: edge/serverless functions

This deploys easily but has platform-dependent execution, concurrency, and timeout limits. It is less portable for large multi-endpoint batches and cannot inspect CC Switch on the user's computer.

## Core Workflow

1. The user sees a compact connection workspace, not a marketing page.
2. The user adds an API name, base URL, and masked API key, or imports providers from local CC Switch.
3. The user can add more endpoints to the same in-memory session.
4. "Discover and test all" discovers models for every endpoint.
5. As each endpoint is discovered, model rows appear immediately and enter a bounded-concurrency probe queue.
6. Each model receives a minimal Chinese text prompt. Chat Completions is attempted first; Responses is used as a compatibility fallback only when the first route is unsupported.
7. Results show pass, fail, latency, returned preview, HTTP status, and a specific sanitized error.
8. The user can filter by all/pass/fail, search model names, retry one failed model, or stop the remaining queue.

The riskiest moment is sending credentials and potentially billable test calls. The UI states that keys stay request-scoped and that one minimal request is sent per discovered model before the run begins. Input data remains intact after errors.

## Information Architecture

The product is a single workspace with strict hierarchy:

1. Identity: ModelProbe wordmark and a privacy status indicator.
2. Status: endpoint count, discovered model count, passed count, and failed count.
3. Action: add/import endpoints and run/stop testing.
4. Context: model-level responses, latency, protocol used, and troubleshooting details.

There is no sidebar or page navigation. Advanced behavior is kept out of the primary canvas.

## Main Modules

### Connection workspace

- Endpoint list with name, normalized address, source, and key-presence status.
- Inline add form with explicit labels, URL validation, masked key, reveal toggle, and clear action labels.
- The first empty state includes the add form, so no separate onboarding is required.
- Manual credentials live only in React memory. Refreshing clears them.

### CC Switch local import

- Available only when the server is bound to loopback and the request originates from loopback.
- Reads the live SQLite database in read-only mode.
- Returns provider metadata and opaque provider references, never raw keys.
- Marks the currently active provider when discoverable.
- Public deployments return a disabled capability state without probing local files.
- A local provider reference is resolved server-side for discovery and probes.

### Batch status

- Four compact metrics: endpoints, models, passed, failed.
- Determinate progress bar once models are known.
- Per-endpoint discovery failures do not stop other endpoints.
- Stop cancels pending browser requests and marks untouched rows as stopped.

### Results table

- Grouped by endpoint while remaining one scannable table.
- Columns: model, status, latency, protocol, reply/error, action.
- Search and status segmented filter appear only after results exist.
- Mobile uses stacked rows with the same information and no horizontal page overflow.
- Very long model names and errors wrap or truncate with an accessible full-value title.

## States and Edge Cases

- Empty: the add form is the call to action; results explain nothing until a run exists.
- Loading: discovery indicators sit on endpoint rows; probing uses stable status cells and a batch progress bar.
- Partial: discovered models render while other endpoints are still loading and probes continue.
- Populated: all metrics, filters, grouped model results, and retry actions are available.
- Error: endpoint-level and model-level failures name the likely cause and preserve all inputs.
- Disabled: the run action is disabled with no endpoints; CC Switch import is hidden when not locally available.
- Read-only: imported CC Switch entries show metadata but do not expose or edit their credentials.
- Overflow: batching uses bounded concurrency; long lists remain responsive and results can be filtered.

Expected failures include unauthorized keys, invalid URLs, DNS failures, TLS failures, timeouts, rate limits, missing `/models`, non-text models, malformed JSON, unsupported Chat Completions, unsupported Responses, and user cancellation.

## Data Flow and Security

Manual endpoint payload:

```text
React memory -> same-origin POST -> URL policy -> provider request -> sanitized result
```

CC Switch payload:

```text
Read-only local database -> opaque provider reference -> server-side credential resolution -> provider request
```

Security controls:

- No API key persistence in browser storage, files, logs, analytics, or result payloads.
- Error and response redaction for bearer tokens and submitted key values.
- Production blocks non-HTTPS endpoints and private, loopback, link-local, and reserved DNS results.
- Private endpoints require an explicit local-only environment override.
- Redirects are rejected instead of followed.
- Request body limits, per-IP rate limits, response size limits, and upstream timeouts are enforced.
- Security headers and a restrictive content security policy are enabled.
- Model IDs are treated as untrusted text and rendered by React, never injected as HTML.

## API Contract

- `GET /api/health`: deployment and local-integration capability state.
- `GET /api/local/cc-switch`: safe provider metadata plus opaque references.
- `POST /api/models`: discover models for one endpoint or local provider reference.
- `POST /api/probe`: probe one model and return normalized status, latency, protocol, preview, and sanitized error.

The client owns multi-endpoint discovery, a default concurrency of four probes, cancellation, progress, and retry. The server owns credentials, endpoint policy, provider protocol adaptation, timeout, and redaction.

## Design System

Direction: light, systems-oriented, calm, and trustworthy. This is an operational tool, so the interface prioritizes scanning and repeated action over illustration or decorative cards.

- Typography: IBM Plex Sans for UI and IBM Plex Mono for endpoints, models, and latency. Local/system fallbacks keep the app functional offline.
- Palette: warm off-white canvas, white work surface, charcoal text, restrained blue action, green success, amber warning, and red failure.
- Spacing: 4px primitive with an 8px primary rhythm.
- Radius: 6px for inputs and 8px maximum for framed repeated items.
- Motion: 160-240ms state transitions only; reduced-motion disables nonessential transitions.
- Focus: visible two-pixel outline with sufficient contrast.
- Touch: all primary controls are at least 44px high.

The connection workspace and results are full-width sections, not nested cards. Endpoint items are repeated framed rows. Icons come from Lucide and all unfamiliar icon-only controls have labels or tooltips.

## Advertising Readiness

`AdSlot` is a named component with placement identifiers at two natural boundaries: after connection setup and after results. With `adsEnabled` false, it returns `null`; no DOM node, reserved height, label, cookie, network request, or layout clue exists. A future implementation can enable one placement at a time without restructuring the workflow.

## Testing Strategy

- Unit tests for URL normalization, response parsing, error redaction, private-network detection, CC Switch parsing, and probe fallback behavior.
- API integration tests with a local mock provider for discovery, success, fallback, unauthorized, timeout, and malformed responses.
- UI tests for adding multiple endpoints, batch progress, filtering, retry, cancellation, and disabled advertising slots.
- Browser checks at desktop and mobile widths for overflow, keyboard focus, stable layouts, and error readability.
- A final live smoke test uses the user-provided endpoint and key from process memory only; the key is never stored in a fixture or screenshot.

## Scope

MVP includes multi-endpoint in-session management, CC Switch local import, model discovery, text probes, progress, stop, retry, filters, actionable errors, responsive UI, and dormant advertising hooks.

Deferred until validated: user accounts, cloud credential storage, scheduled monitoring, historical uptime, sharing, billing, active ads, provider-specific non-text capability tests, and a browser extension/local bridge for public-site CC Switch access.

## Risks and Recommendations

- A model list can contain image, embedding, audio, moderation, or reranking models. These correctly fail the requested text-response test; failure does not imply the model is unavailable for its intended modality.
- Testing every discovered model may incur charges and rate limits. The prompt and output cap are minimal, concurrency is bounded, and the run can be stopped.
- Public arbitrary-URL proxying creates SSRF risk. The production URL policy is mandatory and should not be disabled on an internet-facing deployment.
- CC Switch schemas may evolve. Parsing is isolated behind a discovery adapter and returns a clear unsupported-schema state instead of guessing.
