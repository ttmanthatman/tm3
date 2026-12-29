import assert from "node:assert/strict";
import test from "node:test";
import {
  currentAppCacheName,
  describeCacheUrl,
  classifyStorageEntry,
  collectCacheEntries,
  collectMessageEntries,
  executeStorageClear,
  filterStorageEntries,
  formatBytes,
  formatStorageDate,
  isDroppableWholeCache,
  isProtectedIndexeddbStore,
  isProtectedLocalStorageKey,
  isProtectedStorage,
  planStorageClear,
  summarizeStorage,
  type StorageEntry
} from "./storageInventory";

// ================= 内存版 CacheStorage / Cache 假件 =================

// Node 的 Request 构造器不接受相对 URL，测试统一挂在一个假 origin 下。
const TEST_BASE = "https://app.test";

function cacheRequest(path: string): Request {
  return new Request(`${TEST_BASE}${path}`, { method: "GET" });
}

class FakeCache {
  readonly entries = new Map<string, { request: Request; response: Response }>();

  async keys(): Promise<Request[]> {
    return [...this.entries.values()].map((entry) => entry.request);
  }

  async match(request: Request): Promise<Response | undefined> {
    return this.entries.get(request.url)?.response;
  }

  async put(request: Request, response: Response): Promise<void> {
    this.entries.set(request.url, { request, response });
  }

  async delete(request: Request): Promise<boolean> {
    return this.entries.delete(request.url);
  }
}

class FakeCacheStorage {
  readonly stores = new Map<string, FakeCache>();
  readonly deletedNames: string[] = [];

  async keys(): Promise<string[]> {
    return [...this.stores.keys()];
  }

  async open(name: string): Promise<FakeCache> {
    let cache = this.stores.get(name);
    if (!cache) {
      cache = new FakeCache();
      this.stores.set(name, cache);
    }
    return cache;
  }

  async delete(name: string): Promise<boolean> {
    this.deletedNames.push(name);
    return this.stores.delete(name);
  }
}

async function addCacheEntry(fake: FakeCacheStorage, cacheName: string, url: string, options: { body?: string; headers?: Record<string, string> } = {}) {
  const cache = await fake.open(cacheName);
  await cache.put(cacheRequest(url), new Response(options.body ?? "payload", { headers: options.headers }));
}

function messageEntry(overrides: Partial<StorageEntry> = {}): StorageEntry {
  return {
    id: overrides.id || `msgwin::${overrides.cacheKey || "1:chat"}`,
    source: "indexeddb",
    type: "消息",
    name: "消息窗口 · 聊天",
    bytes: 1024,
    date: 1_700_000_000_000,
    cacheKey: "1:chat",
    view: "chat",
    accountId: 7,
    channelKnown: true,
    channelId: 1,
    ...overrides
  };
}

function cacheEntry(overrides: Partial<StorageEntry> = {}): StorageEntry {
  const url = overrides.url || "/api/files/1";
  return {
    id: overrides.id || `team-chat-content-a::${url}`,
    source: "cache",
    type: "文件",
    name: "1",
    bytes: 4096,
    date: 0,
    url,
    cacheName: "team-chat-content-a",
    request: cacheRequest(url),
    channelKnown: false,
    ...overrides
  };
}

test("classifyStorageEntry 按服务端路由把条目归入六类", () => {
  assert.equal(classifyStorageEntry("/api/books/3/file", "team-chat-content-x"), "图书");
  assert.equal(classifyStorageEntry("/api/books/3/cover", "team-chat-content-x"), "图书");
  assert.equal(classifyStorageEntry("/api/books/3/narration/stream?token=a", "team-chat-content-x"), "图书");
  assert.equal(classifyStorageEntry("/api/music/tracks/9/stream?token=a", "team-chat-content-x"), "音乐");
  assert.equal(classifyStorageEntry("/api/music/tracks/9/score/main.json", "team-chat-content-x"), "音乐");
  assert.equal(classifyStorageEntry("/api/files/12", "team-chat-content-x", "image/png"), "媒体");
  assert.equal(classifyStorageEntry("/api/files/12", "team-chat-content-x", "video/mp4"), "媒体");
  assert.equal(classifyStorageEntry("/api/files/12", "team-chat-content-x", "audio/mpeg"), "媒体");
  assert.equal(classifyStorageEntry("/api/files/12", "team-chat-content-x", "application/pdf"), "文件");
  assert.equal(classifyStorageEntry("/api/files/12", "team-chat-content-x"), "文件");
  assert.equal(classifyStorageEntry("/api/channels/4/pinned/files/a/b.png", "team-chat-content-x", "image/png"), "媒体");
  assert.equal(classifyStorageEntry("/avatars/u/1.png", "team-chat-content-public"), "其他");
  assert.equal(classifyStorageEntry("/backgrounds/wall.jpg", "team-chat-content-public"), "其他");
  assert.equal(classifyStorageEntry("/api/parallax/2/3", "team-chat-content-public"), "其他");
  assert.equal(classifyStorageEntry("/api/bible/chapter", "team-chat-content-x"), "其他");
  assert.equal(classifyStorageEntry("/assets/index-abc123.js", currentAppCacheName()), "其他");
  assert.equal(classifyStorageEntry("/__copywork-ink/7/abc/2024", "bible-copywork-ink-v1"), "其他");
});

test("describeCacheUrl 提取文件名并解码，根路径显示首页", () => {
  assert.equal(describeCacheUrl("/api/files/12?token=abc"), "12");
  assert.equal(describeCacheUrl("/assets/index-BQ%2Bx.js"), "index-BQ+x.js");
  assert.equal(describeCacheUrl("/"), "首页");
  assert.equal(describeCacheUrl("https://example.com/images/icon.png"), "icon.png");
});

test("collectCacheEntries 分类、测量字节、读取日期并跳过受保护缓存", async () => {
  const fake = new FakeCacheStorage();
  await addCacheEntry(fake, "team-chat-content-sess1", "/api/books/3/file", { body: "book-bytes", headers: { "content-type": "application/epub+zip", "last-modified": "Mon, 01 Jan 2024 00:00:00 GMT" } });
  await addCacheEntry(fake, "team-chat-content-sess1", "/api/music/tracks/9/stream", { body: "music", headers: { "content-type": "audio/mpeg" } });
  await addCacheEntry(fake, "team-chat-content-sess1", "/api/files/12", { body: "12345", headers: { "content-type": "image/png" } });
  await addCacheEntry(fake, "team-chat-content-sess1", "/avatars/u.png", { body: "avatar", headers: { "content-type": "image/png" } });
  await addCacheEntry(fake, currentAppCacheName(), "/assets/index.js", { body: "shell", headers: { "content-length": "9" } });
  await addCacheEntry(fake, "bible-copywork-ink-v1", "/__copywork-ink/7/abc/1", { body: "ink" });

  const entries = await collectCacheEntries(fake as unknown as CacheStorage, { measureBodies: true });
  assert.equal(entries.some((entry) => entry.cacheName === "bible-copywork-ink-v1"), false);
  // 假件里的 request.url 是绝对地址，测试按去掉假 origin 后的路径取条目。
  const byUrl = new Map(entries.map((entry) => [(entry.url || "").slice(TEST_BASE.length), entry]));

  const book = byUrl.get("/api/books/3/file")!;
  assert.equal(book.type, "图书");
  assert.equal(book.bytes, 10); // 无 content-length，读 body
  assert.equal(book.date, Date.parse("Mon, 01 Jan 2024 00:00:00 GMT"));
  const music = byUrl.get("/api/music/tracks/9/stream")!;
  assert.equal(music.type, "音乐");
  const image = byUrl.get("/api/files/12")!;
  assert.equal(image.type, "媒体");
  assert.equal(image.bytes, 5);
  const avatar = byUrl.get("/avatars/u.png")!;
  assert.equal(avatar.type, "其他");
  assert.equal(avatar.date, 0);
  const shell = byUrl.get("/assets/index.js")!;
  assert.equal(shell.type, "其他");
  assert.equal(shell.bytes, 9); // 有 content-length 不读 body
  assert.equal(shell.warn, true);

  // 关闭 body 测量后，缺失 content-length 的条目字节数记 0。
  const lite = await collectCacheEntries(fake as unknown as CacheStorage, { measureBodies: false });
  const liteBook = lite.find((entry) => entry.url === `${TEST_BASE}/api/books/3/file`)!;
  assert.equal(liteBook.bytes, 0);
});

test("collectMessageEntries 来自消息窗口 IndexedDB 副本", async () => {
  // storageInventory 对消息条目的来源只依赖 messageWindowCache 的注入参数；这里直接校验纯函数行为由缓存模块测试覆盖，
  // 本测试确认无 IDB（undefined 注入）时返回空数组且不抛错。
  const entries = await collectMessageEntries(7, null);
  assert.deepEqual(entries, []);
});

test("formatBytes 与 formatStorageDate", () => {
  assert.equal(formatBytes(0), "0 B");
  assert.equal(formatBytes(512), "512 B");
  assert.equal(formatBytes(2048), "2.0 KB");
  assert.equal(formatBytes(5 * 1024 * 1024), "5.0 MB");
  assert.equal(formatBytes(3.5 * 1024 * 1024 * 1024), "3.50 GB");
  assert.equal(formatBytes(-5), "0 B");
  assert.equal(formatStorageDate(0), "日期未知");
  assert.equal(formatStorageDate(new Date(2024, 2, 5, 10, 0, 0).getTime()), "2024-03-05");
});

test("summarizeStorage 按类型汇总", () => {
  const summary = summarizeStorage([
    messageEntry({ bytes: 100 }),
    cacheEntry({ id: "c1", type: "图书", bytes: 500 }),
    cacheEntry({ id: "c2", type: "图书", bytes: 200 }),
    cacheEntry({ id: "c3", type: "其他", bytes: 50 })
  ]);
  assert.equal(summary.totalBytes, 850);
  assert.equal(summary.totalCount, 4);
  assert.deepEqual(summary.byType.map((row) => row.type), ["消息", "图书", "其他"]);
  assert.deepEqual(summary.byType.map((row) => row.count), [1, 2, 1]);
});

test("filterStorageEntries 的频道/类型/大小/时间过滤", () => {
  const now = Date.parse("2024-03-10T12:00:00Z");
  const entries: StorageEntry[] = [
    messageEntry({ id: "m1", cacheKey: "1:chat", channelId: 1, bytes: 800 * 1024, date: now - 3600_000 }),
    messageEntry({ id: "m2", cacheKey: "2:prayers", channelId: 2, bytes: 2 * 1024 * 1024, date: now - 8 * 24 * 3600_000 }),
    cacheEntry({ id: "c1", type: "图书", bytes: 20 * 1024 * 1024, date: now - 3600_000 }),
    cacheEntry({ id: "c2", type: "其他", bytes: 100, date: 0 })
  ];

  // 选择具体频道：只保留该频道的消息条目，cache 条目（无频道概念）全部排除。
  assert.deepEqual(filterStorageEntries(entries, { channelId: 1 }, now).map((entry) => entry.id), ["m1"]);
  // 频道"全部"：不过滤。
  assert.equal(filterStorageEntries(entries, {}, now).length, 4);
  // 类型过滤。
  assert.deepEqual(filterStorageEntries(entries, { types: ["图书"] }, now).map((entry) => entry.id), ["c1"]);
  // 大小过滤。
  assert.deepEqual(filterStorageEntries(entries, { size: "under1mb" }, now).map((entry) => entry.id), ["m1", "c2"]);
  assert.deepEqual(filterStorageEntries(entries, { size: "1to10" }, now).map((entry) => entry.id), ["m2"]);
  assert.deepEqual(filterStorageEntries(entries, { size: "over10" }, now).map((entry) => entry.id), ["c1"]);
  // 时间过滤：日期未知（date = 0）的条目不命中。
  assert.deepEqual(filterStorageEntries(entries, { date: "today" }, now).map((entry) => entry.id), ["m1", "c1"]);
  assert.deepEqual(filterStorageEntries(entries, { date: "week" }, now).map((entry) => entry.id), ["m1", "c1"]);
  assert.deepEqual(filterStorageEntries(entries, { date: "month" }, now).map((entry) => entry.id), ["m1", "m2", "c1"]);
});

test("planStorageClear：逐条删除、整缓存删除、消息归组与保护跳过", () => {
  const oldAppCache = "team-chat-app-1.2.3";
  const entries: StorageEntry[] = [
    cacheEntry({ id: "c1", url: "/api/files/1", cacheName: "team-chat-content-a", request: cacheRequest("/api/files/1") }),
    cacheEntry({ id: "o1", url: "/assets/a.js", cacheName: oldAppCache, request: cacheRequest("/assets/a.js"), type: "其他" }),
    cacheEntry({ id: "o2", url: "/assets/b.js", cacheName: oldAppCache, request: cacheRequest("/assets/b.js"), type: "其他" }),
    cacheEntry({ id: "cur1", url: "/assets/c.js", cacheName: currentAppCacheName(), request: cacheRequest("/assets/c.js"), type: "其他", warn: true }),
    messageEntry({ id: "m1", cacheKey: "1:chat", accountId: 7 }),
    messageEntry({ id: "m2", cacheKey: "2:prayers", accountId: 7 }),
    messageEntry({ id: "m3", cacheKey: "1:chat", accountId: 9 }),
    cacheEntry({ id: "p1", cacheName: "bible-copywork-ink-v1", url: "/__copywork-ink/x", request: cacheRequest("/__copywork-ink/x") })
  ];

  // 普通选择：逐条 cache 删除 + 消息按账号归组。
  const plan1 = planStorageClear(new Set(["c1", "m1", "m2", "m3"]), entries);
  assert.deepEqual(plan1.cacheDeletes.map((item) => item.entryId), ["c1"]);
  assert.deepEqual(plan1.cacheDrops, []);
  assert.deepEqual(plan1.messageDeletes, [
    { entryIds: ["m1", "m2"], accountId: 7, cacheKeys: ["1:chat", "2:prayers"] },
    { entryIds: ["m3"], accountId: 9, cacheKeys: ["1:chat"] }
  ]);
  assert.deepEqual(plan1.skipped, []);

  // 旧应用壳缓存的全部条目都被选中 → 整缓存删除（每个缓存一条）。
  const plan2 = planStorageClear(new Set(["o1", "o2"]), entries);
  assert.deepEqual(plan2.cacheDrops, [{ entryIds: ["o1", "o2"], cacheName: oldAppCache }]);
  assert.deepEqual(plan2.cacheDeletes, []);

  // 旧应用壳缓存只选了一部分 → 逐条删除。
  const plan3 = planStorageClear(new Set(["o1"]), entries);
  assert.deepEqual(plan3.cacheDeletes.map((item) => item.entryId), ["o1"]);
  assert.deepEqual(plan3.cacheDrops, []);

  // 当前应用壳缓存不允许整缓存删除，只能逐条删除。
  const plan4 = planStorageClear(new Set(["cur1"]), entries);
  assert.deepEqual(plan4.cacheDeletes.map((item) => item.entryId), ["cur1"]);
  assert.deepEqual(plan4.cacheDrops, []);

  // 受保护缓存进入 skipped。
  const plan5 = planStorageClear(new Set(["p1"]), entries);
  assert.deepEqual(plan5.skipped, ["p1"]);
  assert.equal(plan5.cacheDeletes.length + plan5.cacheDrops.length, 0);
});

test("isDroppableWholeCache 与保护名单", () => {
  assert.equal(isDroppableWholeCache("team-chat-app-1.0.0"), true);
  assert.equal(isDroppableWholeCache(currentAppCacheName()), false);
  assert.equal(isDroppableWholeCache("team-chat-content-sess"), false);
  assert.equal(isProtectedStorage("bible-copywork-ink-v1"), true);
  assert.equal(isProtectedStorage("bible-copywork-exports-v1"), true);
  assert.equal(isProtectedStorage("team-chat-content-sess"), false);
  assert.equal(isProtectedIndexeddbStore("team-chat-voice-drafts", "draft"), true);
  assert.equal(isProtectedIndexeddbStore("team-chat-local-drafts", "pending-uploads"), true);
  assert.equal(isProtectedIndexeddbStore("team-chat-handwriting-drafts", "channel-drafts"), true);
  assert.equal(isProtectedIndexeddbStore("bible-copywork-drafts", "drafts"), true);
  assert.equal(isProtectedIndexeddbStore("team-chat-msgwin", "windows"), true);
  assert.equal(isProtectedIndexeddbStore("team-chat-local-drafts", "other-store"), false);
  assert.equal(isProtectedLocalStorageKey("team-chat-token"), true);
  assert.equal(isProtectedLocalStorageKey("team-chat-msgwin-42"), true);
  assert.equal(isProtectedLocalStorageKey("team-chat-mention-acknowledged-42"), true);
  assert.equal(isProtectedLocalStorageKey("team-chat-unknown"), false);
});

test("executeStorageClear 真正删除缓存并统计成功与失败", async () => {
  const fake = new FakeCacheStorage();
  await addCacheEntry(fake, "team-chat-content-a", "/api/files/1", { body: "aaa" });
  await addCacheEntry(fake, "team-chat-content-a", "/api/files/2", { body: "bbb" });
  await addCacheEntry(fake, "team-chat-app-0.9.0", "/assets/old.js", { body: "old" });
  const entries: StorageEntry[] = [
    cacheEntry({ id: "c1", url: "/api/files/1", cacheName: "team-chat-content-a", request: await (await fake.open("team-chat-content-a")).keys().then((keys) => keys[0]), bytes: 100 }),
    cacheEntry({ id: "c2", url: "/api/files/2", cacheName: "team-chat-content-a", request: await (await fake.open("team-chat-content-a")).keys().then((keys) => keys[1]), bytes: 200 }),
    cacheEntry({ id: "o1", url: "/assets/old.js", cacheName: "team-chat-app-0.9.0", request: await (await fake.open("team-chat-app-0.9.0")).keys().then((keys) => keys[0]), bytes: 300, type: "其他" }),
    messageEntry({ id: "m1", cacheKey: "1:chat", accountId: 7, bytes: 400 })
  ];

  const deletedMessages: Array<[number, string[]]> = [];
  const plan = planStorageClear(new Set(["c1", "o1", "m1"]), entries);
  const result = await executeStorageClear(plan, entries, {
    caches: () => fake as unknown as CacheStorage,
    deleteMessageEntries: async (accountId, cacheKeys) => {
      deletedMessages.push([accountId, cacheKeys]);
      return { removed: 1, failures: 0 };
    }
  });
  assert.deepEqual(deletedMessages, [[7, ["1:chat"]]]);
  assert.equal(result.removed, 3);
  assert.equal(result.failures, 0);
  assert.equal(result.freedBytes, 800);
  const contentCache = await fake.open("team-chat-content-a");
  assert.equal((await contentCache.keys()).length, 1); // /api/files/2 保留
  assert.equal(fake.deletedNames.includes("team-chat-app-0.9.0"), true); // 整缓存删除
});

test("executeStorageClear 对失败项计入 failures 且不中断", async () => {
  const fake = new FakeCacheStorage();
  const entries: StorageEntry[] = [
    cacheEntry({ id: "c1", url: "/api/files/1", cacheName: "team-chat-content-a", request: cacheRequest("/api/files/1"), bytes: 100 }),
    messageEntry({ id: "m1", cacheKey: "1:chat", accountId: 7, bytes: 400 }),
    messageEntry({ id: "m2", cacheKey: "2:prayers", accountId: 7, bytes: 500 })
  ];
  const plan = planStorageClear(new Set(["c1", "m1", "m2"]), entries);
  const result = await executeStorageClear(plan, entries, {
    caches: () => fake as unknown as CacheStorage, // 缓存为空 → delete 返回 false
    deleteMessageEntries: async () => ({ removed: 1, failures: 1 })
  });
  assert.equal(result.removed, 1);
  assert.equal(result.failures, 2); // cache miss 1 次 + 消息失败 1 次
  assert.equal(result.freedBytes, 400);

  const failing = await executeStorageClear(plan, entries, {
    caches: () => null,
    deleteMessageEntries: async () => {
      throw new Error("消息索引删除失败");
    }
  });
  assert.equal(failing.removed, 0);
  assert.equal(failing.failures, 3);
  assert.equal(failing.freedBytes, 0);
});
