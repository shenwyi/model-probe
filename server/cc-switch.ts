import { createHmac, randomBytes } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { parse as parseToml } from "smol-toml";
import type {
  LocalProviderMetadata,
  ProviderProtocol,
  ResolvedConnection,
} from "./contracts.js";
import { normalizeBaseUrl } from "./security.js";

interface ProviderRow {
  id: string;
  app_type: string;
  name: string;
  settings_config: string;
  is_current: number;
}

interface ParsedProvider extends LocalProviderMetadata {
  apiKey: string;
}

const referenceSecret = randomBytes(32);

function databasePath(): string {
  return process.env.CC_SWITCH_DB_PATH || path.join(os.homedir(), ".cc-switch", "cc-switch.db");
}

function makeReference(id: string, appType: string): string {
  return createHmac("sha256", referenceSecret)
    .update(`${appType}\0${id}`)
    .digest("base64url")
    .slice(0, 24);
}

function firstString(object: unknown, keys: Set<string>): string | undefined {
  if (!object || typeof object !== "object") return undefined;

  for (const [key, value] of Object.entries(object)) {
    if (keys.has(key.toLowerCase()) && typeof value === "string" && value.trim()) {
      return value.trim();
    }
  }

  for (const value of Object.values(object)) {
    const nested = firstString(value, keys);
    if (nested) return nested;
  }

  return undefined;
}

function parseJson(value: string): Record<string, unknown> | undefined {
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === "object" ? parsed : undefined;
  } catch {
    return undefined;
  }
}

function parseProvider(row: ProviderRow): ParsedProvider | undefined {
  const settings = parseJson(row.settings_config);
  if (!settings) return undefined;

  let baseUrl: string | undefined;
  let apiKey: string | undefined;
  let protocol: ProviderProtocol;

  if (row.app_type === "claude") {
    const env = settings.env;
    baseUrl = firstString(env, new Set(["anthropic_base_url"]));
    apiKey = firstString(env, new Set(["anthropic_auth_token", "anthropic_api_key"]));
    protocol = "anthropic";
  } else if (row.app_type === "codex") {
    apiKey = firstString(settings.auth, new Set(["openai_api_key"]));
    const config = typeof settings.config === "string" ? settings.config : "";
    try {
      baseUrl = firstString(parseToml(config), new Set(["base_url", "baseurl"]));
    } catch {
      baseUrl = undefined;
    }
    protocol = "openai";
  } else if (row.app_type === "gemini") {
    apiKey = firstString(
      settings.env,
      new Set(["gemini_api_key", "google_api_key", "google_gemini_api_key"]),
    );
    baseUrl =
      firstString(
        settings.env,
        new Set(["gemini_base_url", "google_gemini_base_url", "google_api_base_url"]),
      ) || (apiKey ? "https://generativelanguage.googleapis.com/v1beta" : undefined);
    protocol = "gemini";
  } else {
    return undefined;
  }

  if (!baseUrl || !apiKey) return undefined;

  try {
    return {
      ref: makeReference(row.id, row.app_type),
      name: row.name,
      baseUrl: normalizeBaseUrl(baseUrl),
      protocol,
      appType: row.app_type,
      current: Boolean(row.is_current),
      apiKey,
    };
  } catch {
    return undefined;
  }
}

function readRows(): ProviderRow[] {
  const file = databasePath();
  if (!fs.existsSync(file)) return [];

  const database = new DatabaseSync(file, { readOnly: true });
  try {
    return database
      .prepare(
        "SELECT id, app_type, name, settings_config, is_current FROM providers ORDER BY is_current DESC, app_type, sort_index",
      )
      .all() as unknown as ProviderRow[];
  } finally {
    database.close();
  }
}

function parsedProviders(): { providers: ParsedProvider[]; skipped: number } {
  const rows = readRows();
  const providers = rows.map(parseProvider).filter(Boolean) as ParsedProvider[];
  return { providers, skipped: rows.length - providers.length };
}

export function listCcSwitchProviders(): {
  providers: LocalProviderMetadata[];
  skipped: number;
} {
  const { providers, skipped } = parsedProviders();
  return {
    providers: providers.map(({ apiKey: _apiKey, ...metadata }) => metadata),
    skipped,
  };
}

export function resolveCcSwitchProvider(providerRef: string): ResolvedConnection {
  const provider = parsedProviders().providers.find((item) => item.ref === providerRef);
  if (!provider) throw new Error("CC Switch 提供商不存在或本地引用已失效，请重新导入。");

  return {
    name: provider.name,
    baseUrl: provider.baseUrl,
    apiKey: provider.apiKey,
    protocol: provider.protocol,
    source: "cc-switch",
  };
}

export function ccSwitchDatabaseExists(): boolean {
  return fs.existsSync(databasePath());
}
