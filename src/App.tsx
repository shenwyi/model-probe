import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  Braces,
  CheckCheck,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CircleAlert,
  CircleDashed,
  Clock3,
  Database,
  Eye,
  EyeOff,
  FolderSearch,
  KeyRound,
  LoaderCircle,
  LockKeyhole,
  ListChecks,
  Play,
  Plus,
  RefreshCw,
  Search,
  Server,
  ShieldCheck,
  Square,
  Trash2,
  XCircle,
} from "lucide-react";
import { AdSlot } from "./AdSlot";
import { findCcSwitchDatabaseFiles, parseCcSwitchDatabase } from "./ccSwitchClient";
import type {
  Endpoint,
  EndpointRunState,
  LocalProvider,
  ModelResult,
  ProbeStatus,
} from "./types";
import { formatWaitingDuration } from "./time";
import { useBatchTest } from "./useBatchTest";

function normalizeClientUrl(value: string): string {
  const candidate = /^https?:\/\//i.test(value.trim()) ? value.trim() : `https://${value.trim()}`;
  const url = new URL(candidate);
  if (!/^https?:$/.test(url.protocol)) throw new Error("仅支持 HTTP 或 HTTPS 地址。");
  return url.toString().replace(/\/$/, "");
}

function endpointProtocolLabel(endpoint: Endpoint): string {
  if (endpoint.protocol === "anthropic") return "Anthropic";
  if (endpoint.protocol === "gemini") return "Gemini";
  return "OpenAI";
}

function runLabel(run?: EndpointRunState): string {
  if (!run || run.status === "idle") return "等待检测";
  if (run.status === "discovering") return "正在发现模型";
  if (run.status === "ready") return `${run.modelCount} 个模型`;
  if (run.status === "stopped") return "已停止";
  return "发现失败";
}

function StatusIcon({ status }: { status: ProbeStatus }) {
  if (status === "passed") return <CheckCircle2 aria-hidden="true" />;
  if (status === "failed") return <XCircle aria-hidden="true" />;
  if (status === "testing") return <LoaderCircle className="spin" aria-hidden="true" />;
  if (status === "stopped") return <Square aria-hidden="true" />;
  return <CircleDashed aria-hidden="true" />;
}

function statusLabel(status: ProbeStatus) {
  return {
    pending: "排队中",
    testing: "检测中",
    passed: "通过",
    failed: "未通过",
    stopped: "已停止",
  }[status];
}

interface ConnectionFormProps {
  disabled: boolean;
  onAdd: (endpoint: Omit<Endpoint, "id">) => void;
}

interface ConcurrencyControlProps {
  value: number;
  disabled: boolean;
  onChange: (value: number) => void;
}

function ConcurrencyControl({ value, disabled, onChange }: ConcurrencyControlProps) {
  return (
    <label className="concurrency-control" htmlFor="probe-concurrency">
      <span className="concurrency-label">
        <strong>检测并发数</strong>
        <output htmlFor="probe-concurrency">{value}</output>
      </span>
      <input
        id="probe-concurrency"
        type="range"
        min="1"
        max="20"
        step="1"
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        disabled={disabled}
        aria-label="检测并发数"
        aria-valuetext={`${value} 个并发请求`}
      />
      <span className="concurrency-hint">1–20 个同时请求</span>
    </label>
  );
}

function ConnectionForm({ disabled, onAdd }: ConnectionFormProps) {
  const [name, setName] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [error, setError] = useState("");

  const submit = (event: FormEvent) => {
    event.preventDefault();
    try {
      const normalizedUrl = normalizeClientUrl(baseUrl);
      if (!apiKey.trim()) throw new Error("请输入 API Key。");
      onAdd({
        name: name.trim() || new URL(normalizedUrl).hostname,
        baseUrl: normalizedUrl,
        apiKey: apiKey.trim(),
        source: "manual",
        protocol: "openai",
      });
      setName("");
      setBaseUrl("");
      setApiKey("");
      setShowKey(false);
      setError("");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "连接信息无效。");
    }
  };

  return (
    <form className="connection-form" onSubmit={submit} noValidate>
        <div className="form-heading">
        <div>
          <span className="section-kicker">手动添加</span>
          <h3>新 API 端点</h3>
        </div>
          <Plus aria-hidden="true" />
        </div>
        <p className="connection-mode-note">
          浏览器直连 · 支持 HTTP、localhost 和 127.0.0.1
        </p>

      <label className="field">
        <span>名称 <em>可选</em></span>
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="例如：生产环境"
          autoComplete="off"
          disabled={disabled}
        />
      </label>

      <label className="field">
        <span>API 地址</span>
        <input
          value={baseUrl}
          onChange={(event) => setBaseUrl(event.target.value)}
          placeholder="https://api.example.com/v1"
          inputMode="url"
          autoCapitalize="none"
          spellCheck={false}
          disabled={disabled}
          required
        />
      </label>

      <div className="field">
        <label htmlFor="manual-api-key">API Key</label>
        <div className="key-input">
          <input
            id="manual-api-key"
            type={showKey ? "text" : "password"}
            value={apiKey}
            onChange={(event) => setApiKey(event.target.value)}
            placeholder="sk-..."
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            disabled={disabled}
            required
          />
          <button
            className="icon-button"
            type="button"
            onClick={() => setShowKey((value) => !value)}
            aria-label={showKey ? "隐藏 API Key" : "显示 API Key"}
            title={showKey ? "隐藏 API Key" : "显示 API Key"}
            disabled={disabled}
          >
            {showKey ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
          </button>
        </div>
      </div>

      {error ? (
        <p className="form-error" role="alert">
          <CircleAlert aria-hidden="true" />
          {error}
        </p>
      ) : null}

      <button className="button button-secondary add-button" type="submit" disabled={disabled}>
        <Plus aria-hidden="true" />
        加入检测列表
      </button>
    </form>
  );
}

interface EndpointListProps {
  endpoints: Endpoint[];
  endpointRuns: Record<string, EndpointRunState>;
  disabled: boolean;
  onRemove: (id: string) => void;
}

interface CcSwitchImporterProps {
  providers: LocalProvider[];
  skipped: number;
  endpoints: Endpoint[];
  disabled: boolean;
  onImport: (providers: LocalProvider[]) => void;
  onChooseFile?: (file: File) => void;
  loading?: boolean;
  fileName?: string;
  error?: string;
}

export function CcSwitchImporter({
  providers,
  skipped,
  endpoints,
  disabled,
  onImport,
  onChooseFile,
  loading = false,
  fileName,
  error,
}: CcSwitchImporterProps) {
  const [open, setOpen] = useState(false);
  const [selectedRefs, setSelectedRefs] = useState<Set<string>>(new Set());
  const [lastImported, setLastImported] = useState(0);
  const existingRefs = useMemo(
    () => new Set(endpoints.flatMap((endpoint) => endpoint.providerRef || [])),
    [endpoints],
  );
  const availableProviders = providers.filter((provider) => !existingRefs.has(provider.ref));
  const selectedProviders = availableProviders.filter((provider) => selectedRefs.has(provider.ref));
  const allSelected =
    availableProviders.length > 0 && selectedProviders.length === availableProviders.length;
  const currentCount = providers.filter((provider) => provider.current).length;

  const toggleProvider = (providerRef: string) => {
    setLastImported(0);
    setSelectedRefs((current) => {
      const next = new Set(current);
      if (next.has(providerRef)) next.delete(providerRef);
      else next.add(providerRef);
      return next;
    });
  };

  const toggleAll = () => {
    setLastImported(0);
    setSelectedRefs(
      allSelected ? new Set() : new Set(availableProviders.map((provider) => provider.ref)),
    );
  };

  const importSelected = () => {
    if (!selectedProviders.length) return;
    onImport(selectedProviders);
    setLastImported(selectedProviders.length);
    setSelectedRefs(new Set());
  };

  return (
    <>
      <div className="cc-switch-banner">
        <div className="cc-switch-icon"><Database aria-hidden="true" /></div>
        <div className="cc-switch-copy">
          <strong>检测到 CC Switch</strong>
          <span>
            {providers.length} 个可用端点
            {currentCount ? ` · ${currentCount} 个当前启用` : ""}
            {skipped ? ` · ${skipped} 个配置已跳过` : ""}
          </span>
        </div>
        <div className="cc-switch-actions">
          <button
            className="button button-secondary"
            type="button"
            onClick={() => setOpen((value) => !value)}
            aria-expanded={open}
            aria-controls="cc-switch-provider-picker"
            disabled={disabled}
          >
            <ListChecks aria-hidden="true" />
            选择端点
            {open ? <ChevronUp aria-hidden="true" /> : <ChevronDown aria-hidden="true" />}
          </button>
        </div>
      </div>

      {open ? (
        <section
          className="cc-switch-picker"
          id="cc-switch-provider-picker"
          aria-labelledby="cc-switch-picker-title"
        >
          <div className="cc-switch-picker-toolbar">
            <div>
              <strong id="cc-switch-picker-title">选择要加入的端点</strong>
              <span>{availableProviders.length} 个可选 · {endpoints.length} 个已在检测列表</span>
            </div>
            <button
              className="button button-tertiary select-all-button"
              type="button"
              onClick={toggleAll}
              disabled={disabled || !availableProviders.length}
            >
              <CheckCheck aria-hidden="true" />
              {allSelected ? "取消全选" : "全选"}
            </button>
          </div>

          <div className="cc-switch-provider-list">
            {providers.map((provider) => {
              const imported = existingRefs.has(provider.ref);
              return (
                <label
                  className={`cc-switch-provider${imported ? " cc-switch-provider-imported" : ""}`}
                  key={provider.ref}
                >
                  <input
                    type="checkbox"
                    checked={!imported && selectedRefs.has(provider.ref)}
                    onChange={() => toggleProvider(provider.ref)}
                    disabled={disabled || imported}
                  />
                  <span className="cc-switch-provider-copy">
                    <span className="cc-switch-provider-title">
                      <strong>{provider.name}</strong>
                      {provider.current ? <span className="badge badge-current">当前</span> : null}
                      <span className="badge">{provider.protocol === "openai" ? "OpenAI" : provider.protocol === "anthropic" ? "Anthropic" : "Gemini"}</span>
                    </span>
                    <code title={provider.baseUrl}>{provider.baseUrl}</code>
                  </span>
                  <span className="cc-switch-provider-state">{imported ? "已加入" : "可加入"}</span>
                </label>
              );
            })}
          </div>

          <div className="cc-switch-picker-footer">
            <span aria-live="polite">
              {lastImported
                ? `已加入 ${lastImported} 个端点`
                : `${selectedProviders.length} 个待加入`}
            </span>
            <button
              className="button button-primary"
              type="button"
              onClick={importSelected}
              disabled={disabled || !selectedProviders.length}
            >
              <Plus aria-hidden="true" />
              加入所选（{selectedProviders.length}）
            </button>
          </div>
        </section>
      ) : null}
    </>
  );
}

interface LocalCcSwitchImportProps {
  providers: LocalProvider[];
  skipped: number;
  endpoints: Endpoint[];
  disabled: boolean;
  loading: boolean;
  fileName: string;
  error: string;
  onChooseFile: (file: File) => void;
  onChooseDirectory: (files: FileList) => void;
  onImport: (providers: LocalProvider[]) => void;
}

function LocalCcSwitchImport({
  providers,
  skipped,
  endpoints,
  disabled,
  loading,
  fileName,
  error,
  onChooseFile,
  onChooseDirectory,
  onImport,
}: LocalCcSwitchImportProps) {
  const [open, setOpen] = useState(false);
  const [selectedRefs, setSelectedRefs] = useState<Set<string>>(new Set());
  const directoryInputRef = useRef<HTMLInputElement | null>(null);
  const existingRefs = useMemo(
    () => new Set(endpoints.flatMap((endpoint) => endpoint.providerRef || [])),
    [endpoints],
  );
  const available = providers.filter((provider) => !existingRefs.has(provider.ref));
  const selected = available.filter((provider) => selectedRefs.has(provider.ref));
  const allSelected = available.length > 0 && selected.length === available.length;
  const showFolderFallback = Boolean(error);
  const toggleAll = () => setSelectedRefs(allSelected ? new Set() : new Set(available.map((p) => p.ref)));
  const importSelected = () => {
    if (!selected.length) return;
    onImport(selected);
    setSelectedRefs(new Set());
  };

  return (
    <div className="cc-switch-local-import">
      <div className="cc-switch-banner">
        <div className="cc-switch-icon"><Database aria-hidden="true" /></div>
        <div className="cc-switch-copy">
          <strong>{providers.length ? "已导入 CC Switch" : "导入本机 CC Switch"}</strong>
          <span>
            {providers.length ? `${providers.length} 个可用端点` : "选择本机 cc-switch.db，浏览器仅在内存中读取"}
            {skipped ? ` · ${skipped} 个配置已跳过` : ""}
          </span>
          {fileName ? <code className="cc-switch-file-name">{fileName}</code> : null}
          {!fileName ? <code className="cc-switch-default-path">默认位置：%USERPROFILE%\.cc-switch\cc-switch.db</code> : null}
          {error ? <span className="cc-switch-inline-error" role="alert">{error}</span> : null}
        </div>
        <div className="cc-switch-actions">
          <label className="button button-secondary file-button">
            <Database aria-hidden="true" />
            {loading ? "正在读取…" : "从默认位置导入"}
            <input
              type="file"
              accept=".db,.sqlite,.sqlite3,application/octet-stream"
              hidden
              disabled={disabled || loading}
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) onChooseFile(file);
                event.currentTarget.value = "";
              }}
            />
          </label>
          {showFolderFallback ? (
            <button
              className="button button-tertiary"
              type="button"
              onClick={() => directoryInputRef.current?.click()}
              disabled={disabled || loading}
              title="选择用户目录或 .cc-switch 目录后，在浏览器本地查找 cc-switch.db"
            >
              <FolderSearch aria-hidden="true" />
              扫描文件夹
            </button>
          ) : null}
          <input
            ref={(element) => {
              directoryInputRef.current = element;
              element?.setAttribute("webkitdirectory", "");
            }}
            type="file"
            multiple
            hidden
            onChange={(event) => {
              const files = event.currentTarget.files;
              if (files?.length) onChooseDirectory(files);
              event.currentTarget.value = "";
            }}
          />
          <button
            className="button button-secondary"
            type="button"
            onClick={() => setOpen((value) => !value)}
            disabled={disabled || !providers.length}
            aria-expanded={open}
          >
            <ListChecks aria-hidden="true" />
            选择端点
            {open ? <ChevronUp aria-hidden="true" /> : <ChevronDown aria-hidden="true" />}
          </button>
        </div>
      </div>
      {open && providers.length ? (
        <section className="cc-switch-picker" aria-label="选择要导入的端点">
          <div className="cc-switch-picker-toolbar">
            <div><strong>选择要加入的端点</strong><span>{available.length} 个可选</span></div>
            <button className="button button-tertiary select-all-button" type="button" onClick={toggleAll} disabled={!available.length}>
              <CheckCheck aria-hidden="true" />{allSelected ? "取消全选" : "全选"}
            </button>
          </div>
          <div className="cc-switch-provider-list">
            {providers.map((provider) => {
              const imported = existingRefs.has(provider.ref);
              return (
                <label className={`cc-switch-provider${imported ? " cc-switch-provider-imported" : ""}`} key={provider.ref}>
                  <input type="checkbox" checked={!imported && selectedRefs.has(provider.ref)} disabled={disabled || imported} onChange={() => setSelectedRefs((current) => {
                    const next = new Set(current);
                    if (next.has(provider.ref)) next.delete(provider.ref); else next.add(provider.ref);
                    return next;
                  })} />
                  <span className="cc-switch-provider-copy"><span className="cc-switch-provider-title"><strong>{provider.name}</strong><span className="badge">{provider.protocol === "openai" ? "OpenAI" : provider.protocol === "anthropic" ? "Anthropic" : "Gemini"}</span></span><code title={provider.baseUrl}>{provider.baseUrl}</code></span>
                  <span className="cc-switch-provider-state">{imported ? "已加入" : "可加入"}</span>
                </label>
              );
            })}
          </div>
          <div className="cc-switch-picker-footer">
            <span aria-live="polite">{selected.length} 个待加入</span>
            <button className="button button-primary" type="button" onClick={importSelected} disabled={disabled || !selected.length}><Plus aria-hidden="true" />加入所选（{selected.length}）</button>
          </div>
        </section>
      ) : null}
    </div>
  );
}

function EndpointList({ endpoints, endpointRuns, disabled, onRemove }: EndpointListProps) {
  return (
    <div className="endpoint-list" aria-live="polite">
      {endpoints.length ? (
        endpoints.map((endpoint) => {
          const run = endpointRuns[endpoint.id];
          return (
            <article className="endpoint-row" key={endpoint.id}>
              <div className={`endpoint-icon endpoint-icon-${endpoint.source}`}>
                {endpoint.source === "cc-switch" ? (
                  <Database aria-hidden="true" />
                ) : (
                  <Server aria-hidden="true" />
                )}
              </div>
              <div className="endpoint-copy">
                <div className="endpoint-title-line">
                  <h3>{endpoint.name}</h3>
                  {endpoint.current ? <span className="badge badge-current">当前</span> : null}
                  <span className="badge">{endpointProtocolLabel(endpoint)}</span>
                </div>
                <code title={endpoint.baseUrl}>{endpoint.baseUrl}</code>
                {run?.error ? <p className="endpoint-error">{run.error}</p> : null}
              </div>
              <div className="endpoint-meta">
                <span className={`run-state run-state-${run?.status || "idle"}`}>
                  {run?.status === "discovering" ? (
                    <LoaderCircle className="spin" aria-hidden="true" />
                  ) : run?.status === "error" ? (
                    <XCircle aria-hidden="true" />
                  ) : run?.status === "ready" ? (
                    <CheckCircle2 aria-hidden="true" />
                  ) : (
                    <CircleDashed aria-hidden="true" />
                  )}
                  {runLabel(run)}
                </span>
                <span className="credential-state">
                  <KeyRound aria-hidden="true" />
                  {endpoint.source === "cc-switch" ? "本地引用" : "本次会话"}
                </span>
              </div>
              <button
                className="icon-button remove-button"
                type="button"
                onClick={() => onRemove(endpoint.id)}
                disabled={disabled}
                aria-label={`移除 ${endpoint.name}`}
                title="移除端点"
              >
                <Trash2 aria-hidden="true" />
              </button>
            </article>
          );
        })
      ) : (
        <div className="endpoint-empty">
          <Braces aria-hidden="true" />
          <div>
            <strong>检测列表为空</strong>
            <span>添加一个端点或导入本地 CC Switch 配置</span>
          </div>
        </div>
      )}
    </div>
  );
}

interface ResultsTableProps {
  results: ModelResult[];
  endpoints: Endpoint[];
  running: boolean;
  onRetry: (endpoint: Endpoint, result: ModelResult) => void;
}

type ResultFilter = "all" | "passed" | "failed";

export function ResultsTable({ results, endpoints, running, onRetry }: ResultsTableProps) {
  const [filter, setFilter] = useState<ResultFilter>("all");
  const [query, setQuery] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const hasFirstByteWait = results.some(
    (result) =>
      result.status === "testing" &&
      result.waitingForFirstByte &&
      result.startedAt !== undefined,
  );

  useEffect(() => {
    if (!hasFirstByteWait) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, [hasFirstByteWait]);

  const filtered = useMemo(
    () =>
      results.filter((result) => {
        const matchesStatus =
          filter === "all" ||
          result.status === filter ||
          (filter === "failed" && result.status === "stopped");
        return matchesStatus && result.model.toLowerCase().includes(query.trim().toLowerCase());
      }),
    [filter, query, results],
  );

  if (!results.length) return null;

  return (
    <section className="results-section" aria-labelledby="results-title">
      <div className="section-heading results-heading">
        <div>
          <span className="section-kicker">检测明细</span>
          <h2 id="results-title">模型结果</h2>
        </div>
        <div className="results-tools">
          <div className="segmented" aria-label="结果状态筛选">
            {(["all", "passed", "failed"] as const).map((value) => (
              <button
                key={value}
                type="button"
                className={filter === value ? "active" : ""}
                onClick={() => setFilter(value)}
                aria-pressed={filter === value}
              >
                {value === "all" ? "全部" : value === "passed" ? "通过" : "未通过"}
              </button>
            ))}
          </div>
          <label className="search-field">
            <Search aria-hidden="true" />
            <span className="sr-only">搜索模型</span>
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="搜索模型"
              type="search"
            />
          </label>
        </div>
      </div>

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>模型</th>
              <th>状态</th>
              <th>延迟</th>
              <th>接口</th>
              <th>回复 / 错误</th>
              <th><span className="sr-only">操作</span></th>
            </tr>
          </thead>
          <tbody>
            {endpoints.map((endpoint) => {
              const endpointResults = filtered.filter((result) => result.endpointId === endpoint.id);
              if (!endpointResults.length) return null;
              return [
                <tr className="endpoint-group" key={`${endpoint.id}-group`}>
                  <th colSpan={6}>
                    <span>{endpoint.name}</span>
                    <code>{endpoint.baseUrl}</code>
                  </th>
                </tr>,
                ...endpointResults.map((result) => {
                  const elapsed = result.startedAt === undefined ? 0 : now - result.startedAt;
                  const showFirstByteTimer =
                    result.status === "testing" &&
                    result.waitingForFirstByte &&
                    result.firstByteWarningMs !== undefined &&
                    elapsed >= result.firstByteWarningMs;
                  const detail =
                    result.preview && result.error
                      ? `${result.preview} · ${result.error}`
                      : result.preview ||
                        result.error ||
                        (result.status === "testing" ? "等待模型回复…" : "-");

                  return (
                    <tr key={result.key}>
                    <td data-label="模型">
                      <div className="model-identity">
                        <code className="model-name" title={result.model}>{result.model}</code>
                        {showFirstByteTimer ? (
                          <span
                            className="first-byte-timer"
                            title="模型仍在处理，尚未返回首段文字"
                          >
                            <Clock3 aria-hidden="true" />
                            等待首字 · {formatWaitingDuration(elapsed)}
                          </span>
                        ) : null}
                      </div>
                    </td>
                    <td data-label="状态">
                      <span className={`probe-status probe-status-${result.status}`}>
                        <StatusIcon status={result.status} />
                        {statusLabel(result.status)}
                      </span>
                    </td>
                    <td data-label="延迟" className="latency">
                      {result.latencyMs === undefined ? "-" : `${result.latencyMs.toLocaleString()} ms`}
                    </td>
                    <td data-label="接口"><span className="protocol">{result.protocol || "-"}</span></td>
                    <td data-label="回复 / 错误" className="result-detail">
                      <span title={detail}>{detail}</span>
                    </td>
                    <td className="row-action">
                      {result.status === "failed" || result.status === "stopped" ? (
                        <button
                          className="retry-button"
                          type="button"
                          onClick={() => onRetry(endpoint, result)}
                          disabled={running}
                          title="重新检测"
                        >
                          <RefreshCw aria-hidden="true" />
                          重试
                        </button>
                      ) : null}
                    </td>
                    </tr>
                  );
                }),
              ];
            })}
          </tbody>
        </table>
      </div>
      {!filtered.length ? <div className="no-results">没有符合筛选条件的模型</div> : null}
    </section>
  );
}

export default function App() {
  const [endpoints, setEndpoints] = useState<Endpoint[]>([]);
  const [concurrency, setConcurrency] = useState(10);
  const [localProviders, setLocalProviders] = useState<LocalProvider[]>([]);
  const [localSkipped, setLocalSkipped] = useState(0);
  const [localLoading, setLocalLoading] = useState(false);
  const [localError, setLocalError] = useState("");
  const [localFileName, setLocalFileName] = useState("");
  const batch = useBatchTest(endpoints, concurrency);

  /* server-side discovery removed
  useEffect(() => {
    let mounted = true;
    const load = async () => {
      try {
        const health = { localCcSwitch: false };
        if (!health.localCcSwitch) return;
        const result = { providers: [], skipped: 0 };
        if (mounted) {
          setLocalProviders(result.providers);
          setLocalSkipped(result.skipped);
        }
      } catch (error) {
        if (mounted) setLocalError(error instanceof Error ? error.message : "无法读取 CC Switch。");
      } finally {
        if (mounted) setLocalLoading(false);
      }
    };
    void load();
    return () => {
      mounted = false;
    };
  }, []);
  */

  const chooseCcSwitchFile = async (file: File) => {
    setLocalLoading(true);
    setLocalError("");
    try {
      const result = await parseCcSwitchDatabase(file);
      setLocalProviders(result.providers);
      setLocalSkipped(result.skipped);
      setLocalFileName(file.name);
    } catch (error) {
      setLocalProviders([]);
      setLocalSkipped(0);
      setLocalFileName("");
      setLocalError(error instanceof Error ? error.message : "无法读取 CC Switch 数据库。");
    } finally {
      setLocalLoading(false);
    }
  };

  const chooseCcSwitchDirectory = async (files: FileList) => {
    const databases = findCcSwitchDatabaseFiles(Array.from(files));
    if (!databases.length) {
      setLocalError("所选文件夹中没有找到 cc-switch.db。请选择 .cc-switch 目录或用户目录后重试。");
      return;
    }

    setLocalLoading(true);
    setLocalError("");
    try {
      const parsed = await Promise.all(databases.map(parseCcSwitchDatabase));
      const seen = new Set<string>();
      const providers = parsed.flatMap((result) => result.providers).filter((provider) => {
        const key = `${provider.protocol}\0${provider.baseUrl}\0${provider.name}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      setLocalProviders(providers);
      setLocalSkipped(parsed.reduce((total, result) => total + result.skipped, 0));
      setLocalFileName(`已在所选文件夹中找到 ${databases.length} 个 cc-switch.db`);
      if (!providers.length) setLocalError("找到数据库，但没有可用的 Claude、Codex 或 Gemini 配置。");
    } catch (error) {
      setLocalProviders([]);
      setLocalSkipped(0);
      setLocalFileName("");
      setLocalError(error instanceof Error ? error.message : "无法扫描所选文件夹中的 CC Switch 数据库。");
    } finally {
      setLocalLoading(false);
    }
  };

  const addEndpoint = (endpoint: Omit<Endpoint, "id">) => {
    setEndpoints((current) => [
      ...current,
      { ...endpoint, id: globalThis.crypto.randomUUID() },
    ]);
  };

  const importProviders = (providers: LocalProvider[]) => {
    setEndpoints((current) => {
      const existing = new Set(current.flatMap((endpoint) => endpoint.providerRef || []));
      const additions = providers
        .filter((provider) => !existing.has(provider.ref))
        .map<Endpoint>((provider) => ({
          id: `cc-${provider.ref}`,
          name: provider.name,
          baseUrl: provider.baseUrl,
          source: "cc-switch",
          providerRef: provider.ref,
          apiKey: provider.apiKey,
          protocol: provider.protocol,
          appType: provider.appType,
          current: provider.current,
        }));
      return [...current, ...additions];
    });
  };

  const progress = batch.summary.models
    ? Math.round((batch.summary.completed / batch.summary.models) * 100)
    : 0;

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="header-inner">
          <a className="brand" href="/" aria-label="ModelProbe 首页">
            <span className="brand-mark"><Activity aria-hidden="true" /></span>
            <span>
              <strong>ModelProbe</strong>
              <small>模型可用性检测</small>
            </span>
          </a>
          <div className="privacy-state">
            <ShieldCheck aria-hidden="true" />
            <span>密钥不存储</span>
          </div>
        </div>
      </header>

      <main>
        <section className="summary-band" aria-label="检测概览" aria-live="polite">
          <div className="summary-heading">
            <span className="section-kicker">本次检测</span>
            <h1>模型可用性</h1>
          </div>
          <dl className="summary-metrics">
            <div><dt>端点</dt><dd>{endpoints.length}</dd></div>
            <div><dt>模型</dt><dd>{batch.summary.models}</dd></div>
            <div className="metric-success"><dt>通过</dt><dd>{batch.summary.passed}</dd></div>
            <div className="metric-error"><dt>未通过</dt><dd>{batch.summary.failed}</dd></div>
          </dl>
        </section>

        <section className="connections-section" aria-labelledby="connections-title">
          <div className="section-heading">
            <div>
              <span className="section-kicker">连接管理</span>
              <h2 id="connections-title">API 端点</h2>
            </div>
            <span className="endpoint-count">{endpoints.length} 个已加入</span>
          </div>

          {/* legacy server discovery UI removed */}
          {false && localLoading ? (
            <div className="cc-switch-loading" role="status">
              <LoaderCircle className="spin" aria-hidden="true" />
              正在检查 CC Switch…
            </div>
          ) : null}
          {false && !localLoading && localProviders.length ? (
            <CcSwitchImporter
              providers={localProviders}
              skipped={localSkipped}
              endpoints={endpoints}
              disabled={batch.running}
              onImport={importProviders}
            />
          ) : null}

          <LocalCcSwitchImport
            providers={localProviders}
            skipped={localSkipped}
            endpoints={endpoints}
            disabled={batch.running}
            loading={localLoading}
            fileName={localFileName}
            error={localError}
            onChooseFile={chooseCcSwitchFile}
            onChooseDirectory={chooseCcSwitchDirectory}
            onImport={importProviders}
          />

          <div className="connections-workspace">
            <ConnectionForm disabled={batch.running} onAdd={addEndpoint} />
            <div className="endpoint-pane">
              <div className="endpoint-pane-heading">
                <span>检测列表</span>
                <span>OpenAI · Anthropic · Gemini</span>
              </div>
              <EndpointList
                endpoints={endpoints}
                endpointRuns={batch.endpointRuns}
                disabled={batch.running}
                onRemove={(id) => setEndpoints((current) => current.filter((item) => item.id !== id))}
              />
            </div>
          </div>

          <div className="run-bar">
            <div className="run-controls">
              <div className="run-notice">
                <LockKeyhole aria-hidden="true" />
                <span>手动端点由浏览器直连 · 每个模型发送 1 次最小文字请求</span>
              </div>
              <ConcurrencyControl
                value={concurrency}
                disabled={batch.running}
                onChange={(value) => setConcurrency(Math.max(1, Math.min(20, value)))}
              />
            </div>
            {batch.running ? (
              <button className="button button-stop" type="button" onClick={batch.stop}>
                <Square aria-hidden="true" />
                停止检测
              </button>
            ) : (
              <button
                className="button button-primary"
                type="button"
                onClick={() => void batch.runAll()}
                disabled={!endpoints.length}
              >
                <Play aria-hidden="true" />
                发现并检测全部
              </button>
            )}
          </div>

          {batch.running || batch.summary.models ? (
            <div className="progress-row">
              <div className="progress-track" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}>
                <span style={{ width: `${progress}%` }} />
              </div>
              <span>{batch.summary.completed} / {batch.summary.models || "…"}</span>
            </div>
          ) : null}
        </section>

        <AdSlot placement="after-connections" />

        <ResultsTable
          results={batch.results}
          endpoints={endpoints}
          running={batch.running}
          onRetry={(endpoint, result) => void batch.retry(endpoint, result)}
        />

        <AdSlot placement="after-results" />
      </main>

      <footer>
        <span>ModelProbe</span>
        <span>会话结束后，手动添加的密钥随页面一起清除</span>
      </footer>
    </div>
  );
}
