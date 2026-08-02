const bearerPattern = /Bearer\s+[A-Za-z0-9._~+/=-]+/gi;
const commonKeyPattern = /\b(?:sk|key|token)-[A-Za-z0-9._~+/=-]{8,}\b/gi;

export function redact(value: unknown, secrets: string[] = []): string {
  let text = value instanceof Error ? value.message : String(value ?? "");
  if (value instanceof Error && value.cause instanceof Error && value.cause.message) {
    text = `${text}: ${value.cause.message}`;
  }

  for (const secret of secrets) {
    if (secret) text = text.split(secret).join("[REDACTED]");
  }

  return text
    .replace(bearerPattern, "Bearer [REDACTED]")
    .replace(commonKeyPattern, "[REDACTED]")
    .slice(0, 800);
}

export function friendlyUpstreamError(status: number, detail: string): string {
  const suffix = detail ? ` ${detail}` : "";

  if (status === 400) return `请求参数不兼容。${suffix}`.trim();
  if (status === 401) return "认证失败，请检查 API Key。";
  if (status === 403) return "当前 API Key 没有访问权限。";
  if (status === 404) return `接口或模型不存在。${suffix}`.trim();
  if (status === 408 || status === 504) return "上游请求超时，请稍后重试。";
  if (status === 409) return `上游服务暂时冲突。${suffix}`.trim();
  if (status === 422) return `模型不支持本次文字测试。${suffix}`.trim();
  if (status === 429) return "请求过多、余额不足或已达到供应商限额。";
  if (status >= 500) return `上游服务暂时不可用（HTTP ${status}）。`;
  return `上游返回 HTTP ${status}。${suffix}`.trim();
}
