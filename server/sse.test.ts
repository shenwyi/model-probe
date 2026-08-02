import { describe, expect, it } from "vitest";
import { encodeSse, SseDecoder } from "./sse.js";

describe("server SSE utilities", () => {
  it("decodes events across chunks and ignores heartbeat comments", () => {
    const decoder = new SseDecoder();
    expect(decoder.push("event: delta\nda")).toEqual([]);
    expect(decoder.push('ta: {"text":"O"}\n\n: heartbeat\n\n')).toEqual([
      { event: "delta", data: '{"text":"O"}' },
    ]);
  });

  it("supports multiline data and a final unterminated event", () => {
    const decoder = new SseDecoder();
    expect(decoder.push("event: note\ndata: first\ndata: second\n\n")).toEqual([
      { event: "note", data: "first\nsecond" },
    ]);
    decoder.push('event: complete\ndata: {"ok":true}');
    expect(decoder.finish()).toEqual([
      { event: "complete", data: '{"ok":true}' },
    ]);
  });

  it("encodes named JSON events", () => {
    expect(encodeSse("started", { timeoutMs: 120_000 })).toBe(
      'event: started\ndata: {"timeoutMs":120000}\n\n',
    );
  });
});
