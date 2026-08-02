export type EndpointSource = "manual" | "cc-switch";
export type ProviderProtocol = "openai" | "anthropic" | "gemini";

export interface Endpoint {
  id: string;
  name: string;
  baseUrl: string;
  source: EndpointSource;
  apiKey?: string;
  providerRef?: string;
  protocol: ProviderProtocol;
  appType?: string;
  current?: boolean;
}

export interface LocalProvider {
  ref: string;
  name: string;
  baseUrl: string;
  protocol: ProviderProtocol;
  appType: string;
  current: boolean;
  apiKey?: string;
}

export type EndpointRunStatus = "idle" | "discovering" | "ready" | "error" | "stopped";

export interface EndpointRunState {
  status: EndpointRunStatus;
  modelCount: number;
  error?: string;
}

export type ProbeStatus = "pending" | "testing" | "passed" | "failed" | "stopped";

export interface ModelResult {
  key: string;
  endpointId: string;
  endpointName: string;
  model: string;
  status: ProbeStatus;
  latencyMs?: number;
  protocol?: string;
  preview?: string;
  error?: string;
  httpStatus?: number;
  startedAt?: number;
  waitingForFirstByte?: boolean;
  firstByteMs?: number;
  firstByteWarningMs?: number;
  timeoutMs?: number;
}

export interface ProbeResponse {
  ok: boolean;
  latencyMs: number;
  protocol: string;
  firstByteMs?: number;
  preview?: string;
  status?: number;
  error?: string;
}
