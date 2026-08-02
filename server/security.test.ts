import { describe, expect, it } from "vitest";
import {
  isLocalNetworkAddress,
  isPrivateAddress,
  joinApiPath,
  normalizeBaseUrl,
} from "./security.js";
import { redact } from "./redact.js";

describe("endpoint security", () => {
  it("normalizes common endpoint forms", () => {
    expect(normalizeBaseUrl("api.example.com/v1/models")).toBe("https://api.example.com/v1");
    expect(normalizeBaseUrl("https://api.example.com/v1/")).toBe("https://api.example.com/v1");
  });

  it("joins versioned and unversioned API paths", () => {
    expect(joinApiPath("https://api.example.com/v1", "models")).toBe(
      "https://api.example.com/v1/models",
    );
    expect(joinApiPath("https://api.example.com/openai", "models")).toBe(
      "https://api.example.com/openai/v1/models",
    );
  });

  it("blocks private and reserved IP addresses", () => {
    expect(isPrivateAddress("127.0.0.1")).toBe(true);
    expect(isPrivateAddress("10.2.3.4")).toBe(true);
    expect(isPrivateAddress("192.168.1.5")).toBe(true);
    expect(isPrivateAddress("203.0.113.8")).toBe(true);
    expect(isPrivateAddress("::ffff:169.254.169.254")).toBe(true);
    expect(isPrivateAddress("1.1.1.1")).toBe(false);
    expect(isPrivateAddress("2606:4700:4700::1111")).toBe(false);
  });

  it("only trusts loopback and private LAN client addresses", () => {
    expect(isLocalNetworkAddress("127.0.0.1")).toBe(true);
    expect(isLocalNetworkAddress("192.168.1.5")).toBe(true);
    expect(isLocalNetworkAddress("10.2.3.4")).toBe(true);
    expect(isLocalNetworkAddress("::ffff:192.168.1.5")).toBe(true);
    expect(isLocalNetworkAddress("fe80::1")).toBe(true);
    expect(isLocalNetworkAddress("1.1.1.1")).toBe(false);
    expect(isLocalNetworkAddress("203.0.113.8")).toBe(false);
    expect(isLocalNetworkAddress("not-an-ip")).toBe(false);
  });

  it("redacts submitted and bearer keys", () => {
    const secret = "sk-test-secret-value-123";
    expect(redact(`Bearer ${secret} / ${secret}`, [secret])).not.toContain(secret);
    expect(redact(`Bearer ${secret} / ${secret}`, [secret])).toContain("[REDACTED]");
  });
});
