import initSqlJs from "sql.js";
import { parse as parseToml } from "smol-toml";
import type { LocalProvider, ProviderProtocol } from "./types";
import wasmUrl from "sql.js/dist/sql-wasm.wasm?url";

type SqlDatabase = import("sql.js").Database;

type DirectoryFile = File & { webkitRelativePath?: string };

/** Returns only CC Switch databases from a user-authorized folder selection. */
export function findCcSwitchDatabaseFiles(files: Iterable<File>): File[] {
  return [...files].filter((file) => {
    const candidate = file as DirectoryFile;
    return (
      file.name.toLowerCase() === "cc-switch.db" ||
      /(?:^|[\\/])\.cc-switch[\\/]cc-switch\.db$/i.test(candidate.webkitRelativePath || "")
    );
  });
}

function normalizeBaseUrl(input: string): string {
  let candidate = input.trim();
  if (!candidate) throw new Error("API 地址不能为空。");
  if (!/^https?:\/\//i.test(candidate)) candidate = `https://${candidate}`;
  const url = new URL(candidate);
  if (url.username || url.password || url.hash) throw new Error("API 地址格式无效。");
  url.search = "";
  url.hash = "";
  url.pathname = url.pathname
    .replace(/\/(models|chat\/completions|responses|messages)\/?$/i, "")
    .replace(/\/+$/, "");
  return url.toString().replace(/\/$/, "");
}

function firstString(value: unknown, keys: Set<string>): string | undefined {
  if (!value || typeof value !== "object") return undefined;
  for (const [key, nested] of Object.entries(value)) {
    if (keys.has(key.toLowerCase()) && typeof nested === "string" && nested.trim()) {
      return nested.trim();
    }
  }
  for (const nested of Object.values(value)) {
    const result = firstString(nested, keys);
    if (result) return result;
  }
  return undefined;
}

function parseJson(value: string): Record<string, unknown> | undefined {
  try {
    const parsed = JSON.parse(value) as unknown;
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : undefined;
  } catch {
    return undefined;
  }
}

function parseProvider(row: Record<string, unknown>): LocalProvider | undefined {
  const appType = typeof row.app_type === "string" ? row.app_type : "";
  const settings = parseJson(String(row.settings_config || ""));
  if (!settings) return undefined;

  let baseUrl: string | undefined;
  let apiKey: string | undefined;
  let protocol: ProviderProtocol;

  if (appType === "claude") {
    baseUrl = firstString(settings.env, new Set(["anthropic_base_url"]));
    apiKey = firstString(settings.env, new Set(["anthropic_auth_token", "anthropic_api_key"]));
    protocol = "anthropic";
  } else if (appType === "codex") {
    apiKey = firstString(settings.auth, new Set(["openai_api_key", "api_key"]));
    const config = typeof settings.config === "string" ? settings.config : "";
    try {
      baseUrl = firstString(parseToml(config), new Set(["base_url", "baseurl"]));
    } catch {
      baseUrl = undefined;
    }
    protocol = "openai";
  } else if (appType === "gemini") {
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
    const id = String(row.id || "");
    if (!id) return undefined;
    return {
      ref: `${appType}:${id}`,
      name: String(row.name || id),
      baseUrl: normalizeBaseUrl(baseUrl),
      protocol,
      appType,
      current: Boolean(Number(row.is_current || 0)),
      apiKey,
    };
  } catch {
    return undefined;
  }
}

function readRows(database: SqlDatabase): Record<string, unknown>[] {
  try {
    const result = database.exec(
      "SELECT id, app_type, name, settings_config, is_current FROM providers ORDER BY is_current DESC, app_type, sort_index",
    )[0];
    if (!result) return [];
    return result.values.map((values) =>
      Object.fromEntries(result.columns.map((column, index) => [column, values[index]])),
    );
  } catch {
    const result = database.exec(
      "SELECT id, app_type, name, settings_config, is_current FROM providers ORDER BY is_current DESC, app_type",
    )[0];
    if (!result) return [];
    return result.values.map((values) =>
      Object.fromEntries(result.columns.map((column, index) => [column, values[index]])),
    );
  }
}

export async function parseCcSwitchDatabase(file: File): Promise<{
  providers: LocalProvider[];
  skipped: number;
}> {
  const SQL = await initSqlJs({
    locateFile: () => wasmUrl,
  });
  const database = new SQL.Database(new Uint8Array(await file.arrayBuffer()));
  try {
    const rows = readRows(database);
    const providers = rows.map(parseProvider).filter(Boolean) as LocalProvider[];
    return { providers, skipped: rows.length - providers.length };
  } finally {
    database.close();
  }
}
