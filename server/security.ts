import dns from "node:dns/promises";
import { type LookupFunction } from "node:net";
import ipaddr from "ipaddr.js";
import { Agent } from "undici";

export function isPrivateAddress(address: string): boolean {
  try {
    let parsed = ipaddr.parse(address);
    if (parsed instanceof ipaddr.IPv6 && parsed.isIPv4MappedAddress()) {
      parsed = parsed.toIPv4Address();
    }
    return parsed.range() !== "unicast";
  } catch {
    return true;
  }
}

export function isLocalNetworkAddress(address: string): boolean {
  try {
    let parsed = ipaddr.parse(address);
    if (parsed instanceof ipaddr.IPv6 && parsed.isIPv4MappedAddress()) {
      parsed = parsed.toIPv4Address();
    }
    return ["private", "loopback", "linkLocal", "uniqueLocal"].includes(parsed.range());
  } catch {
    return false;
  }
}

export function normalizeBaseUrl(input: string): string {
  let candidate = input.trim();
  if (!candidate) throw new Error("请输入 API 地址。");
  if (!/^https?:\/\//i.test(candidate)) candidate = `https://${candidate}`;

  const url = new URL(candidate);
  if (url.username || url.password) throw new Error("API 地址不能包含用户名或密码。");
  if (url.hash) throw new Error("API 地址不能包含片段标识。");

  url.search = "";
  url.hash = "";
  url.pathname = url.pathname
    .replace(/\/(models|chat\/completions|responses|messages)\/?$/i, "")
    .replace(/\/+$/, "");

  return url.toString().replace(/\/$/, "");
}

export interface SafeTarget {
  baseUrl: string;
  dispatcher: Agent;
}

export async function createSafeTarget(input: string): Promise<SafeTarget> {
  const baseUrl = normalizeBaseUrl(input);
  const url = new URL(baseUrl);
  const allowHttp = process.env.ALLOW_HTTP_ENDPOINTS === "1";
  const allowPrivate = process.env.ALLOW_PRIVATE_ENDPOINTS === "1";

  if (url.protocol !== "https:" && !(allowHttp && url.protocol === "http:")) {
    throw new Error("公开部署仅允许 HTTPS API 地址。");
  }

  const records = await dns.lookup(url.hostname, { all: true, verbatim: true });
  if (!records.length) throw new Error("无法解析 API 地址。");
  if (!allowPrivate && records.some((record) => isPrivateAddress(record.address))) {
    throw new Error("不允许访问内网、回环或保留地址。");
  }

  const selected = records[0];
  const lookup: LookupFunction = (_hostname, options, callback) => {
    if (options.all) {
      callback(null, [selected]);
      return;
    }
    callback(null, selected.address, selected.family);
  };
  const dispatcher = new Agent({
    connect: {
      lookup,
    },
  });

  return { baseUrl, dispatcher };
}

export function joinApiPath(baseUrl: string, path: string): string {
  const normalizedPath = path.replace(/^\/+/, "");
  const url = new URL(baseUrl);
  const current = url.pathname.replace(/\/+$/, "");
  const hasVersion = /\/v\d+(?:beta)?$/i.test(current);
  const versionedPath = hasVersion ? normalizedPath : `v1/${normalizedPath}`;
  url.pathname = `${current}/${versionedPath}`.replace(/\/{2,}/g, "/");
  return url.toString();
}

export function isLoopbackHost(host: string): boolean {
  return host === "127.0.0.1" || host === "localhost" || host === "::1";
}
