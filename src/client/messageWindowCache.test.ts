import assert from "node:assert/strict";
import test from "node:test";
import type { MessageDTO } from "../shared/types";
import {
  APP_MESSAGE_WINDOW_DB_NAME,
  MESSAGE_WINDOW_CACHE_BYTES,
  MESSAGE_WINDOW_CACHE_KEY_LIMIT,
  MESSAGE_WINDOW_CACHE_MESSAGES,
  clearPersistedWindows,
  deletePersistedWindowEntries,
  flushPendingPersists,
  lastMsgwinAccount,
  listPersistedWindowEntries,
  loadPersistedWindow,
  readAppPreview,
  messageWindowStorageKey,
  persistWindowNow,
  persistWindowThrottled,
  rememberMsgwinAccount
} from "./messageWindowCache";

class MemoryStorage {
  readonly values = new Map<string, string>();
  failWrites = false;

  getItem(key: string) {
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string) {
    if (this.failWrites) throw new Error("QuotaExceededError");
    this.values.set(key, String(value));
  }

  removeItem(key: string) {
    this.values.delete(key);
  }
}

function message(id: number, content = `message-${id}`): MessageDTO {
  return { id, channelId: 1, type: "text", content } as MessageDTO;
}

function messages(range: number, start = 1) {
  return Array.from({ length: range }, (_, index) => message(start + index));
}

test("persistWindowNow + loadPersistedWindow round-trips a newest-anchored window", () => {
  const storage = new MemoryStorage();
  persistWindowNow(7, "1:chat", messages(5), true, storage);
  const loaded = loadPersistedWindow(7, "1:chat", storage);
  assert.equal(loaded?.messages.length, 5);
  assert.equal(loaded?.messages[0]?.id, 1);
  assert.equal(loaded?.hasOlder, true);
});

test("persistWindowNow drops pending negative-id messages and keeps only the newest page", () => {
  const storage = new MemoryStorage();
  const rows = [
    ...messages(MESSAGE_WINDOW_CACHE_MESSAGES + 10),
    { id: -3, channelId: 1, type: "text", content: "pending" } as MessageDTO
  ];
  persistWindowNow(7, "1:chat", rows, false, storage);
  const loaded = loadPersistedWindow(7, "1:chat", storage);
  assert.equal(loaded?.messages.length, MESSAGE_WINDOW_CACHE_MESSAGES);
  assert.equal(loaded?.messages[0]?.id, 11);
  assert.equal(
    loaded?.messages.some((row) => row.id < 0),
    false
  );
  assert.equal(loaded?.hasOlder, false);
});

test("persisted windows are evicted least-recently-used beyond the key limit", () => {
  const storage = new MemoryStorage();
  for (let channelId = 1; channelId <= MESSAGE_WINDOW_CACHE_KEY_LIMIT + 2; channelId += 1) {
    persistWindowNow(7, `${channelId}:chat`, messages(3), true, storage);
  }
  assert.equal(loadPersistedWindow(7, "1:chat", storage), null);
  assert.equal(loadPersistedWindow(7, "2:chat", storage), null);
  assert.equal(loadPersistedWindow(7, "3:chat", storage)?.messages.length, 3);
  assert.equal(
    loadPersistedWindow(7, `${MESSAGE_WINDOW_CACHE_KEY_LIMIT + 2}:chat`, storage)?.messages.length,
    3
  );
});

test("touching a window refreshes its LRU position", () => {
  const storage = new MemoryStorage();
  for (let channelId = 1; channelId <= MESSAGE_WINDOW_CACHE_KEY_LIMIT; channelId += 1) {
    persistWindowNow(7, `${channelId}:chat`, messages(2), true, storage);
  }
  persistWindowNow(7, "1:chat", messages(2), true, storage);
  persistWindowNow(7, "99:chat", messages(2), true, storage);
  assert.equal(loadPersistedWindow(7, "1:chat", storage)?.messages.length, 2);
  assert.equal(loadPersistedWindow(7, "2:chat", storage), null);
});

test("oversized payloads evict older windows until the byte budget fits", () => {
  const storage = new MemoryStorage();
  const big = "x".repeat(Math.floor(MESSAGE_WINDOW_CACHE_BYTES / 2));
  persistWindowNow(7, "1:chat", [message(1, big)], true, storage);
  persistWindowNow(7, "2:chat", [message(2, big)], true, storage);
  persistWindowNow(7, "3:chat", [message(3, big)], true, storage);
  const raw = storage.getItem(messageWindowStorageKey(7)) || "";
  assert.equal(new TextEncoder().encode(raw).byteLength <= MESSAGE_WINDOW_CACHE_BYTES, true);
  assert.equal(loadPersistedWindow(7, "3:chat", storage)?.messages.length, 1);
  assert.equal(loadPersistedWindow(7, "1:chat", storage), null);
});

test("one oversized window drops its oldest full messages and marks older history", () => {
  const storage = new MemoryStorage();
  const largePayload = {
    kind: "handwriting",
    version: 1,
    characters: [
      { strokes: [{ points: Array.from({ length: 2000 }, (_, index) => [index, index, index]) }] }
    ]
  };
  const rows = Array.from({ length: 180 }, (_, index) => ({
    ...message(index + 1, "[手写消息]"),
    type: "handwriting" as const,
    payload: largePayload
  }));
  persistWindowNow(7, "1:chat", rows, false, storage);
  const raw = storage.getItem(messageWindowStorageKey(7)) || "";
  const loaded = loadPersistedWindow(7, "1:chat", storage);
  assert.equal(new TextEncoder().encode(raw).byteLength <= MESSAGE_WINDOW_CACHE_BYTES, true);
  assert.equal((loaded?.messages.length || 0) < MESSAGE_WINDOW_CACHE_MESSAGES, true);
  assert.equal(loaded?.hasOlder, true);
  assert.deepEqual(loaded?.messages.at(-1)?.payload, largePayload);
});

test("a single message larger than the entire cache budget is not persisted partially", () => {
  const storage = new MemoryStorage();
  const huge = message(1, "你".repeat(MESSAGE_WINDOW_CACHE_BYTES));
  huge.payload = { nested: "好".repeat(MESSAGE_WINDOW_CACHE_BYTES) };
  persistWindowNow(7, "1:chat", [huge], false, storage);
  const raw = storage.getItem(messageWindowStorageKey(7)) || "";
  assert.equal(new TextEncoder().encode(raw).byteLength <= MESSAGE_WINDOW_CACHE_BYTES, true);
  assert.equal(loadPersistedWindow(7, "1:chat", storage), null);
});

test("storage write failures are swallowed and windows stay readable", () => {
  const storage = new MemoryStorage();
  persistWindowNow(7, "1:chat", messages(3), true, storage);
  storage.failWrites = true;
  persistWindowNow(7, "2:chat", messages(3), true, storage);
  storage.failWrites = false;
  assert.equal(loadPersistedWindow(7, "1:chat", storage)?.messages.length, 3);
});

test("windows are isolated per account", () => {
  const storage = new MemoryStorage();
  persistWindowNow(7, "1:chat", messages(3), true, storage);
  persistWindowNow(8, "1:chat", messages(4), false, storage);
  assert.equal(loadPersistedWindow(7, "1:chat", storage)?.messages.length, 3);
  assert.equal(loadPersistedWindow(8, "1:chat", storage)?.messages.length, 4);
});

test("clearPersistedWindows removes only that account's cache", () => {
  const storage = new MemoryStorage();
  persistWindowNow(7, "1:chat", messages(3), true, storage);
  persistWindowNow(8, "1:chat", messages(3), true, storage);
  clearPersistedWindows(7, storage);
  assert.equal(loadPersistedWindow(7, "1:chat", storage), null);
  assert.equal(loadPersistedWindow(8, "1:chat", storage)?.messages.length, 3);
});

test("corrupted payloads normalize to an empty result instead of throwing", () => {
  const storage = new MemoryStorage();
  storage.setItem(messageWindowStorageKey(7), "{not json");
  assert.equal(loadPersistedWindow(7, "1:chat", storage), null);
  storage.setItem(
    messageWindowStorageKey(7),
    JSON.stringify({ windows: { "1:chat": { messages: [{ id: -1 }] } }, order: ["1:chat"] })
  );
  assert.equal(loadPersistedWindow(7, "1:chat", storage), null);
});

test("rememberMsgwinAccount and lastMsgwinAccount track the last account", () => {
  const storage = new MemoryStorage();
  assert.equal(lastMsgwinAccount(storage), 0);
  rememberMsgwinAccount(42, storage);
  assert.equal(lastMsgwinAccount(storage), 42);
  rememberMsgwinAccount(0, storage);
  assert.equal(lastMsgwinAccount(storage), 0);
});

test("throttled persists coalesce and flush writes the latest snapshot", () => {
  const storage = new MemoryStorage();
  persistWindowThrottled(7, "1:chat", messages(3), true, storage);
  persistWindowThrottled(7, "1:chat", messages(5), false, storage);
  assert.equal(loadPersistedWindow(7, "1:chat", storage), null);
  flushPendingPersists(storage);
  const loaded = loadPersistedWindow(7, "1:chat", storage);
  assert.equal(loaded?.messages.length, 5);
  assert.equal(loaded?.hasOlder, false);
  assert.equal(loadPersistedWindow(7, "1:chat", storage)?.messages.length, 5);
});

test("clearPersistedWindows also drops queued throttled writes for that account", () => {
  const storage = new MemoryStorage();
  persistWindowThrottled(7, "1:chat", messages(3), true, storage);
  persistWindowThrottled(8, "1:chat", messages(3), true, storage);
  clearPersistedWindows(7, storage);
  flushPendingPersists(storage);
  assert.equal(loadPersistedWindow(7, "1:chat", storage), null);
  assert.equal(loadPersistedWindow(8, "1:chat", storage)?.messages.length, 3);
});

// ================= 畅聊吧壳内 IndexedDB 副本（内存版 IndexedDB 假件） =================

function compareFakeValues(left: unknown, right: unknown): number {
  if (typeof left === "number" && typeof right === "number") return left - right;
  const leftText = String(left);
  const rightText = String(right);
  return leftText < rightText ? -1 : leftText > rightText ? 1 : 0;
}

function compareFakeKeys(left: unknown[], right: unknown[]): number {
  for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
    const leftValue = left[index];
    const rightValue = right[index];
    if (leftValue === undefined) return -1;
    if (rightValue === undefined) return 1;
    const compared = compareFakeValues(leftValue, rightValue);
    if (compared) return compared;
  }
  return 0;
}

class FakeKeyRange {
  constructor(
    readonly lower: unknown,
    readonly upper: unknown,
    readonly lowerOpen: boolean,
    readonly upperOpen: boolean
  ) {}

  static bound(lower: unknown, upper: unknown, lowerOpen = false, upperOpen = false) {
    return new FakeKeyRange(lower, upper, lowerOpen, upperOpen);
  }

  contains(key: unknown[]): boolean {
    if (this.lower !== undefined) {
      const compared = compareFakeKeys(key, this.lower as unknown[]);
      if (this.lowerOpen ? compared <= 0 : compared < 0) return false;
    }
    if (this.upper !== undefined) {
      const compared = compareFakeKeys(key, this.upper as unknown[]);
      if (this.upperOpen ? compared >= 0 : compared > 0) return false;
    }
    return true;
  }
}
Object.defineProperty(globalThis, "IDBKeyRange", {
  value: FakeKeyRange,
  configurable: true,
  writable: true
});

type FakeRecord = { key: unknown[]; value: Record<string, unknown> };

class FakeIdbRequest<T> {
  result: T | undefined = undefined;
  error: Error | null = null;
  onsuccess: (() => void) | null = null;
  onerror: (() => void) | null = null;

  constructor(transaction: FakeIdbTransaction, compute: () => T) {
    transaction.trackRequest();
    queueMicrotask(() => {
      if (transaction.aborted) {
        this.error = transaction.failure ?? new Error("事务已中止");
        this.onerror?.();
        return;
      }
      try {
        this.result = compute();
      } catch (error) {
        this.error = error instanceof Error ? error : new Error("IndexedDB 操作失败");
        transaction.failFromRequest(this.error);
        this.onerror?.();
        return;
      }
      transaction.requestSettled();
      this.onsuccess?.();
    });
  }
}

class FakeIdbTransaction {
  private pending = 0;
  private commitTimer: ReturnType<typeof setTimeout> | null = null;
  aborted = false;
  failure: Error | null = null;
  oncomplete: (() => void) | null = null;
  onabort: (() => void) | null = null;
  onerror: (() => void) | null = null;

  constructor(
    readonly database: FakeIdbDatabase,
    readonly storeName: string
  ) {}

  trackRequest() {
    if (this.aborted) throw new Error("事务已结束");
    this.pending += 1;
    if (this.commitTimer) {
      clearTimeout(this.commitTimer);
      this.commitTimer = null;
    }
  }

  requestSettled() {
    this.pending -= 1;
    if (this.pending > 0 || this.commitTimer) return;
    // 模拟真实 IndexedDB：微任务链停止派发新请求后才提交事务。
    this.commitTimer = setTimeout(() => {
      this.commitTimer = null;
      this.oncomplete?.();
    }, 0);
  }

  failFromRequest(error: Error) {
    this.abort(error);
  }

  abort(error?: Error) {
    if (this.aborted) return;
    this.aborted = true;
    this.failure = error ?? new Error("事务被中止");
    this.onabort?.();
    this.onerror?.();
  }

  objectStore(name: string) {
    const records = this.database.stores.get(name);
    if (!records) throw new Error(`对象仓库不存在：${name}`);
    return new FakeIdbObjectStore(this, records);
  }
}

class FakeIdbObjectStore {
  constructor(
    private transaction: FakeIdbTransaction,
    private records: Map<string, FakeRecord>
  ) {}

  private serializeKey(key: unknown) {
    return JSON.stringify(key);
  }

  private withinRange(key: unknown[], range: unknown): boolean {
    if (!range || typeof range !== "object") return true;
    return (range as FakeKeyRange).contains(key);
  }

  put(value: Record<string, unknown>, key: unknown[]) {
    return new FakeIdbRequest<unknown[]>(this.transaction, () => {
      this.records.set(this.serializeKey(key), { key, value });
      return key;
    });
  }

  get(key: unknown[]) {
    return new FakeIdbRequest<Record<string, unknown> | undefined>(
      this.transaction,
      () => this.records.get(this.serializeKey(key))?.value
    );
  }

  getAll(range?: unknown) {
    return new FakeIdbRequest<Record<string, unknown>[]>(this.transaction, () =>
      [...this.records.values()]
        .filter((record) => this.withinRange(record.key, range))
        .map((record) => record.value)
    );
  }

  delete(key: unknown[]) {
    return new FakeIdbRequest<undefined>(this.transaction, () => {
      this.records.delete(this.serializeKey(key));
      return undefined;
    });
  }
}

class FakeIdbDatabase {
  readonly stores = new Map<string, Map<string, FakeRecord>>();
  closed = false;
  brokenTransactions = false;
  readonly objectStoreNames = { contains: (name: string) => this.stores.has(name) };

  createObjectStore(name: string) {
    this.stores.set(name, new Map());
  }

  transaction(name: string, _mode: IDBTransactionMode) {
    if (this.closed) throw new Error("数据库连接已关闭");
    if (this.brokenTransactions) throw new Error("事务无法启动");
    return new FakeIdbTransaction(this, name);
  }

  close() {
    this.closed = true;
  }

  storeRecords(name: string): FakeRecord[] {
    return [...(this.stores.get(name)?.values() ?? [])];
  }
}

class FakeIndexedDB {
  readonly databases = new Map<string, FakeIdbDatabase>();
  openCount = 0;
  failOpen = false;
  brokenTransactions = false;

  open(name: string, _version?: number) {
    this.openCount += 1;
    const request = {
      result: null as FakeIdbDatabase | null,
      error: null as Error | null,
      onupgradeneeded: null as (() => void) | null,
      onsuccess: null as (() => void) | null,
      onerror: null as (() => void) | null
    };
    queueMicrotask(() => {
      if (this.failOpen) {
        request.error = new Error("无法打开消息窗口索引库");
        request.onerror?.();
        return;
      }
      let database = this.databases.get(name);
      const fresh = !database;
      if (!database) {
        database = new FakeIdbDatabase();
        database.brokenTransactions = this.brokenTransactions;
        this.databases.set(name, database);
      } else {
        // 模拟真实 IndexedDB：每次 open 都返回一条全新的可用连接。
        database.closed = false;
      }
      request.result = database;
      if (fresh) request.onupgradeneeded?.();
      request.onsuccess?.();
    });
    return request;
  }

  database(name: string) {
    return this.databases.get(name);
  }
}

// The in-memory double implements the open/transaction subset exercised here.
function makeTestDatabase() {
  return new FakeIndexedDB() as FakeIndexedDB & IDBFactory;
}

async function settleIdb() {
  for (let round = 0; round < 8; round += 1) await new Promise((resolve) => setTimeout(resolve, 0));
}

test("app 模式同时写入 localStorage 与 IndexedDB，网页模式完全不碰 IndexedDB", async () => {
  const storage = new MemoryStorage();
  const factory = makeTestDatabase();
  persistWindowNow(7, "1:chat", messages(5), true, storage, factory);
  assert.equal(loadPersistedWindow(7, "1:chat", storage)?.messages.length, 5);
  assert.equal(factory.openCount, 1);
  await settleIdb();
  const entries = await listPersistedWindowEntries(7, factory);
  assert.equal(entries.length, 1);
  assert.equal(entries[0]?.cacheKey, "1:chat");
  assert.equal(entries[0]?.channelId, 1);
  assert.equal(entries[0]?.view, "chat");
  assert.equal(entries[0]?.messageCount, 5);
  assert.equal(entries[0]?.bytes > 0, true);
  assert.equal(entries[0]?.savedAt > 0, true);

  // 网页模式：显式把 factory 挂到 globalThis 上也绝不能被触碰。
  const spyFactory = makeTestDatabase();
  (globalThis as { indexedDB?: IDBFactory }).indexedDB = spyFactory as unknown as IDBFactory;
  try {
    persistWindowNow(7, "2:chat", messages(3), true, storage);
    await settleIdb();
    assert.equal(spyFactory.openCount, 0);
    assert.deepEqual(await listPersistedWindowEntries(7), []);
    assert.equal(loadPersistedWindow(7, "2:chat", storage)?.messages.length, 3);
  } finally {
    delete (globalThis as { indexedDB?: IDBFactory }).indexedDB;
  }
});

test("安卓消息不按条数或频道数淘汰，刷新范围替换已删除消息", async () => {
  const storage = new MemoryStorage();
  const factory = makeTestDatabase();
  persistWindowNow(7, "1:chat", messages(250), false, storage, factory);
  await settleIdb();
  const local = loadPersistedWindow(7, "1:chat", storage);
  assert.equal(local?.messages.length, MESSAGE_WINDOW_CACHE_MESSAGES);
  const relaxed = await listPersistedWindowEntries(7, factory);
  assert.equal(relaxed[0]?.messageCount, 250);

  persistWindowNow(7, "1:chat", messages(10, 245), true, storage, factory);
  await settleIdb();
  assert.equal((await listPersistedWindowEntries(7, factory))[0]?.messageCount, 254);
  for (let channelId = 2; channelId <= 66; channelId += 1) {
    persistWindowNow(7, `${channelId}:chat`, messages(1), true, storage, factory);
  }
  await settleIdb();
  const kept = await listPersistedWindowEntries(7, factory);
  assert.equal(kept.length, 66);
  const preview = await readAppPreview(7, "1:chat", factory);
  assert.equal(preview?.messages.at(-1)?.id, 254);
  assert.equal(preview?.messages.length, MESSAGE_WINDOW_CACHE_MESSAGES);
  assert.equal(await readAppPreview(8, "1:chat", factory), null);
  assert.equal(
    kept.some((entry) => entry.cacheKey === "1:chat"),
    true
  );
  assert.equal(
    kept.some((entry) => entry.cacheKey === "66:chat"),
    true
  );
  // localStorage 副本仍按原预算只保留 8 个窗口（这里写入的是第 59~66 个窗口）。
  assert.equal(loadPersistedWindow(7, "1:chat", storage), null);
  assert.equal(loadPersistedWindow(7, "66:chat", storage)?.messages.length, 1);
});

test("清空消息窗口时 IndexedDB 副本同步删除", async () => {
  const storage = new MemoryStorage();
  const factory = makeTestDatabase();
  persistWindowNow(7, "1:chat", messages(3), true, storage, factory);
  await settleIdb();
  assert.equal((await listPersistedWindowEntries(7, factory)).length, 1);
  persistWindowNow(7, "1:chat", [], true, storage, factory);
  await settleIdb();
  assert.deepEqual(await listPersistedWindowEntries(7, factory), []);
});

test("list/delete 按 (origin, accountId) 严格隔离", async () => {
  const storage = new MemoryStorage();
  const factory = makeTestDatabase();
  persistWindowNow(7, "1:chat", messages(3), true, storage, factory);
  persistWindowNow(7, "2:prayers", messages(4), true, storage, factory);
  persistWindowNow(8, "1:chat", messages(5), true, storage, factory);
  await settleIdb();

  const forAccount7 = await listPersistedWindowEntries(7, factory);
  assert.deepEqual(forAccount7.map((entry) => entry.cacheKey).sort(), ["1:chat", "2:prayers"]);
  assert.deepEqual(
    await listPersistedWindowEntries(8, factory).then((rows) => rows.map((row) => row.cacheKey)),
    ["1:chat"]
  );

  // 另一个 origin 写入的记录不属于本 origin，列表不返回、删除也不算成功。
  const foreign = factory.database(APP_MESSAGE_WINDOW_DB_NAME)?.storeRecords("windows") ?? [];
  const target = foreign.find((record) => (record.value as { accountId: number }).accountId === 8);
  (target!.value as { origin: string }).origin = "https://other.example";
  assert.deepEqual(await listPersistedWindowEntries(8, factory), []);
  assert.deepEqual(await deletePersistedWindowEntries(8, ["1:chat"], factory), {
    removed: 0,
    failures: 0
  });
  assert.equal(foreign.length, 3);

  const removed = await deletePersistedWindowEntries(7, ["1:chat", "9:chat"], factory);
  assert.deepEqual(removed, { removed: 1, failures: 0 });
  assert.deepEqual(
    (await listPersistedWindowEntries(7, factory)).map((entry) => entry.cacheKey),
    ["2:prayers"]
  );
});

test("logout 清理同时删除该账号的 IndexedDB 副本，其他账号不受影响", async () => {
  const storage = new MemoryStorage();
  const factory = makeTestDatabase();
  persistWindowNow(7, "1:chat", messages(3), true, storage, factory);
  persistWindowNow(8, "1:chat", messages(3), true, storage, factory);
  await settleIdb();
  clearPersistedWindows(7, storage, factory);
  await settleIdb();
  assert.equal(storage.getItem(messageWindowStorageKey(7)), null);
  assert.deepEqual(await listPersistedWindowEntries(7, factory), []);
  assert.equal((await listPersistedWindowEntries(8, factory))[0]?.messageCount, 3);
  assert.equal(loadPersistedWindow(8, "1:chat", storage)?.messages.length, 3);
});

test("节流写入携带 App 副本参数并在 flush 时双写", async () => {
  const storage = new MemoryStorage();
  const factory = makeTestDatabase();
  persistWindowThrottled(7, "1:chat", messages(3), true, storage, factory);
  flushPendingPersists(storage, factory);
  await settleIdb();
  assert.equal(loadPersistedWindow(7, "1:chat", storage)?.messages.length, 3);
  assert.equal((await listPersistedWindowEntries(7, factory))[0]?.messageCount, 3);
});

test("IndexedDB 打开失败、事务报错或连接关闭时反馈失败，localStorage 副本不受影响", async (t) => {
  const rejections: unknown[] = [];
  const listener = (reason: unknown) => rejections.push(reason);
  process.on("unhandledRejection", listener);
  t.after(() => process.off("unhandledRejection", listener));

  const storage = new MemoryStorage();
  const failingFactory = makeTestDatabase();
  failingFactory.failOpen = true;
  persistWindowNow(7, "1:chat", messages(3), true, storage, failingFactory);
  const throwingFactory = {
    open: () => {
      throw new Error("indexedDB.open 同步抛错");
    }
  } as unknown as IDBFactory;
  persistWindowNow(7, "2:chat", messages(3), true, storage, throwingFactory);
  assert.equal(loadPersistedWindow(7, "2:chat", storage)?.messages.length, 3);
  // 登出清理：localStorage 副本被清空，IndexedDB 打开失败也被静默吞掉。
  clearPersistedWindows(7, storage, failingFactory);
  assert.equal(loadPersistedWindow(7, "1:chat", storage), null);
  await settleIdb();
  assert.deepEqual(await listPersistedWindowEntries(7, failingFactory), []);
  assert.deepEqual(await deletePersistedWindowEntries(7, ["1:chat"], failingFactory), {
    removed: 0,
    failures: 1
  });

  const brokenFactory = makeTestDatabase();
  brokenFactory.brokenTransactions = true;
  persistWindowNow(7, "1:chat", messages(2), true, storage, brokenFactory);
  await settleIdb();
  assert.deepEqual(await listPersistedWindowEntries(7, brokenFactory), []);
  assert.deepEqual(await deletePersistedWindowEntries(7, ["1:chat"], brokenFactory), {
    removed: 0,
    failures: 1
  });

  await settleIdb();
  assert.equal(rejections.length, 0);
  // localStorage 副本在 IndexedDB 各种失败下都保持写入成功。
  assert.equal(loadPersistedWindow(7, "1:chat", storage)?.messages.length, 2);
});
