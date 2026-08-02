import type { Endpoint, ProbeResponse } from "./types";
import { discoverClientModels, probeClientModel, type ClientProbeHandlers } from "./clientProvider";

export async function discoverEndpointModels(
  endpoint: Endpoint,
  signal: AbortSignal,
): Promise<string[]> {
  return discoverClientModels(endpoint, signal);
}

export async function probeEndpointModel(
  endpoint: Endpoint,
  model: string,
  signal: AbortSignal,
): Promise<ProbeResponse> {
  return probeClientModel(endpoint, model, signal, {
    onStarted: () => undefined,
    onFirstByte: () => undefined,
    onDelta: () => undefined,
  });
}

export async function probeEndpointModelStream(
  endpoint: Endpoint,
  model: string,
  signal: AbortSignal,
  handlers: ClientProbeHandlers,
): Promise<ProbeResponse> {
  return probeClientModel(endpoint, model, signal, handlers);
}
