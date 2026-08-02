import { useCallback, useMemo, useRef, useState } from "react";
import { discoverEndpointModels, probeEndpointModelStream } from "./api";
import type { Endpoint, EndpointRunState, ModelResult } from "./types";

interface QueuedTask<T> {
  run: () => Promise<T>;
  resolve: (value: T | PromiseLike<T>) => void;
  reject: (reason?: unknown) => void;
}

function createLimiter(concurrency: number) {
  let active = 0;
  const queue: Array<QueuedTask<unknown>> = [];

  const next = () => {
    while (active < concurrency && queue.length) {
      const task = queue.shift();
      if (!task) return;
      active += 1;
      task
        .run()
        .then(task.resolve, task.reject)
        .finally(() => {
          active -= 1;
          next();
        });
    }
  };

  return <T,>(run: () => Promise<T>) =>
    new Promise<T>((resolve, reject) => {
      queue.push({ run, resolve, reject } as QueuedTask<unknown>);
      next();
    });
}

function stoppedBy(error: unknown, signal: AbortSignal): boolean {
  return signal.aborted || (error instanceof DOMException && error.name === "AbortError");
}

export function useBatchTest(endpoints: Endpoint[], concurrency = 10) {
  const [results, setResults] = useState<ModelResult[]>([]);
  const [endpointRuns, setEndpointRuns] = useState<Record<string, EndpointRunState>>({});
  const [running, setRunning] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const runIdRef = useRef(0);

  const updateEndpoint = useCallback((id: string, patch: Partial<EndpointRunState>) => {
    setEndpointRuns((current) => {
      const previous = current[id] || { status: "idle", modelCount: 0 };
      return { ...current, [id]: { ...previous, ...patch } };
    });
  }, []);

  const updateResult = useCallback((key: string, patch: Partial<ModelResult>) => {
    setResults((current) =>
      current.map((result) => (result.key === key ? { ...result, ...patch } : result)),
    );
  }, []);

  const appendPreview = useCallback((key: string, text: string) => {
    if (!text) return;
    setResults((current) =>
      current.map((result) => {
        if (result.key !== key) return result;
        const next = `${result.preview || ""}${text}`
          .replace(/\s+/g, " ")
          .trimStart()
          .slice(0, 240);
        return { ...result, preview: next };
      }),
    );
  }, []);

  const runProbe = useCallback(
    async (endpoint: Endpoint, model: string, signal: AbortSignal, runId: number) => {
      const key = `${endpoint.id}\0${model}`;
      if (signal.aborted || runIdRef.current !== runId) {
        updateResult(key, { status: "stopped", error: "检测已停止。" });
        return;
      }

      updateResult(key, {
        status: "testing",
        startedAt: undefined,
        waitingForFirstByte: false,
        firstByteMs: undefined,
        firstByteWarningMs: undefined,
        timeoutMs: undefined,
      });
      try {
        const response = await probeEndpointModelStream(endpoint, model, signal, {
          onStarted: ({ timeoutMs, firstByteWarningMs }) => {
            if (signal.aborted || runIdRef.current !== runId) return;
            updateResult(key, {
              startedAt: Date.now(),
              waitingForFirstByte: true,
              timeoutMs,
              firstByteWarningMs,
            });
          },
          onFirstByte: (firstByteMs) => {
            if (signal.aborted || runIdRef.current !== runId) return;
            updateResult(key, { waitingForFirstByte: false, firstByteMs });
          },
          onDelta: (text) => {
            if (signal.aborted || runIdRef.current !== runId) return;
            appendPreview(key, text);
          },
        });
        if (runIdRef.current !== runId) return;
        updateResult(key, {
          status: response.ok ? "passed" : signal.aborted ? "stopped" : "failed",
          waitingForFirstByte: false,
          latencyMs: response.latencyMs,
          protocol: response.protocol,
          ...(response.preview !== undefined ? { preview: response.preview } : {}),
          firstByteMs: response.firstByteMs,
          error: response.error,
          httpStatus: response.status,
        });
      } catch (error) {
        if (runIdRef.current !== runId) return;
        updateResult(key, {
          status: stoppedBy(error, signal) ? "stopped" : "failed",
          waitingForFirstByte: false,
          error: stoppedBy(error, signal)
            ? "检测已停止。"
            : error instanceof Error
              ? error.message
              : "检测请求失败。",
        });
      }
    },
    [appendPreview, updateResult],
  );

  const runAll = useCallback(async () => {
    if (!endpoints.length || running) return;
    const runId = ++runIdRef.current;
    const controller = new AbortController();
    abortRef.current = controller;
    const limit = createLimiter(Math.max(1, Math.min(20, Math.round(concurrency))));

    setRunning(true);
    setResults([]);
    setEndpointRuns(
      Object.fromEntries(
        endpoints.map((endpoint) => [endpoint.id, { status: "idle", modelCount: 0 }]),
      ),
    );

    await Promise.allSettled(
      endpoints.map(async (endpoint) => {
        updateEndpoint(endpoint.id, { status: "discovering", modelCount: 0, error: undefined });
        try {
          const models = await discoverEndpointModels(endpoint, controller.signal);
          if (runIdRef.current !== runId) return;
          const rows = models.map<ModelResult>((model) => ({
            key: `${endpoint.id}\0${model}`,
            endpointId: endpoint.id,
            endpointName: endpoint.name,
            model,
            status: "pending",
          }));
          setResults((current) => [...current, ...rows]);
          updateEndpoint(endpoint.id, { status: "ready", modelCount: models.length });
          await Promise.all(
            models.map((model) =>
              limit(() => runProbe(endpoint, model, controller.signal, runId)),
            ),
          );
        } catch (error) {
          if (runIdRef.current !== runId) return;
          updateEndpoint(endpoint.id, {
            status: stoppedBy(error, controller.signal) ? "stopped" : "error",
            modelCount: 0,
            error: stoppedBy(error, controller.signal)
              ? "检测已停止。"
              : error instanceof Error
                ? error.message
                : "无法获取模型列表。",
          });
        }
      }),
    );

    if (runIdRef.current === runId) {
      setRunning(false);
      abortRef.current = null;
    }
  }, [concurrency, endpoints, runProbe, running, updateEndpoint]);

  const stop = useCallback(() => {
    abortRef.current?.abort();
    setResults((current) =>
      current.map((result) =>
        result.status === "pending" || result.status === "testing"
          ? {
              ...result,
              status: "stopped",
              waitingForFirstByte: false,
              error: "检测已停止。",
            }
          : result,
      ),
    );
  }, []);

  const retry = useCallback(
    async (endpoint: Endpoint, result: ModelResult) => {
      if (running) return;
      const runId = ++runIdRef.current;
      const controller = new AbortController();
      abortRef.current = controller;
      setRunning(true);
      updateResult(result.key, {
        status: "testing",
        error: undefined,
        preview: undefined,
        latencyMs: undefined,
        startedAt: undefined,
        waitingForFirstByte: false,
        firstByteMs: undefined,
        firstByteWarningMs: undefined,
        timeoutMs: undefined,
      });
      try {
        await runProbe(endpoint, result.model, controller.signal, runId);
      } finally {
        if (runIdRef.current === runId) {
          setRunning(false);
          abortRef.current = null;
        }
      }
    },
    [runProbe, running, updateResult],
  );

  const summary = useMemo(() => {
    const passed = results.filter((result) => result.status === "passed").length;
    const failed = results.filter((result) => result.status === "failed").length;
    const completed = results.filter((result) =>
      ["passed", "failed", "stopped"].includes(result.status),
    ).length;
    return { models: results.length, passed, failed, completed };
  }, [results]);

  return { results, endpointRuns, running, summary, runAll, stop, retry };
}
