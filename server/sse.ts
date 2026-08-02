export interface SseMessage {
  event: string;
  data: string;
}

function parseBlock(block: string): SseMessage | undefined {
  let event = "message";
  const data: string[] = [];

  for (const rawLine of block.split(/\r?\n/)) {
    const line = rawLine.replace(/^\uFEFF/, "");
    if (!line || line.startsWith(":")) continue;
    const separator = line.indexOf(":");
    const field = separator === -1 ? line : line.slice(0, separator);
    const value = separator === -1 ? "" : line.slice(separator + 1).replace(/^ /, "");
    if (field === "event") event = value || "message";
    if (field === "data") data.push(value);
  }

  if (!data.length) return undefined;
  return { event, data: data.join("\n") };
}

export class SseDecoder {
  private buffer = "";

  push(chunk: string): SseMessage[] {
    this.buffer += chunk;
    const blocks = this.buffer.split(/\r?\n\r?\n/);
    this.buffer = blocks.pop() || "";
    return blocks.map(parseBlock).filter(Boolean) as SseMessage[];
  }

  finish(): SseMessage[] {
    const block = this.buffer.trim();
    this.buffer = "";
    const message = block ? parseBlock(block) : undefined;
    return message ? [message] : [];
  }
}

export function encodeSse(event: string, data: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}
