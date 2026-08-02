import type { Endpoint, ProbeResponse, ProviderProtocol } from "./types";

export const clientTimeoutMs = 120_000;
export const clientFirstByteWarningMs = 20_000;

export interface ClientProbeHandlers {
  onStarted: (settings: { timeoutMs: number; firstByteWarningMs: number }) => void;
  onFirstByte: (firstByteMs: number) => void;
  onDelta: (text: string) => void;
}

class ClientHttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "ClientHttpError";
  }
}

function joinApiPath(baseUrl: string, path: string): string {
  const url = new URL(baseUrl);
  const current = url.pathname.replace(/\/+$/, "");
  const normalizedPath = path.replace(/^\/+/, "");
  const hasVersion = /\/v\d+(?:beta)?$/i.test(current);
  url.pathname = `${current}/${hasVersion ? normalizedPath : `v1/${normalizedPath}`}`.replace(
    /\/{2,}/g,
    "/",
  );
  return url.toString();
}

function directAccessError(error: unknown): Error {
  if (error instanceof DOMException && error.name === "TimeoutError") {
    return new Error("本地 API 请求超时，请确认服务正在运行并检查地址。你也可以降低检测数量后重试。");
  }
  if (error instanceof DOMException && error.name === "AbortError") {
    return new Error("检测已停止。");
  }
  if (error instanceof TypeError) {
    return new Error(
      "浏览器无法直连该地址。请确认本地服务已启动，并允许来自当前页面的 CORS 请求。",
    );
  }
  return error instanceof Error ? error : new Error("本地 API 请求失败。");
}

async function directFetch(
  url: string,
  init: RequestInit,
  signal: AbortSignal,
): Promise<Response> {
  const controller = new AbortController();
  const timer = globalThis.setTimeout(
    () => controller.abort(new DOMException("Timeout", "TimeoutError")),
    clientTimeoutMs,
  );
  const abort = () => controller.abort(signal.reason);
  if (signal.aborted) abort();
  else signal.addEventListener("abort", abort, { once: true });
  try {
    return await fetch(url, {
      ...init,
      credentials: "omit",
      signal: controller.signal,
    });
  } catch (error) {
    throw directAccessError(error);
  } finally {
    globalThis.clearTimeout(timer);
    signal.removeEventListener("abort", abort);
  }
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new Error("本地 API 返回了无法解析的 JSON。");
  }
}

function errorDetail(body: unknown): string {
  if (!body || typeof body !== "object") return "";
  const record = body as Record<string, unknown>;
  if (typeof record.error === "string") return record.error;
  if (record.error && typeof record.error === "object") {
    const message = (record.error as Record<string, unknown>).message;
    if (typeof message === "string") return message;
  }
  return typeof record.message === "string" ? record.message : "";
}

async function readJson(response: Response): Promise<unknown> {
  const text = await response.text();
  const body = text ? parseJson(text) : {};
  if (!response.ok) {
    throw new ClientHttpError(
      response.status,
      errorDetail(body) || `请求失败（HTTP ${response.status}）`,
    );
  }
  return body;
}

function modelIds(body: unknown): string[] {
  if (!body || typeof body !== "object") return [];
  const record = body as Record<string, unknown>;
  const candidates = Array.isArray(record.data)
    ? record.data
    : Array.isArray(record.models)
      ? record.models
      : [];
  const ids = candidates.flatMap((item) => {
    if (typeof item === "string") return [item];
    if (!item || typeof item !== "object") return [];
    const value = item as Record<string, unknown>;
    const id = typeof value.id === "string" ? value.id : value.name;
    return typeof id === "string" ? [id.replace(/^models\//, "")] : [];
  });
  return [...new Set(ids.filter(Boolean))].sort((a, b) => a.localeCompare(b));
}

function protocolHeaders(endpoint: Endpoint): Record<string, string> {
  const common = { Accept: "application/json", "Content-Type": "application/json" };
  if (endpoint.protocol === "anthropic") {
    return {
      ...common,
      "x-api-key": endpoint.apiKey || "",
      "anthropic-version": "2023-06-01",
    };
  }
  if (endpoint.protocol === "gemini") {
    return { ...common, "x-goog-api-key": endpoint.apiKey || "" };
  }
  return { ...common, Authorization: `Bearer ${endpoint.apiKey || ""}` };
}

function textFromContent(content: unknown): string {
  if (typeof content === "string") return content.trim();
  if (!Array.isArray(content)) return "";
  return content
    .flatMap((part) => {
      if (!part || typeof part !== "object") return [];
      const value = part as Record<string, unknown>;
      return typeof value.text === "string" ? [value.text] : [];
    })
    .join("\n")
    .trim();
}

function openAiText(body: unknown): string {
  const choices = (body as Record<string, unknown>)?.choices;
  if (!Array.isArray(choices) || !choices[0] || typeof choices[0] !== "object") return "";
  const message = (choices[0] as Record<string, unknown>).message;
  return message && typeof message === "object"
    ? textFromContent((message as Record<string, unknown>).content)
    : "";
}

function responsesText(body: unknown): string {
  if (!body || typeof body !== "object") return "";
  const record = body as Record<string, unknown>;
  if (typeof record.output_text === "string") return record.output_text.trim();
  if (!Array.isArray(record.output)) return "";
  return record.output
    .flatMap((item) =>
      item && typeof item === "object"
        ? textFromContent((item as Record<string, unknown>).content)
        : "",
    )
    .join("\n")
    .trim();
}

function anthropicText(body: unknown): string {
  if (!body || typeof body !== "object") return "";
  return textFromContent((body as Record<string, unknown>).content);
}

function geminiText(body: unknown): string {
  if (!body || typeof body !== "object") return "";
  const candidates = (body as Record<string, unknown>).candidates;
  if (!Array.isArray(candidates) || !candidates[0] || typeof candidates[0] !== "object") return "";
  const content = (candidates[0] as Record<string, unknown>).content;
  return content && typeof content === "object"
    ? textFromContent((content as Record<string, unknown>).parts)
    : "";
}

export async function discoverClientModels(endpoint: Endpoint, signal: AbortSignal): Promise<string[]> {
  const response = await directFetch(
    joinApiPath(endpoint.baseUrl, "models"),
    { method: "GET", headers: protocolHeaders(endpoint) },
    signal,
  );
  const models = modelIds(await readJson(response));
  if (!models.length) throw new Error("模型列表为空或格式不受支持。");
  return models;
}

async function requestText(
  endpoint: Endpoint,
  path: string,
  body: unknown,
  signal: AbortSignal,
  markFirstByte: () => void,
  extract: (body: unknown) => string,
): Promise<{ body: unknown; text: string }> {
  const response = await directFetch(
    joinApiPath(endpoint.baseUrl, path),
    { method: "POST", headers: protocolHeaders(endpoint), body: JSON.stringify(body) },
    signal,
  );
  markFirstByte();
  const parsed = await readJson(response);
  return { body: parsed, text: extract(parsed) };
}

function fallbackStatus(status: number): boolean {
  return [400, 404, 405, 422].includes(status);
}

function redactClientSecret(message: string, secret: string): string {
  return secret ? message.split(secret).join("[REDACTED]") : message;
}

export async function probeClientModel(
  endpoint: Endpoint,
  model: string,
  signal: AbortSignal,
  handlers: ClientProbeHandlers,
): Promise<ProbeResponse> {
  const startedAt = performance.now();
  let firstByteMs: number | undefined;
  let protocol: ProbeResponse["protocol"] =
    endpoint.protocol === "anthropic"
      ? "anthropic-messages"
      : endpoint.protocol === "gemini"
        ? "gemini-generate-content"
        : "chat-completions";
  const markFirstByte = () => {
    if (firstByteMs !== undefined) return;
    firstByteMs = Math.round(performance.now() - startedAt);
    handlers.onFirstByte(firstByteMs);
  };

  handlers.onStarted({ timeoutMs: clientTimeoutMs, firstByteWarningMs: clientFirstByteWarningMs });
  try {
    let text = "";
    if (endpoint.protocol === "openai") {
      try {
        const result = await requestText(
          endpoint,
          "chat/completions",
          { model, messages: [{ role: "user", content: "Say OK in one short sentence." }], stream: false },
          signal,
          markFirstByte,
          openAiText,
        );
        text = result.text;
      } catch (error) {
        if (!(error instanceof ClientHttpError) || !fallbackStatus(error.status)) throw error;
        protocol = "responses";
        text = (
          await requestText(
            endpoint,
            "responses",
            { model, input: "Say OK in one short sentence.", stream: false },
            signal,
            markFirstByte,
            responsesText,
          )
        ).text;
      }
    } else if (endpoint.protocol === "anthropic") {
      text = (
        await requestText(
          endpoint,
          "messages",
          {
            model,
            max_tokens: 16,
            messages: [{ role: "user", content: "Say OK in one short sentence." }],
          },
          signal,
          markFirstByte,
          anthropicText,
        )
      ).text;
    } else {
      text = (
        await requestText(
          endpoint,
          `models/${encodeURIComponent(model)}:generateContent`,
          { contents: [{ parts: [{ text: "Say OK in one short sentence." }] }] },
          signal,
          markFirstByte,
          geminiText,
        )
      ).text;
    }

    if (!text.trim()) throw new Error("模型未返回文字内容。");
    handlers.onDelta(text);
    return {
      ok: true,
      latencyMs: Math.round(performance.now() - startedAt),
      protocol,
      firstByteMs,
      preview: text.replace(/\s+/g, " ").trim().slice(0, 240),
    };
  } catch (error) {
    const stopped = signal.aborted;
    const message = stopped
      ? "检测已停止。"
      : error instanceof ClientHttpError
        ? error.message
        : redactClientSecret(directAccessError(error).message, endpoint.apiKey || "");
    return {
      ok: false,
      latencyMs: Math.round(performance.now() - startedAt),
      protocol,
      firstByteMs,
      status: error instanceof ClientHttpError ? error.status : undefined,
      error: message,
    };
  }
}
