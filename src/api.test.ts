import { afterEach, describe, expect, it, vi } from "vitest";
import { discoverEndpointModels, probeEndpointModelStream } from "./api";
import type { Endpoint } from "./types";

const endpoint: Endpoint = {
  id: "local",
  name: "Local",
  baseUrl: "http://127.0.0.1:5598/v1",
  source: "manual",
  apiKey: "test-secret",
  protocol: "openai",
};

afterEach(() => vi.restoreAllMocks());

describe("client-side API adapter", () => {
  it("discovers models directly from the configured endpoint", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ data: [{ id: "zeta" }, { id: "alpha" }] }), { status: 200 }),
    );
    await expect(discoverEndpointModels(endpoint, new AbortController().signal)).resolves.toEqual([
      "alpha",
      "zeta",
    ]);
    expect(fetchMock.mock.calls[0][0]).toBe("http://127.0.0.1:5598/v1/models");
    expect((fetchMock.mock.calls[0][1]?.headers as HeadersInit)).toMatchObject({
      Authorization: "Bearer test-secret",
    });
  });

  it("probes directly without posting credentials to the ModelProbe server", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/chat/completions")) {
        return new Response(JSON.stringify({ choices: [{ message: { content: "OK" } }] }), { status: 200 });
      }
      throw new Error(`unexpected URL ${url}`);
    });
    const result = await probeEndpointModelStream(endpoint, "alpha", new AbortController().signal, {
      onStarted: () => undefined,
      onFirstByte: () => undefined,
      onDelta: () => undefined,
    });
    expect(result).toMatchObject({ ok: true, preview: "OK" });
    expect(fetchMock.mock.calls.every(([input]) => !String(input).includes("/api/"))).toBe(true);
  });
});
