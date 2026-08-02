// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ResultsTable } from "./App";
import type { Endpoint, ModelResult } from "./types";

const endpoint: Endpoint = {
  id: "endpoint-1",
  name: "测试端点",
  baseUrl: "https://api.example.com/v1",
  source: "manual",
  apiKey: "test-only",
  protocol: "openai",
};

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("slow first-text indicator", () => {
  it("shows a minute timer after the warning threshold", () => {
    vi.useFakeTimers();
    vi.setSystemTime(100_000);
    const result: ModelResult = {
      key: "endpoint-1\\0slow-model",
      endpointId: endpoint.id,
      endpointName: endpoint.name,
      model: "slow-model",
      status: "testing",
      startedAt: 35_000,
      waitingForFirstByte: true,
      firstByteWarningMs: 20_000,
      timeoutMs: 120_000,
    };

    render(
      <ResultsTable
        results={[result]}
        endpoints={[endpoint]}
        running
        onRetry={() => undefined}
      />,
    );

    expect(screen.getByText("等待首字 · 1分05秒")).toBeTruthy();
  });

  it("hides the timer as soon as first text has arrived", () => {
    vi.useFakeTimers();
    vi.setSystemTime(100_000);
    render(
      <ResultsTable
        results={[
          {
            key: "endpoint-1\\0answered-model",
            endpointId: endpoint.id,
            endpointName: endpoint.name,
            model: "answered-model",
            status: "testing",
            startedAt: 35_000,
            waitingForFirstByte: false,
            firstByteMs: 30_000,
            firstByteWarningMs: 20_000,
            preview: "O",
          },
        ]}
        endpoints={[endpoint]}
        running
        onRetry={() => undefined}
      />,
    );

    expect(screen.queryByText(/等待首字/)).toBeNull();
    expect(screen.getByText("O")).toBeTruthy();
  });
});
