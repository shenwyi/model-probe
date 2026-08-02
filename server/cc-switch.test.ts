import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { listCcSwitchProviders, resolveCcSwitchProvider } from "./cc-switch.js";

const tempDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "model-probe-cc-switch-"));
const testDatabase = path.join(tempDirectory, "cc-switch.db");

beforeAll(() => {
  const database = new DatabaseSync(testDatabase);
  database.exec(`
    CREATE TABLE providers (
      id TEXT,
      app_type TEXT,
      name TEXT,
      settings_config TEXT,
      is_current INTEGER,
      sort_index INTEGER
    );
  `);
  database
    .prepare("INSERT INTO providers VALUES (?, ?, ?, ?, ?, ?)")
    .run(
      "codex-one",
      "codex",
      "Test Codex",
      JSON.stringify({
        auth: { OPENAI_API_KEY: "sk-local-secret-value" },
        config: '[model_providers.test]\nbase_url = "https://api.example.com/v1"',
      }),
      1,
      0,
    );
  database
    .prepare("INSERT INTO providers VALUES (?, ?, ?, ?, ?, ?)")
    .run("gemini-empty", "gemini", "No credentials", JSON.stringify({ env: {} }), 0, 1);
  database.close();
  process.env.CC_SWITCH_DB_PATH = testDatabase;
});

afterAll(() => {
  delete process.env.CC_SWITCH_DB_PATH;
  fs.rmSync(tempDirectory, { recursive: true, force: true });
});

describe("CC Switch adapter", () => {
  it("lists safe metadata and counts unsupported records", () => {
    const result = listCcSwitchProviders();
    expect(result.providers).toHaveLength(1);
    expect(result.skipped).toBe(1);
    expect(result.providers[0]).toMatchObject({
      name: "Test Codex",
      baseUrl: "https://api.example.com/v1",
      protocol: "openai",
      current: true,
    });
    expect(JSON.stringify(result)).not.toContain("sk-local-secret-value");
  });

  it("resolves an opaque reference server-side", () => {
    const metadata = listCcSwitchProviders().providers[0];
    const resolved = resolveCcSwitchProvider(metadata.ref);
    expect(resolved.apiKey).toBe("sk-local-secret-value");
    expect(metadata.ref).not.toContain("codex-one");
  });
});
