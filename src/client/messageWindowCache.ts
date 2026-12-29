import type { MessageDTO } from "@shared/types";
import { isChangLiaoShell } from "./nativeShell.js";

export const MESSAGE_WINDOW_CACHE_KEY_LIMIT = 8;
export const MESSAGE_WINDOW_CACHE_MESSAGES = 80;
export const MESSAGE_WINDOW_CACHE_BYTES = 2_000_000;
const MESSAGE_WINDOW_PERSIST_THROTTLE_MS = 1000;
const LAST_ACCOUNT_KEY = "team-chat-msgwin-account";

// 网页与启动预览仍用小窗口，安卓历史记录按来源和账号存入 IndexedDB，由用户选择清理。
export const APP_MESSAGE_WINDOW_DB_NAME = "team-chat-msgwin";
export const APP_MESSAGE_WINDOW_STORE_NAME = "windows";
export const APP_MESSAGE_WINDOW_DB_VERSION = 1;

export type PersistedMessageWindow = {
  messages: MessageDTO[];
  hasOlder: boolean;
  savedAt: number;
};

type PersistedMessageStore = {
  windows: Record<string, PersistedMessageWindow>;
  order: string[];
};

type MessageWindowStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** IndexedDB 副本里的一条消息窗口记录；IndexedDB 本身按 origin 隔离，但记录里仍显式存 origin，读取时再过滤一次。 */
export type AppMessageWindowRecord = {
  origin: string;
  accountId: number;
  cacheKey: string;
  channelId: number;
  view: string;
  messages: MessageDTO[];
  hasOlder: boolean;
  savedAt: number;
  /** messages 数组 JSON 序列化后的字节数（不含记录其余字段）。 */
  bytes: number;
};

export function messageWindowStorageKey(accountId: number) {
  return `team-chat-msgwin-${accountId}`;
}

export function lastMsgwinAccount(storage: MessageWindowStorage = localStorage) {
  const value = Math.floor(Number(storage.getItem(LAST_ACCOUNT_KEY) || 0));
  return Number.isInteger(value) && value > 0 ? value : 0;
}

export function rememberMsgwinAccount(
  accountId: number,
  storage: MessageWindowStorage = localStorage
) {
  if (accountId > 0) storage.setItem(LAST_ACCOUNT_KEY, String(accountId));
  else storage.removeItem(LAST_ACCOUNT_KEY);
}

function normalizePersistedWindow(value: unknown): PersistedMessageWindow | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const raw = value as Partial<PersistedMessageWindow>;
  if (!Array.isArray(raw.messages)) return null;
  const messages = raw.messages.filter(
    (message): message is MessageDTO =>
      !!message &&
      typeof message === "object" &&
      Number.isInteger((message as MessageDTO).id) &&
      (message as MessageDTO).id > 0 &&
      typeof (message as MessageDTO).content === "string"
  );
  if (!messages.length) return null;
  return { messages, hasOlder: raw.hasOlder !== false, savedAt: Number(raw.savedAt) || 0 };
}

function normalizePersistedStore(value: unknown): PersistedMessageStore {
  const store: PersistedMessageStore = { windows: {}, order: [] };
  if (!value || typeof value !== "object" || Array.isArray(value)) return store;
  const raw = value as Partial<PersistedMessageStore>;
  if (raw.windows && typeof raw.windows === "object" && !Array.isArray(raw.windows)) {
    for (const [key, windowValue] of Object.entries(raw.windows)) {
      const normalized = normalizePersistedWindow(windowValue);
      if (normalized) store.windows[key] = normalized;
    }
  }
  const order = Array.isArray(raw.order)
    ? raw.order.filter((key): key is string => typeof key === "string" && key in store.windows)
    : [];
  store.order = [
    ...order,
    ...Object.keys(store.windows).filter((key) => !order.includes(key))
  ].slice(0, MESSAGE_WINDOW_CACHE_KEY_LIMIT);
  for (const key of Object.keys(store.windows)) {
    if (!store.order.includes(key)) delete store.windows[key];
  }
  return store;
}

function readStore(accountId: number, storage: MessageWindowStorage): PersistedMessageStore {
  try {
    return normalizePersistedStore(
      JSON.parse(storage.getItem(messageWindowStorageKey(accountId)) || "null")
    );
  } catch {
    return { windows: {}, order: [] };
  }
}

function evictOldest(store: PersistedMessageStore) {
  const stale = store.order.pop();
  if (stale) delete store.windows[stale];
}

function serializedBytes(value: unknown) {
  return new TextEncoder().encode(JSON.stringify(value)).byteLength;
}

function fitStoreToByteBudget(store: PersistedMessageStore) {
  while (store.order.length && serializedBytes(store) > MESSAGE_WINDOW_CACHE_BYTES) {
    const oldestKey = store.order.at(-1);
    if (!oldestKey) break;
    const window = store.windows[oldestKey];
    if (!window?.messages.length) {
      evictOldest(store);
      continue;
    }
    window.messages.shift();
    window.hasOlder = true;
    if (!window.messages.length) evictOldest(store);
  }
}

function writeStore(
  accountId: number,
  store: PersistedMessageStore,
  storage: MessageWindowStorage
) {
  fitStoreToByteBudget(store);
  const json = JSON.stringify(store);
  try {
    storage.setItem(messageWindowStorageKey(accountId), json);
  } catch {
    // Quota exceeded: drop half of the cached windows and retry once.
    const keep = Math.max(1, Math.ceil(store.order.length / 2));
    while (store.order.length > keep) evictOldest(store);
    try {
      storage.setItem(messageWindowStorageKey(accountId), JSON.stringify(store));
    } catch {
      // Persistence is best-effort; ignore storage failures.
    }
  }
}

export function loadPersistedWindow(
  accountId: number,
  cacheKey: string,
  storage: MessageWindowStorage = localStorage
): PersistedMessageWindow | null {
  if (!accountId || !cacheKey) return null;
  return readStore(accountId, storage).windows[cacheKey] || null;
}

export function persistWindowNow(
  accountId: number,
  cacheKey: string,
  messages: MessageDTO[],
  hasOlder: boolean,
  storage: MessageWindowStorage = localStorage,
  appIndexedDB?: IDBFactory | null
) {
  if (!accountId || !cacheKey) return;
  const persistable = messages.filter((message) => message.id > 0);
  // localStorage 副本：所有环境都按原有预算写入，保持网页端行为逐字节不变。
  const windowMessages = persistable.slice(-MESSAGE_WINDOW_CACHE_MESSAGES);
  const appDatabase = resolveAppDatabase(appIndexedDB);
  const store = readStore(accountId, storage);
  if (!persistable.length) {
    if (store.windows[cacheKey]) {
      delete store.windows[cacheKey];
      store.order = store.order.filter((key) => key !== cacheKey);
      writeStore(accountId, store, storage);
    }
    if (appDatabase) persistInBackground(deleteAppWindowRecord(appDatabase, accountId, cacheKey));
    return;
  }
  const savedAt = Date.now();
  store.windows[cacheKey] = { messages: windowMessages, hasOlder, savedAt };
  store.order = [cacheKey, ...store.order.filter((key) => key !== cacheKey)].slice(
    0,
    MESSAGE_WINDOW_CACHE_KEY_LIMIT
  );
  for (const key of Object.keys(store.windows)) {
    if (!store.order.includes(key)) delete store.windows[key];
  }
  writeStore(accountId, store, storage);
  if (appDatabase) {
    // Drop Vue proxies before sending data through structured clone.
    const snapshot: MessageDTO[] = JSON.parse(JSON.stringify(persistable));
    const { channelId, view } = parseAppCacheKey(cacheKey);
    const origin = currentOrigin();
    persistInBackground(
      appTransaction(appDatabase, "readwrite", async (appStore) => {
        const key = [accountId, cacheKey];
        const prior: unknown = await appRequest(appStore, (target) => target.get(key));
        // Replace the entire refreshed range, including any subsequently deleted messages.
        const oldest = snapshot[0].id;
        const older =
          hasOlder && isAppRecord(prior) && prior.origin === origin && prior.accountId === accountId
            ? prior.messages.filter((message) => message.id < oldest)
            : [];
        const messages = older.concat(snapshot);
        const record: AppMessageWindowRecord = {
          origin,
          accountId,
          cacheKey,
          channelId,
          view,
          messages,
          hasOlder,
          savedAt,
          bytes: serializedBytes(messages)
        };
        await appRequest(appStore, (target) => target.put(record, key));
      })
    );
  }
}

type PendingPersist = {
  messages: MessageDTO[];
  hasOlder: boolean;
  timer: ReturnType<typeof setTimeout> | null;
  appIndexedDB?: IDBFactory | null;
};
const pendingPersists = new Map<string, PendingPersist>();

function pendingKey(accountId: number, cacheKey: string) {
  return `${accountId}::${cacheKey}`;
}

export function persistWindowThrottled(
  accountId: number,
  cacheKey: string,
  messages: MessageDTO[],
  hasOlder: boolean,
  storage: MessageWindowStorage = localStorage,
  appIndexedDB?: IDBFactory | null
) {
  if (!accountId || !cacheKey) return;
  const key = pendingKey(accountId, cacheKey);
  const existing = pendingPersists.get(key);
  if (existing) {
    existing.messages = messages;
    existing.hasOlder = hasOlder;
    existing.appIndexedDB = appIndexedDB;
    return;
  }
  const pending: PendingPersist = { messages, hasOlder, timer: null, appIndexedDB };
  pending.timer = setTimeout(() => {
    pendingPersists.delete(key);
    persistWindowNow(
      accountId,
      cacheKey,
      pending.messages,
      pending.hasOlder,
      storage,
      pending.appIndexedDB
    );
  }, MESSAGE_WINDOW_PERSIST_THROTTLE_MS);
  if (typeof pending.timer === "object" && pending.timer && "unref" in pending.timer)
    pending.timer.unref();
  pendingPersists.set(key, pending);
}

export function flushPendingPersists(
  storage: MessageWindowStorage = localStorage,
  appIndexedDB?: IDBFactory | null
) {
  for (const [key, pending] of pendingPersists) {
    if (pending.timer) clearTimeout(pending.timer);
    const [accountIdRaw, cacheKey] = key.split("::");
    persistWindowNow(
      Number(accountIdRaw),
      cacheKey,
      pending.messages,
      pending.hasOlder,
      storage,
      pending.appIndexedDB ?? appIndexedDB
    );
  }
  pendingPersists.clear();
}

export function clearPersistedWindows(
  accountId: number,
  storage: MessageWindowStorage = localStorage,
  appIndexedDB?: IDBFactory | null
) {
  if (!accountId) return;
  for (const key of [...pendingPersists.keys()]) {
    if (key.startsWith(`${accountId}::`)) {
      const pending = pendingPersists.get(key);
      if (pending?.timer) clearTimeout(pending.timer);
      pendingPersists.delete(key);
    }
  }
  storage.removeItem(messageWindowStorageKey(accountId));
  const appDatabase = resolveAppDatabase(appIndexedDB);
  if (appDatabase) {
    persistInBackground(
      appTransaction(appDatabase, "readwrite", async (store) => {
        const origin = currentOrigin();
        const records = await appRequest(store, (target) =>
          target.getAll(appAccountKeyRange(accountId))
        );
        for (const record of records) {
          if (isAppRecord(record) && record.origin === origin && record.accountId === accountId) {
            await appRequest(store, (target) => target.delete([record.accountId, record.cacheKey]));
          }
        }
      })
    );
  }
}

// ================= 畅聊吧壳内 IndexedDB 副本（仅 App 生效，网页端零读写） =================

function resolveAppDatabase(appIndexedDB?: IDBFactory | null): IDBFactory | null {
  // 显式传入（含 null）时按注入值走，测试与调用方可以精确控制。
  if (appIndexedDB !== undefined) return appIndexedDB ?? null;
  // 网页端（含未识别的 WebView）：完全不碰 IndexedDB，保持网页行为不变。
  if (!isChangLiaoShell()) return null;
  return (globalThis as { indexedDB?: IDBFactory | null }).indexedDB ?? null;
}

function currentOrigin(): string {
  const locationRef = (globalThis as { location?: { origin?: unknown } }).location;
  return typeof locationRef?.origin === "string" ? locationRef.origin : "";
}

function parseAppCacheKey(cacheKey: string): { channelId: number; view: string } {
  const separator = cacheKey.indexOf(":");
  if (separator <= 0) return { channelId: 0, view: cacheKey };
  const channelId = Number(cacheKey.slice(0, separator));
  return {
    channelId: Number.isInteger(channelId) && channelId > 0 ? channelId : 0,
    view: cacheKey.slice(separator + 1)
  };
}

function isAppRecord(value: unknown): value is AppMessageWindowRecord {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const record = value as Partial<AppMessageWindowRecord>;
  return (
    typeof record.origin === "string" &&
    Number.isInteger(record.accountId) &&
    (record.accountId as number) > 0 &&
    typeof record.cacheKey === "string" &&
    Array.isArray(record.messages)
  );
}

/** 键为 [accountId, cacheKey]；该范围精确覆盖一个账号（IDBKeyRange 在非浏览器环境缺失时退化为全量读取 + 内存过滤）。 */
function appAccountKeyRange(accountId: number): IDBKeyRange | undefined {
  const rangeFactory = (globalThis as { IDBKeyRange?: typeof IDBKeyRange }).IDBKeyRange;
  if (!rangeFactory) return undefined;
  return rangeFactory.bound([accountId], [accountId + 1], false, true);
}

function appRequest<T>(
  store: IDBObjectStore,
  run: (target: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  return new Promise((resolve, reject) => {
    let request: IDBRequest<T>;
    try {
      request = run(store);
    } catch (error) {
      reject(error instanceof Error ? error : new Error("消息窗口索引操作失败"));
      return;
    }
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("消息窗口索引操作失败"));
  });
}

function openAppDatabase(database: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    let request: IDBOpenDBRequest;
    try {
      request = database.open(APP_MESSAGE_WINDOW_DB_NAME, APP_MESSAGE_WINDOW_DB_VERSION);
    } catch (error) {
      reject(error instanceof Error ? error : new Error("消息窗口索引库打开失败"));
      return;
    }
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(APP_MESSAGE_WINDOW_STORE_NAME)) {
        // 键为 [accountId, cacheKey]（数组主键，不放在记录里）。
        request.result.createObjectStore(APP_MESSAGE_WINDOW_STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("消息窗口索引库打开失败"));
  });
}

function appTransaction<T>(
  database: IDBFactory,
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => Promise<T>
): Promise<T> {
  return openAppDatabase(database).then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        let settled = false;
        let value: T;
        const settle = (error: unknown, result?: T) => {
          if (settled) return;
          settled = true;
          db.close();
          if (error) reject(error instanceof Error ? error : new Error("消息窗口索引事务失败"));
          else resolve(result as T);
        };
        let transaction: IDBTransaction;
        try {
          transaction = db.transaction(APP_MESSAGE_WINDOW_STORE_NAME, mode);
        } catch (error) {
          settle(error);
          return;
        }
        transaction.oncomplete = () => settle(null, value);
        transaction.onabort = () => settle(transaction.error || new Error("消息窗口索引事务失败"));
        transaction.onerror = () => {
          // 整体失败统一走 onabort，这里不再重复结算。
        };
        run(transaction.objectStore(APP_MESSAGE_WINDOW_STORE_NAME)).then(
          (result) => {
            value = result;
          },
          (error) => {
            try {
              transaction.abort();
            } catch {
              // 事务已结束，忽略。
            }
            settle(error);
          }
        );
      })
  );
}

function persistInBackground(promise: Promise<unknown>) {
  promise.catch((error: unknown) => {
    console.warn("本机消息缓存写入失败", error instanceof Error ? error.name : "IndexedDB");
    if (
      typeof window !== "undefined" &&
      error instanceof Error &&
      error.name === "QuotaExceededError"
    ) {
      window.dispatchEvent(new Event("changliao-low-storage"));
    }
  });
}

async function deleteAppWindowRecord(
  database: IDBFactory,
  accountId: number,
  cacheKey: string
): Promise<void> {
  await appTransaction(database, "readwrite", async (store) => {
    const origin = currentOrigin();
    const record = await appRequest(store, (target) => target.get([accountId, cacheKey]));
    if (!isAppRecord(record) || record.origin !== origin || record.accountId !== accountId) return;
    await appRequest(store, (target) => target.delete([accountId, cacheKey]));
  });
}

/** Restore only the newest page to RAM. A later network response always replaces it. */
export async function readAppPreview(
  accountId: number,
  cacheKey: string,
  appIndexedDB?: IDBFactory | null
): Promise<PersistedMessageWindow | null> {
  const database = resolveAppDatabase(appIndexedDB);
  if (!database || !accountId || !cacheKey) return null;
  try {
    const row: unknown = await appTransaction(database, "readonly", (store) =>
      appRequest(store, (target) => target.get([accountId, cacheKey]))
    );
    if (
      !isAppRecord(row) ||
      row.origin !== currentOrigin() ||
      row.accountId !== accountId ||
      row.cacheKey !== cacheKey
    )
      return null;
    return normalizePersistedWindow({
      messages: row.messages.slice(-MESSAGE_WINDOW_CACHE_MESSAGES),
      hasOlder: row.hasOlder || row.messages.length > MESSAGE_WINDOW_CACHE_MESSAGES,
      savedAt: row.savedAt
    });
  } catch (error) {
    console.warn("读取本机聊天缓存失败", error instanceof Error ? error.name : "IndexedDB");
    return null;
  }
}

/**
 * 面板用：按 (origin, accountId) 列出 IndexedDB 副本里的消息窗口，按保存时间倒序。
 * 只读，永不抛错；IndexedDB 不可用或网页端返回空数组。
 */
export async function listPersistedWindowEntries(
  accountId: number,
  appIndexedDB?: IDBFactory | null
): Promise<
  Array<{
    cacheKey: string;
    channelId: number;
    view: string;
    savedAt: number;
    bytes: number;
    messageCount: number;
  }>
> {
  const database = resolveAppDatabase(appIndexedDB);
  if (!database || !accountId) return [];
  try {
    const records = await appTransaction(database, "readonly", (store) =>
      appRequest(store, (target) => target.getAll(appAccountKeyRange(accountId)))
    );
    const origin = currentOrigin();
    return records
      .filter(isAppRecord)
      .filter((record) => record.origin === origin && record.accountId === accountId)
      .map((record) => ({
        cacheKey: record.cacheKey,
        channelId: record.channelId,
        view: record.view,
        savedAt: record.savedAt,
        bytes: record.bytes,
        messageCount: record.messages.length
      }))
      .sort((left, right) => right.savedAt - left.savedAt);
  } catch {
    return [];
  }
}

/**
 * 面板用：按 (origin, accountId) 删除指定 cacheKey 的消息窗口副本。
 * 返回 removed = 实际删除数；failures = 因错误未删除数（目标不存在或属于其他 origin 不算失败）。
 * 永不抛错。
 */
export async function deletePersistedWindowEntries(
  accountId: number,
  cacheKeys: string[],
  appIndexedDB?: IDBFactory | null
): Promise<{ removed: number; failures: number }> {
  const uniqueKeys = [...new Set(cacheKeys.filter((key) => typeof key === "string" && key))];
  const database = resolveAppDatabase(appIndexedDB);
  if (!database || !accountId || !uniqueKeys.length) return { removed: 0, failures: 0 };
  if (typeof localStorage !== "undefined") {
    const preview = readStore(accountId, localStorage);
    for (const key of uniqueKeys) {
      const id = pendingKey(accountId, key);
      const timer = pendingPersists.get(id)?.timer;
      if (timer) clearTimeout(timer);
      pendingPersists.delete(id);
      delete preview.windows[key];
    }
    preview.order = preview.order.filter((key) => !uniqueKeys.includes(key));
    writeStore(accountId, preview, localStorage);
  }
  try {
    return await appTransaction(database, "readwrite", async (store) => {
      const origin = currentOrigin();
      let removed = 0;
      let failures = 0;
      for (const cacheKey of uniqueKeys) {
        try {
          const record = await appRequest(store, (target) => target.get([accountId, cacheKey]));
          if (!isAppRecord(record) || record.origin !== origin || record.accountId !== accountId)
            continue;
          await appRequest(store, (target) => target.delete([accountId, cacheKey]));
          removed += 1;
        } catch {
          failures += 1;
        }
      }
      return { removed, failures };
    });
  } catch {
    return { removed: 0, failures: uniqueKeys.length };
  }
}
