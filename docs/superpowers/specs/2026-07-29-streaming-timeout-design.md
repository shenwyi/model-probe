# Streaming Probe and Slow First-Byte Design

Date: 2026-07-29
Status: Approved by the user's explicit request and standing instruction to make implementation decisions autonomously.

## Goal

Allow slow reasoning and routed models enough time to answer without making the interface feel frozen. ModelProbe will use native upstream streaming, carry stream events to the browser over Server-Sent Events, and warn only when a running model has produced no first text for more than 20 seconds.

## Alternatives Considered

### Selected: end-to-end streaming

The provider receives `stream: true`; ModelProbe parses provider events and sends normalized SSE events to the browser. This provides an accurate first-text signal, progressive reply rendering, cancellation, and one portable browser protocol.

### Rejected: browser-only elapsed timer

This is simple but the server still buffers the entire upstream response. The timer cannot distinguish a slow first token from a buffered response and does not satisfy the streaming requirement.

### Rejected: server SSE with non-streaming upstream requests

This keeps the browser connection alive but does not expose upstream progress. It would present simulated progress rather than trustworthy model progress.

## Timeout Policy

- Model discovery remains at the configured upstream timeout.
- A text probe has a 120-second hard deadline by default.
- `UPSTREAM_TIMEOUT_MS` defaults to `120000` and is constrained to the requested 60–120 second range.
- A 10-second SSE heartbeat prevents reverse proxies from treating a quiet request as idle.
- The browser begins a visible timer only after 20 seconds without first text.
- Queued time is excluded. Timing starts when the probe worker begins the upstream request.
- User cancellation aborts the browser request and upstream provider request immediately.

## Normalized Stream Contract

`POST /api/probe/stream` responds as `text/event-stream`:

```text
event: started
data: {"timeoutMs":120000,"firstByteWarningMs":20000}

event: first-byte
data: {"firstByteMs":23104}

event: delta
data: {"text":"O"}

event: complete
data: {"result":{"ok":true,...}}
```

Heartbeat comments contain no event data. Exactly one `complete` event ends a valid stream. Validation errors before streaming use the existing JSON error response. Keys and provider error content pass through the existing redaction layer.

## Provider Adaptation

- OpenAI-compatible Chat Completions: `stream: true`, parse `choices[].delta.content`.
- OpenAI Responses: `stream: true`, parse `response.output_text.delta`; this remains the compatibility fallback when Chat Completions is unsupported.
- Anthropic Messages: `stream: true`, parse `content_block_delta.delta.text`.
- Gemini: use `streamGenerateContent?alt=sse`, parse candidate text parts.
- Providers that ignore `stream: true` and return normal JSON are accepted as a graceful fallback. Their first-text and completion events occur together after the body is available.
- Streaming responses are capped at 2 MB, matching non-streaming responses.

## Interface Behavior

Each testing model row stores a start timestamp, first-byte timestamp, and progressively accumulated preview.

- Before 20 seconds: the existing spinner and `检测中` state are sufficient.
- At 20 seconds without first text: an amber inline indicator appears immediately to the right of the model name.
- From 20 to 59 seconds: `等待首字 · 23秒`.
- From 60 seconds: `等待首字 · 1分05秒`.
- On first text: the warning timer disappears, the reply cell updates as deltas arrive, and the status remains `检测中` until completion.
- On timeout: status becomes failed with `请求超过 120 秒未完成。` and any partial preview remains visible before the error.
- On stop: status becomes stopped and no timer remains.

The model column uses a stable flex row. The model name may wrap, while the timer is a non-shrinking compact indicator. On mobile it wraps below the model name instead of causing horizontal overflow. The timer uses icon, text, and colour so meaning is not colour-dependent.

## States and Edge Cases

- Empty: unchanged.
- Loading: queued and testing states remain distinct.
- Partial: streamed reply is visible while the model is still generating.
- Populated: final preview, latency, protocol, and first-byte timing are retained.
- Error: HTTP errors, malformed streams, premature stream end, and 120-second timeout are specific.
- Disabled: running batches still lock endpoint editing.
- Read-only: CC Switch credentials remain opaque.
- Overflow: previews remain capped at 240 visible characters and stream bytes at 2 MB.

If no `complete` event arrives, the client fails the row rather than leaving it indefinitely active. A stream ending after valid deltas but without a provider completion marker is accepted only when the HTTP body itself ends cleanly; the server then emits the normalized complete event.

## Testing

- Unit tests for duration formatting at 20, 59, 60, and multi-minute boundaries.
- Provider/API tests for SSE delta parsing, first-byte event ordering, normal-JSON fallback, and 120-second configuration.
- Client parser tests for chunk boundaries, heartbeats, delta accumulation, completion, malformed events, and abort.
- Browser tests for progressive result completion and absence of advertising nodes.
- Responsive checks ensure the slow-first-byte indicator does not create horizontal overflow.
