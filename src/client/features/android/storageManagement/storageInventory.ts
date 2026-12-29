import { APP_VERSION } from "@shared/release";
import { deletePersistedWindowEntries, listPersistedWindowEntries } from "../../../messageWindowCache.js";

// ================= 存储清单（纯逻辑，全部依赖可注入，畅聊吧壳内专用） =================
//
// 数据来源只有两处：
// 1. CacheStorage —— `caches.keys()` → `cache.keys()` → `cache.match(request)`。
//    注意：CacheStorage 没有逐条时间戳，date 只能取响应的 Date / Last-Modified 头，缺失时为 0（= 日期未知）。
//    字节数优先取 content-length 头，缺失时才读 body（{ measureBodies: false } 可关闭读 body 的行为）。
// 2. 消息窗口 IndexedDB 副本 —— messageWindowCache 的 listPersistedWindowEntries（按 origin + accountId 隔离）。
//
// 受保护数据（草稿、账号、消息窗口库）永远不会出现在可清理清单里；planStorageClear 还会做二次防御。

export type StorageEntryType = "消息" | "媒体" | "音乐" | "图书" | "文件" | "其他";

export const STORAGE_ENTRY_TYPES: readonly StorageEntryType[] = ["消息", "媒体", "音乐", "图书", "文件", "其他"];

export type StorageEntry = {
  /** 稳定去重键：cache 条目为 `<cacheName>::<url>`，消息条目为 `msgwin::<cacheKey>`。 */
  id: string;
  source: "cache" | "indexeddb" | "native";
  type: StorageEntryType;
  /** 展示用短名（文件名 / 消息窗口名）。 */
  name: string;
  bytes: number;
  /** 毫秒时间戳；0 = 未知。 */
  date: number;
  /** cache 条目专有字段。 */
  url?: string;
  cacheName?: string;
  /** 删除句柄：执行阶段直接 `cache.delete(request)`。 */
  request?: Request;
  /** 消息窗口条目专有字段。 */
  cacheKey?: string;
  view?: string;
  accountId?: number;
  /** 消息条目 channelId 已知；cache 条目没有频道概念，恒为 false。 */
  channelKnown: boolean;
  channelId?: number;
  /** true = 删除会导致重要数据重新下载（如当前应用壳缓存）。 */
  warn?: boolean;
};

export type StorageFilters = {
  /** undefined = 全部频道。指定频道时，只有消息条目（channelKnown）能匹配，cache 条目一律排除。 */
  channelId?: number;
  /** 包含的类型；undefined = 全部类型。 */
  types?: StorageEntryType[];
  size?: "all" | "under1mb" | "1to10" | "over10";
  date?: "all" | "today" | "week" | "month";
};

export type CollectCacheOptions = {
  /** 默认 true：content-length 缺失时读取 response body 测量字节数。 */
  measureBodies?: boolean;
};

// —— 与 public/sw.js 的缓存命名保持一致（sw.js 在畅聊吧壳内不注册，此处仅作归类与网页共存兜底） ——
export const APP_CACHE_PREFIX = "team-chat-app-";
export const CONTENT_CACHE_PREFIX = "team-chat-content-";
const COPYWORK_INK_CACHE = "bible-copywork-ink-v1";
const COPYWORK_EXPORT_CACHE = "bible-copywork-exports-v1";

/** 受保护的 CacheStorage / IndexedDB 名称（整库或整缓存删除必须跳过）。 */
export const PROTECTED_CACHE_NAMES: readonly string[] = [COPYWORK_INK_CACHE, COPYWORK_EXPORT_CACHE];

/** 受保护的 IndexedDB 库与对象仓库（来源：四个草稿模块 + 消息窗口副本库）。 */
export const PROTECTED_INDEXEDDB_DATABASES: ReadonlyArray<{ name: string; stores: readonly string[]; reason: string }> = [
  { name: "team-chat-local-drafts", stores: ["pending-uploads"], reason: "待上传附件草稿" },
  { name: "team-chat-handwriting-drafts", stores: ["channel-drafts"], reason: "手写草稿" },
  { name: "team-chat-voice-drafts", stores: ["draft"], reason: "录音草稿" },
  { name: "bible-copywork-drafts", stores: ["drafts"], reason: "抄写草稿" },
  { name: "team-chat-msgwin", stores: ["windows"], reason: "消息窗口副本（仅可经消息条目逐条清理）" }
];

/** 账号 / 登录态相关 localStorage 键（面板本身不清 localStorage，此处供展示与文档）。 */
export const PROTECTED_LOCALSTORAGE_KEYS: readonly string[] = [
  "team-chat-token",
  "team-chat-msgwin-account",
  "team-chat-current-channel",
  "team-chat-message-view"
];
export const PROTECTED_LOCALSTORAGE_KEY_PREFIXES: readonly string[] = ["team-chat-msgwin-", "team-chat-mention-acknowledged-"];

export function isProtectedStorage(name: string): boolean {
  return PROTECTED_CACHE_NAMES.includes(name) || PROTECTED_INDEXEDDB_DATABASES.some((database) => database.name === name);
}

export function isProtectedIndexeddbStore(dbName: string, storeName: string): boolean {
  return PROTECTED_INDEXEDDB_DATABASES.some((database) => database.name === dbName && database.stores.includes(storeName));
}

export function isProtectedLocalStorageKey(key: string): boolean {
  return PROTECTED_LOCALSTORAGE_KEYS.includes(key) || PROTECTED_LOCALSTORAGE_KEY_PREFIXES.some((prefix) => key.startsWith(prefix));
}

/** 当前版本的应用壳缓存名（sw.js 的 APP_CACHE 命名规则：team-chat-app-<version>）。 */
export function currentAppCacheName(): string {
  return `${APP_CACHE_PREFIX}${APP_VERSION}`;
}

/** 旧版本应用壳缓存可以整缓存删除；当前版本只能逐条删除（warn）。 */
export function isDroppableWholeCache(cacheName: string): boolean {
  return cacheName.startsWith(APP_CACHE_PREFIX) && cacheName !== currentAppCacheName() && !isProtectedStorage(cacheName);
}

function safePathname(url: string): string {
  try {
    return new URL(url, "https://cache.invalid").pathname;
  } catch {
    return url.startsWith("/") ? url : `/${url}`;
  }
}

function isMediaContentType(contentType?: string | null): boolean {
  return !!contentType && /^(image|video|audio)\//i.test(contentType.trim());
}

/**
 * 把一个缓存条目归入 消息 | 媒体 | 音乐 | 图书 | 文件 | 其他。
 * URL 模式与 sw.js 的 isCacheableContent / 服务端路由一致：
 * - 图书：/api/books/<id>/file、/cover、/narration/stream（离线图书与朗读音轨）
 * - 音乐：/api/music/tracks/<id>/stream、/score/…
 * - 消息附件：/api/files/<id> 与 /api/channels/<id>/pinned/files/<path> —— 有 content-type 时按
 *   image/video/audio 归入媒体，否则按附件归入文件（缺失 content-type 时保守视为文件）。
 * - 其他：/avatars/、/backgrounds/、/api/parallax/、圣经文本、应用壳静态资源等装饰与框架数据。
 */
export function classifyStorageEntry(url: string, cacheName: string, contentType?: string | null): StorageEntryType {
  void cacheName;
  const pathname = safePathname(url);
  if (/^\/api\/books\/\d+\/(file|cover|narration\/stream)\b/.test(pathname)) return "图书";
  if (/^\/api\/music\/tracks\/\d+\/(stream|score\/)/.test(pathname)) return "音乐";
  if (/^\/api\/files\/\d+/.test(pathname) || /^\/api\/channels\/\d+\/pinned\/files\//.test(pathname)) {
    return isMediaContentType(contentType) ? "媒体" : "文件";
  }
  return "其他";
}

/** 从 URL 提取人类可读文件名；根路径显示为首页。 */
export function describeCacheUrl(url: string): string {
  try {
    const parsed = new URL(url, "https://cache.invalid");
    if (parsed.pathname === "/" || parsed.pathname === "") return "首页";
    const segments = parsed.pathname.split("/").filter(Boolean);
    const last = segments.at(-1) || "首页";
    let decoded = last;
    try {
      decoded = decodeURIComponent(last);
    } catch {
      // 保留原始片段即可。
    }
    return decoded.length > 80 ? `${decoded.slice(0, 77)}…` : decoded;
  } catch {
    return url.slice(0, 80);
  }
}

function headerDate(response: Response | null): number {
  if (!response) return 0;
  for (const headerName of ["last-modified", "date"]) {
    const value = response.headers.get(headerName);
    if (!value) continue;
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

async function measureEntry(cache: Cache, request: Request, options: CollectCacheOptions): Promise<{ bytes: number; date: number; contentType: string | null; response: Response | null }> {
  let response: Response | null = null;
  try {
    response = (await cache.match(request)) ?? null;
  } catch {
    response = null;
  }
  const contentLength = Number(response?.headers.get("content-length"));
  let bytes = Number.isFinite(contentLength) && contentLength >= 0 ? contentLength : 0;
  if (!bytes && (options.measureBodies ?? true) && response) {
    try {
      bytes = (await response.blob()).size;
    } catch {
      bytes = 0;
    }
  }
  return { bytes, date: headerDate(response), contentType: response?.headers.get("content-type") ?? null, response };
}

/**
 * 枚举所有 CacheStorage 条目。受保护缓存（抄写笔迹/导出缓存）直接跳过，绝不出现在清单里。
 * CacheStorage 没有逐条时间戳：date 取响应 Date / Last-Modified 头，缺失时为 0。
 */
export async function collectCacheEntries(caches: CacheStorage, options: CollectCacheOptions = {}): Promise<StorageEntry[]> {
  const currentAppCache = currentAppCacheName();
  const cacheNames = (await caches.keys()).filter((name) => !isProtectedStorage(name));
  const entries: StorageEntry[] = [];
  for (const cacheName of cacheNames) {
    let requests: readonly Request[] = [];
    let cache: Cache;
    try {
      cache = await caches.open(cacheName);
      requests = await cache.keys();
    } catch {
      continue;
    }
    for (const request of requests) {
      const url = request.url;
      const measured = await measureEntry(cache, request, options);
      entries.push({
        id: `${cacheName}::${url}`,
        source: "cache",
        type: classifyStorageEntry(url, cacheName, measured.contentType),
        name: describeCacheUrl(url),
        bytes: measured.bytes,
        date: measured.date,
        url,
        cacheName,
        request,
        channelKnown: false,
        warn: cacheName === currentAppCache
      });
    }
  }
  return entries;
}

const VIEW_LABELS: Record<string, string> = { chat: "聊天", prayers: "祷告", grace: "恩典" };

export function storageViewLabel(view: string): string {
  return VIEW_LABELS[view] || view;
}

/** 消息窗口副本条目：来自 messageWindowCache 的 IndexedDB 记录（仅畅聊吧壳内会有）。 */
export async function collectMessageEntries(accountId: number, appIndexedDB?: IDBFactory | null): Promise<StorageEntry[]> {
  const windows = await listPersistedWindowEntries(accountId, appIndexedDB);
  return windows.map((window) => ({
    id: `msgwin::${window.cacheKey}`,
    source: "indexeddb" as const,
    type: "消息" as const,
    name: `消息窗口 · ${storageViewLabel(window.view)}`,
    bytes: window.bytes,
    date: window.savedAt,
    cacheKey: window.cacheKey,
    view: window.view,
    accountId,
    channelKnown: true,
    channelId: window.channelId
  }));
}

const MB = 1024 * 1024;
const DAY_MS = 24 * 60 * 60 * 1000;

export function formatBytes(bytes: number): string {
  const value = Number.isFinite(bytes) && bytes > 0 ? bytes : 0;
  if (value < 1024) return `${Math.round(value)} B`;
  if (value < MB) return `${(value / 1024).toFixed(1)} KB`;
  if (value < 1024 * MB) return `${(value / MB).toFixed(1)} MB`;
  return `${(value / (1024 * MB)).toFixed(2)} GB`;
}

export function formatStorageDate(dateMs: number): string {
  if (!dateMs) return "日期未知";
  const parsed = new Date(dateMs);
  if (Number.isNaN(parsed.getTime())) return "日期未知";
  const month = String(parsed.getMonth() + 1).padStart(2, "0");
  const day = String(parsed.getDate()).padStart(2, "0");
  return `${parsed.getFullYear()}-${month}-${day}`;
}

function withinSizeFilter(bytes: number, size: StorageFilters["size"]): boolean {
  switch (size) {
    case "under1mb":
      return bytes < MB;
    case "1to10":
      return bytes >= MB && bytes <= 10 * MB;
    case "over10":
      return bytes > 10 * MB;
    default:
      return true;
  }
}

function withinDateFilter(date: number, range: StorageFilters["date"], now: number): boolean {
  if (!range || range === "all") return true;
  if (!date) return false; // 日期未知的条目不参与时间过滤。
  if (range === "today") return date >= now - DAY_MS;
  if (range === "week") return date >= now - 7 * DAY_MS;
  return date >= now - 30 * DAY_MS;
}

/**
 * 频道过滤只作用于消息条目（channelKnown）：cache 条目没有频道信息，一旦选择了具体频道就全部排除；
 * 频道为"全部"（channelId 未传）时不受影响。日期未知的条目（date = 0）在时间过滤下不命中。
 */
export function filterStorageEntries(entries: StorageEntry[], filters: StorageFilters = {}, now: number = Date.now()): StorageEntry[] {
  return entries.filter((entry) => {
    if (filters.channelId !== undefined) {
      if (!entry.channelKnown || entry.channelId !== filters.channelId) return false;
    }
    if (filters.types !== undefined && !filters.types.includes(entry.type)) return false;
    if (filters.size && filters.size !== "all" && !withinSizeFilter(entry.bytes, filters.size)) return false;
    if (filters.date && filters.date !== "all" && !withinDateFilter(entry.date, filters.date, now)) return false;
    return true;
  });
}

export type StorageTypeSummary = { type: StorageEntryType; bytes: number; count: number };
export type StorageSummary = { totalBytes: number; totalCount: number; byType: StorageTypeSummary[] };

export function summarizeStorage(entries: StorageEntry[]): StorageSummary {
  const byType = new Map<StorageEntryType, StorageTypeSummary>();
  let totalBytes = 0;
  let totalCount = 0;
  for (const entry of entries) {
    const summary = byType.get(entry.type) || { type: entry.type, bytes: 0, count: 0 };
    summary.bytes += entry.bytes;
    summary.count += 1;
    byType.set(entry.type, summary);
    totalBytes += entry.bytes;
    totalCount += 1;
  }
  return {
    totalBytes,
    totalCount,
    byType: STORAGE_ENTRY_TYPES.filter((type) => byType.has(type)).map((type) => byType.get(type) as StorageTypeSummary)
  };
}

export type StorageClearPlan = {
  /** 逐条删除的缓存请求。 */
  cacheDeletes: Array<{ entryId: string; cacheName: string; request: Request }>;
  /** 整缓存删除（仅旧版本应用壳缓存 team-chat-app-*），entryIds 覆盖该缓存的全部选中条目。 */
  cacheDrops: Array<{ entryIds: string[]; cacheName: string }>;
  /** 消息窗口副本删除，按账号归组，走 messageWindowCache 的 (origin, accountId) 作用域 API。 */
  messageDeletes: Array<{ entryIds: string[]; accountId: number; cacheKeys: string[] }>;
  /** 命中保护规则而跳过的条目 id（防御性：清单阶段已经不会列出受保护数据）。 */
  skipped: string[];
};

/**
 * 由选中的条目 id 生成清理计划。
 * - 受保护条目（按 cacheName 判定）进入 skipped，绝不删除；
 * - 若某个"可整缓存删除"的旧应用壳缓存的全部条目都被选中，则整缓存删除（cacheDrops，每个缓存一条）；
 * - 其余 cache 条目逐条 cache.delete(request)；消息条目按 accountId 归组。
 */
export function planStorageClear(selectedIds: ReadonlySet<string>, entries: StorageEntry[]): StorageClearPlan {
  const plan: StorageClearPlan = { cacheDeletes: [], cacheDrops: [], messageDeletes: [], skipped: [] };
  const selected = entries.filter((entry) => selectedIds.has(entry.id));
  const messageGroups = new Map<number, { entryIds: string[]; cacheKeys: string[] }>();
  const wholeCacheCandidates = new Map<string, string[]>();

  for (const entry of selected) {
    if (entry.source !== "cache") {
      if (entry.source === "indexeddb" && entry.accountId && entry.cacheKey) {
        const group = messageGroups.get(entry.accountId) || { entryIds: [], cacheKeys: [] };
        group.entryIds.push(entry.id);
        group.cacheKeys.push(entry.cacheKey);
        messageGroups.set(entry.accountId, group);
      } else {
        plan.skipped.push(entry.id);
      }
      continue;
    }
    if (!entry.cacheName || isProtectedStorage(entry.cacheName)) {
      plan.skipped.push(entry.id);
      continue;
    }
    if (isDroppableWholeCache(entry.cacheName)) {
      const ids = wholeCacheCandidates.get(entry.cacheName) ?? [];
      ids.push(entry.id);
      wholeCacheCandidates.set(entry.cacheName, ids);
      continue;
    }
    if (entry.request) plan.cacheDeletes.push({ entryId: entry.id, cacheName: entry.cacheName, request: entry.request });
    else plan.skipped.push(entry.id);
  }

  for (const [cacheName, entryIds] of wholeCacheCandidates) {
    const allOfCache = entries.filter((candidate) => candidate.source === "cache" && candidate.cacheName === cacheName);
    if (allOfCache.length && allOfCache.every((candidate) => selectedIds.has(candidate.id))) {
      plan.cacheDrops.push({ entryIds, cacheName });
      continue;
    }
    // 只选中了部分条目 → 退回逐条删除。
    for (const entryId of entryIds) {
      const entry = entries.find((candidate) => candidate.id === entryId);
      if (entry?.request) plan.cacheDeletes.push({ entryId, cacheName, request: entry.request });
    }
  }

  plan.messageDeletes = [...messageGroups].map(([accountId, group]) => ({ entryIds: group.entryIds, accountId, cacheKeys: group.cacheKeys }));
  return plan;
}

export type StorageClearDeps = {
  /** 返回当前环境的 CacheStorage；无（未注册 SW 的壳也可能有 caches API）时传 null。 */
  caches?: () => CacheStorage | null;
  /** 默认走 messageWindowCache.deletePersistedWindowEntries。 */
  deleteMessageEntries?: (accountId: number, cacheKeys: string[]) => Promise<{ removed: number; failures: number }>;
};

export type StorageClearResult = { removed: number; failures: number; freedBytes: number };

/** 真正执行清理：逐条 cache.delete、整缓存 caches.delete、消息条目走作用域删除 API。逐项失败计入 failures，不中断。 */
export async function executeStorageClear(plan: StorageClearPlan, entries: StorageEntry[], deps: StorageClearDeps = {}): Promise<StorageClearResult> {
  const bytesById = new Map(entries.map((entry) => [entry.id, entry.bytes]));
  let removed = 0;
  let failures = 0;
  let freedBytes = 0;
  const cacheAccess = deps.caches ?? (() => (typeof caches === "undefined" ? null : caches));

  for (const item of plan.cacheDrops) {
    const cacheAccessInstance = cacheAccess();
    if (!cacheAccessInstance) {
      failures += item.entryIds.length;
      continue;
    }
    try {
      if (await cacheAccessInstance.delete(item.cacheName)) {
        removed += item.entryIds.length;
        for (const entryId of item.entryIds) freedBytes += bytesById.get(entryId) ?? 0;
      } else failures += item.entryIds.length;
    } catch {
      failures += item.entryIds.length;
    }
  }

  const deletesByCache = new Map<string, Request[]>();
  const deleteIdsByCache = new Map<string, string[]>();
  for (const item of plan.cacheDeletes) {
    const requests = deletesByCache.get(item.cacheName) ?? [];
    const ids = deleteIdsByCache.get(item.cacheName) ?? [];
    requests.push(item.request);
    ids.push(item.entryId);
    deletesByCache.set(item.cacheName, requests);
    deleteIdsByCache.set(item.cacheName, ids);
  }
  for (const [cacheName, requests] of deletesByCache) {
    const ids = deleteIdsByCache.get(cacheName) ?? [];
    const cacheAccessInstance = cacheAccess();
    if (!cacheAccessInstance) {
      failures += ids.length;
      continue;
    }
    try {
      const cache = await cacheAccessInstance.open(cacheName);
      for (let index = 0; index < requests.length; index += 1) {
        try {
          if (await cache.delete(requests[index])) {
            removed += 1;
            freedBytes += bytesById.get(ids[index]) ?? 0;
          } else failures += 1;
        } catch {
          failures += 1;
        }
      }
    } catch {
      failures += ids.length;
    }
  }

  const deleteMessageEntries = deps.deleteMessageEntries ?? deletePersistedWindowEntries;
  for (const group of plan.messageDeletes) {
    try {
      const result = await deleteMessageEntries(group.accountId, group.cacheKeys);
      removed += result.removed;
      failures += result.failures;
      const succeeded = Math.min(result.removed, group.entryIds.length);
      for (let index = 0; index < succeeded; index += 1) freedBytes += bytesById.get(group.entryIds[index]) ?? 0;
    } catch {
      failures += group.entryIds.length;
    }
  }

  return { removed, failures, freedBytes };
}
