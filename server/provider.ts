import { fetch as undiciFetch, type Dispatcher } from "undici";
import type {
  ModelDescriptor,
  ProbeResult,
  ProbeStreamHooks,
  ResolvedConnection,
} from "./contracts.js";
import { friendlyUpstreamError, redact } from "./redact.js";
import { createSafeTarget, joinApiPath } from "./security.js";
import { SseDecoder } from "./sse.js";

const maxResponseBytes = 2 * 1024 * 1024;

function configuredDuration(name: string, fallback: number): number {
  const parsed = Number(process.env[name]);
  return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed) : fallback;
}

export const timeoutMs = Math.min(
  120_000,
  Math.max(60_000, configuredDuration("UPSTREAM_TIMEOUT_MS", 120_000)),
);
export const firstByteWarningMs = Math.min(
  timeoutMs - 1_000,
  configuredDuration("FIRST_BYTE_WARNING_MS", 20_000),
);
const testPrompt = "只回复：OK";

class UpstreamHttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function readTextLimited(
  response: Awaited<ReturnType<typeof undiciFetch>>,
): Promise<string> {
  const length = Number(response.headers.get("content-length") || 0);
  if (length > maxResponseBytes) throw new Error("上游响应超过 2 MB 限制。");
  if (!response.body) return "";

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let text = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxResponseBytes) {
      await reader.cancel();
      throw new Error("上游响应超过 2 MB 限制。");
    }
    text += decoder.decode(value, { stream: true });
  }

  return text + decoder.decode();
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new Error("上游返回了无法解析的 JSON。");
  }
}

function errorDetail(body: unknown): string {
  if (!body || typeof body !== "object") return "";
  const record = body as Record<string, unknown>;
  const error = record.error;
  if (typeof error === "string") return error;
  if (error && typeof error === "object") {
    const message = (error as Record<string, unknown>).message;
    if (typeof message === "string") return message;
  }
  if (typeof record.message === "string") return record.message;
  return "";
}

interface JsonRequest {
  url: string;
  dispatcher: Dispatcher;
  headers: Record<string, string>;
  method?: "GET" | "POST";
  body?: unknown;
  signal?: AbortSignal;
}

async function requestJson({
  url,
  dispatcher,
  headers,
  method = "GET",
  body,
  signal,
}: JsonRequest): Promise<unknown> {
  const combinedSignal = signal
    ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)])
    : AbortSignal.timeout(timeoutMs);
  const response = await undiciFetch(url, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: "manual",
    signal: combinedSignal,
    dispatcher,
  });

  if (response.status >= 300 && response.status < 400) {
    throw new Error("上游返回了重定向，已按安全策略拒绝。");
  }

  const text = await readTextLimited(response);
  const parsed = text ? parseJson(text) : {};
  if (!response.ok) throw new UpstreamHttpError(response.status, errorDetail(parsed));
  return parsed;
}

function headersFor(connection: ResolvedConnection): Record<string, string> {
  const common = { Accept: "application/json", "Content-Type": "application/json" };
  if (connection.protocol === "anthropic") {
    return {
      ...common,
      "x-api-key": connection.apiKey,
      "anthropic-version": "2023-06-01",
    };
  }
  if (connection.protocol === "gemini") {
    return { ...common, "x-goog-api-key": connection.apiKey };
  }
  return { ...common, Authorization: `Bearer ${connection.apiKey}` };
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
    const model = item as Record<string, unknown>;
    const id = typeof model.id === "string" ? model.id : model.name;
    return typeof id === "string" ? [id.replace(/^models\//, "")] : [];
  });

  return [...new Set(ids.filter(Boolean))].sort((a, b) => a.localeCompare(b));
}

export async function discoverModels(
  connection: ResolvedConnection,
  signal?: AbortSignal,
): Promise<ModelDescriptor[]> {
  const target = await createSafeTarget(connection.baseUrl);
  try {
    const body = await requestJson({
      url: joinApiPath(target.baseUrl, "models"),
      dispatcher: target.dispatcher,
      headers: headersFor(connection),
      signal,
    });
    const ids = modelIds(body);
    if (!ids.length) throw new Error("模型列表为空或格式不受支持。");
    return ids.map((id) => ({ id }));
  } catch (error) {
    if (error instanceof UpstreamHttpError) {
      throw new Error(
        friendlyUpstreamError(error.status, redact(error.message, [connection.apiKey])),
      );
    }
    if (error instanceof DOMException && error.name === "TimeoutError") {
      throw new Error("获取模型列表超时，请检查地址或稍后重试。");
    }
    throw new Error(redact(error, [connection.apiKey]));
  } finally {
    await target.dispatcher.close();
  }
}

function textFromContent(content: unknown): string {
  if (typeof content === "string") return content.trim();
  if (!Array.isArray(content)) return "";
  return content
    .flatMap((part) => {
      if (!part || typeof part !== "object") return [];
      const value = part as Record<string, unknown>;
      if (typeof value.text === "string") return [value.text];
      if (typeof value.output_text === "string") return [value.output_text];
      return [];
    })
    .join("\n")
    .trim();
}

function extractChatText(body: unknown): string {
  const choices = (body as Record<string, unknown>)?.choices;
  if (!Array.isArray(choices) || !choices[0] || typeof choices[0] !== "object") return "";
  const message = (choices[0] as Record<string, unknown>).message;
  if (!message || typeof message !== "object") return "";
  const record = message as Record<string, unknown>;
  return (
    textFromContent(record.content) ||
    textFromContent(record.reasoning_content) ||
    textFromContent(record.refusal)
  );
}

function extractResponseText(body: unknown): string {
  if (!body || typeof body !== "object") return "";
  const record = body as Record<string, unknown>;
  if (typeof record.output_text === "string") return record.output_text.trim();
  if (!Array.isArray(record.output)) return "";
  return record.output
    .flatMap((item) => {
      if (!item || typeof item !== "object") return [];
      return [textFromContent((item as Record<string, unknown>).content)];
    })
    .filter(Boolean)
    .join("\n")
    .trim();
}

function extractAnthropicText(body: unknown): string {
  if (!body || typeof body !== "object") return "";
  return textFromContent((body as Record<string, unknown>).content);
}

function extractGeminiText(body: unknown): string {
  if (!body || typeof body !== "object") return "";
  const candidates = (body as Record<string, unknown>).candidates;
  if (!Array.isArray(candidates) || !candidates[0] || typeof candidates[0] !== "object") return "";
  const content = (candidates[0] as Record<string, unknown>).content;
  if (!content || typeof content !== "object") return "";
  return textFromContent((content as Record<string, unknown>).parts);
}

function textFromStreamContent(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .flatMap((part) => {
      if (!part || typeof part !== "object") return [];
      const value = part as Record<string, unknown>;
      if (typeof value.text === "string") return [value.text];
      if (typeof value.output_text === "string") return [value.output_text];
      if (typeof value.summary_text === "string") return [value.summary_text];
      return [];
    })
    .join("");
}

function extractChatDelta(body: unknown): string {
  if (!body || typeof body !== "object") return "";
  const choices = (body as Record<string, unknown>).choices;
  if (!Array.isArray(choices) || !choices[0] || typeof choices[0] !== "object") return "";
  const delta = (choices[0] as Record<string, unknown>).delta;
  if (!delta || typeof delta !== "object") return "";
  const record = delta as Record<string, unknown>;
  return (
    textFromStreamContent(record.content) ||
    textFromStreamContent(record.reasoning_content) ||
    textFromStreamContent(record.reasoning) ||
    textFromStreamContent(record.refusal)
  );
}

function extractResponseDelta(body: unknown): string {
  if (!body || typeof body !== "object") return "";
  const record = body as Record<string, unknown>;
  if (
    /^response\.(?:output_text|reasoning_summary_text|refusal)\.delta$/.test(
      String(record.type || ""),
    ) &&
    typeof record.delta === "string"
  ) {
    return record.delta;
  }
  return "";
}

function extractAnthropicDelta(body: unknown): string {
  if (!body || typeof body !== "object") return "";
  const delta = (body as Record<string, unknown>).delta;
  if (!delta || typeof delta !== "object") return "";
  const record = delta as Record<string, unknown>;
  return textFromStreamContent(record.text) || textFromStreamContent(record.thinking);
}

function extractGeminiDelta(body: unknown): string {
  return extractGeminiText(body);
}

interface StreamRequest extends JsonRequest {
  extractDelta: (body: unknown) => string;
  extractFinal: (body: unknown) => string;
  onText: (text: string) => void;
}

function streamFailureDetail(body: unknown): string {
  if (!body || typeof body !== "object") return "";
  const record = body as Record<string, unknown>;
  const direct = errorDetail(record);
  if (direct) return direct;
  return errorDetail(record.response);
}

function finalTextFrom(body: unknown, extractFinal: (body: unknown) => string): string {
  if (Array.isArray(body)) return body.map(extractFinal).filter(Boolean).join("");
  if (body && typeof body === "object") {
    const record = body as Record<string, unknown>;
    return extractFinal(record.response || body);
  }
  return "";
}

async function requestStreamedText({
  url,
  dispatcher,
  headers,
  method = "POST",
  body,
  signal,
  extractDelta,
  extractFinal,
  onText,
}: StreamRequest): Promise<string> {
  const combinedSignal = signal
    ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)])
    : AbortSignal.timeout(timeoutMs);
  const response = await undiciFetch(url, {
    method,
    headers: { ...headers, Accept: "text/event-stream, application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: "manual",
    signal: combinedSignal,
    dispatcher,
  });

  if (response.status >= 300 && response.status < 400) {
    throw new Error("上游返回了重定向，已按安全策略拒绝。");
  }

  if (!response.ok) {
    const errorText = await readTextLimited(response);
    let parsed: unknown = {};
    if (errorText) {
      try {
        parsed = JSON.parse(errorText);
      } catch {
        parsed = { message: errorText.slice(0, 400) };
      }
    }
    throw new UpstreamHttpError(response.status, errorDetail(parsed));
  }

  const contentType = response.headers.get("content-type") || "";
  if (!contentType.includes("text/event-stream")) {
    const responseText = await readTextLimited(response);
    const parsed = responseText ? parseJson(responseText) : {};
    const text = finalTextFrom(parsed, extractFinal);
    if (!text) throw new UpstreamHttpError(422, "模型未返回文字内容");
    onText(text);
    return text;
  }

  if (!response.body) throw new Error("上游流式响应没有响应体。");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const sse = new SseDecoder();
  let totalBytes = 0;
  let fullText = "";

  const consume = (messages: ReturnType<SseDecoder["push"]>) => {
    for (const message of messages) {
      if (message.data === "[DONE]") continue;
      let payload: unknown;
      try {
        payload = JSON.parse(message.data);
      } catch {
        continue;
      }
      const detail = streamFailureDetail(payload);
      const eventType =
        payload && typeof payload === "object"
          ? String((payload as Record<string, unknown>).type || message.event)
          : message.event;
      if (detail && /(error|failed)$/i.test(eventType)) {
        throw new UpstreamHttpError(400, detail);
      }

      let text = extractDelta(payload);
      if (!text && !fullText) text = finalTextFrom(payload, extractFinal);
      if (!text) continue;
      fullText += text;
      onText(text);
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    totalBytes += value.byteLength;
    if (totalBytes > maxResponseBytes) {
      await reader.cancel();
      throw new Error("上游响应超过 2 MB 限制。");
    }
    consume(sse.push(decoder.decode(value, { stream: true })));
  }
  consume(sse.push(decoder.decode()));
  consume(sse.finish());

  if (!fullText.trim()) throw new UpstreamHttpError(422, "模型未返回文字内容");
  return fullText;
}

function preview(text: string): string {
  return text.replace(/\s+/g, " ").trim().slice(0, 240);
}

async function probeOpenAiStream(
  connection: ResolvedConnection,
  model: string,
  target: Awaited<ReturnType<typeof createSafeTarget>>,
  onText: (text: string) => void,
  signal?: AbortSignal,
): Promise<{ protocol: ProbeResult["protocol"]; text: string }> {
  try {
    const text = await requestStreamedText({
      url: joinApiPath(target.baseUrl, "chat/completions"),
      dispatcher: target.dispatcher,
      headers: headersFor(connection),
      body: {
        model,
        messages: [{ role: "user", content: testPrompt }],
        stream: true,
      },
      signal,
      extractDelta: extractChatDelta,
      extractFinal: extractChatText,
      onText,
    });
    return { protocol: "chat-completions", text };
  } catch (error) {
    if (
      !(error instanceof UpstreamHttpError) ||
      ![400, 404, 405, 422].includes(error.status)
    ) {
      throw error;
    }
  }

  const text = await requestStreamedText({
    url: joinApiPath(target.baseUrl, "responses"),
    dispatcher: target.dispatcher,
    headers: headersFor(connection),
    body: { model, input: testPrompt, stream: true },
    signal,
    extractDelta: extractResponseDelta,
    extractFinal: extractResponseText,
    onText,
  });
  return { protocol: "responses", text };
}

export async function probeModel(
  connection: ResolvedConnection,
  model: string,
  signal?: AbortSignal,
): Promise<ProbeResult> {
  return probeModelStream(
    connection,
    model,
    { onFirstByte: () => undefined, onDelta: () => undefined },
    signal,
  );
}

function initialProtocol(connection: ResolvedConnection): ProbeResult["protocol"] {
  if (connection.protocol === "anthropic") return "anthropic-messages";
  if (connection.protocol === "gemini") return "gemini-generate-content";
  return "chat-completions";
}

function probeErrorResult(
  error: unknown,
  connection: ResolvedConnection,
  signal: AbortSignal | undefined,
  startedAt: number,
  protocol: ProbeResult["protocol"],
  firstByteMs: number | undefined,
  partialText: string,
): ProbeResult {
  let message = redact(error, [connection.apiKey]);
  let status: number | undefined;

  if (error instanceof UpstreamHttpError) {
    status = error.status;
    message = friendlyUpstreamError(status, redact(error.message, [connection.apiKey]));
  } else if (
    (error instanceof DOMException && ["AbortError", "TimeoutError"].includes(error.name)) ||
    /aborted|timeout/i.test(message)
  ) {
    message = signal?.aborted
      ? "检测已停止。"
      : `请求超过 ${Math.ceil(timeoutMs / 1000)} 秒未完成。`;
  }

  return {
    ok: false,
    latencyMs: Math.round(performance.now() - startedAt),
    protocol,
    firstByteMs,
    preview: partialText.trim() ? preview(partialText) : undefined,
    status,
    error: message,
  };
}

export async function probeModelStream(
  connection: ResolvedConnection,
  model: string,
  hooks: ProbeStreamHooks,
  signal?: AbortSignal,
): Promise<ProbeResult> {
  const startedAt = performance.now();
  let protocol = initialProtocol(connection);
  let firstByteMs: number | undefined;
  let streamedText = "";
  let target: Awaited<ReturnType<typeof createSafeTarget>> | undefined;

  const onText = (text: string) => {
    if (!text) return;
    streamedText = `${streamedText}${text}`.slice(0, 4_096);
    if (firstByteMs === undefined && text.trim()) {
      firstByteMs = Math.round(performance.now() - startedAt);
      hooks.onFirstByte(firstByteMs);
    }
    hooks.onDelta(text);
  };

  try {
    target = await createSafeTarget(connection.baseUrl);
    let text = "";
    if (connection.protocol === "openai") {
      const result = await probeOpenAiStream(connection, model, target, onText, signal);
      protocol = result.protocol;
      text = result.text;
    } else if (connection.protocol === "anthropic") {
      text = await requestStreamedText({
        url: joinApiPath(target.baseUrl, "messages"),
        dispatcher: target.dispatcher,
        headers: headersFor(connection),
        body: {
          model,
          max_tokens: 16,
          messages: [{ role: "user", content: testPrompt }],
          stream: true,
        },
        signal,
        extractDelta: extractAnthropicDelta,
        extractFinal: extractAnthropicText,
        onText,
      });
    } else {
      const url = new URL(
        joinApiPath(
          target.baseUrl,
          `models/${encodeURIComponent(model)}:streamGenerateContent`,
        ),
      );
      url.searchParams.set("alt", "sse");
      text = await requestStreamedText({
        url: url.toString(),
        dispatcher: target.dispatcher,
        headers: headersFor(connection),
        body: { contents: [{ parts: [{ text: testPrompt }] }] },
        signal,
        extractDelta: extractGeminiDelta,
        extractFinal: extractGeminiText,
        onText,
      });
    }

    if (!text.trim()) throw new UpstreamHttpError(422, "模型未返回文字内容");
    return {
      ok: true,
      latencyMs: Math.round(performance.now() - startedAt),
      protocol,
      firstByteMs,
      preview: preview(text),
    };
  } catch (error) {
    return probeErrorResult(
      error,
      connection,
      signal,
      startedAt,
      protocol,
      firstByteMs,
      streamedText,
    );
  } finally {
    await target?.dispatcher.close().catch(() => undefined);
  }
}
