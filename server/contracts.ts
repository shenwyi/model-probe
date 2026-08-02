export type ProviderProtocol = "openai" | "anthropic" | "gemini";

export interface ManualConnectionInput {
  kind: "manual";
  name: string;
  baseUrl: string;
  apiKey: string;
}

export interface CcSwitchConnectionInput {
  kind: "cc-switch";
  providerRef: string;
}

export type ConnectionInput = ManualConnectionInput | CcSwitchConnectionInput;

export interface ResolvedConnection {
  name: string;
  baseUrl: string;
  apiKey: string;
  protocol: ProviderProtocol;
  source: "manual" | "cc-switch";
}

export interface LocalProviderMetadata {
  ref: string;
  name: string;
  baseUrl: string;
  protocol: ProviderProtocol;
  appType: string;
  current: boolean;
}

export interface ModelDescriptor {
  id: string;
}

export interface ProbeResult {
  ok: boolean;
  latencyMs: number;
  protocol: "chat-completions" | "responses" | "anthropic-messages" | "gemini-generate-content";
  firstByteMs?: number;
  preview?: string;
  status?: number;
  error?: string;
}

export interface ProbeStreamHooks {
  onFirstByte: (firstByteMs: number) => void;
  onDelta: (text: string) => void;
}
