import assert from "node:assert/strict";
import test from "node:test";
import { useStorageManagement } from "./useStorageManagement";
import type { StorageEntry } from "./storageInventory";

function entry(id: string, overrides: Partial<StorageEntry> = {}): StorageEntry {
  return {
    id,
    source: "indexeddb",
    type: "消息",
    name: id,
    bytes: 100,
    date: 1_700_000_000_000,
    cacheKey: id,
    accountId: 7,
    channelKnown: true,
    channelId: 1,
    ...overrides
  };
}

const baseOptions = {
  accountId: () => 7,
  channels: () => [
    { id: 1, name: "公告" },
    { id: 2, name: "闲聊" }
  ],
  isShell: () => true
};

test("网页端（非壳）完全惰性：不采集、不清理、清单为空", async () => {
  let collected = 0;
  const storage = useStorageManagement({
    ...baseOptions,
    isShell: () => false,
    collector: async () => {
      collected += 1;
      return [entry("1:chat")];
    },
    clearExecutor: async () => {
      throw new Error("网页端绝不应触发清理");
    }
  });
  assert.equal(storage.canManage.value, false);
  await storage.refresh();
  assert.equal(collected, 0);
  assert.equal(storage.entries.value.length, 0);
  const cleared = await storage.clearSelected();
  assert.deepEqual(cleared, { removed: 0, bytes: 0, failures: 0 });
});

test("accountId 为 0（未登录/游客）时同样惰性", async () => {
  let collected = 0;
  const storage = useStorageManagement({
    ...baseOptions,
    accountId: () => 0,
    collector: async () => {
      collected += 1;
      return [];
    }
  });
  assert.equal(storage.canManage.value, false);
  await storage.refresh();
  assert.equal(collected, 0);
});

test("壳内：refresh 填充清单、过滤与选择、清理后刷新并裁剪选中项", async () => {
  let collected = 0;
  const cleared: Array<Set<string>> = [];
  const storage = useStorageManagement({
    ...baseOptions,
    collector: async () => {
      collected += 1;
      return [
        entry("1:chat", { channelId: 1, bytes: 200 }),
        entry("2:prayers", { cacheKey: "2:prayers", id: "msgwin::2:prayers", channelId: 2, bytes: 300, type: "消息" }),
        entry("native-file", { id: "file-1", source: "native", accountId: 7, bytes: 500, type: "文件", channelKnown: false })
      ];
    },
    clearExecutor: async (_plan, entries) => {
      cleared.push(new Set(_plan.messageDeletes.flatMap((group) => group.entryIds)));
      return { removed: 1, failures: 0, freedBytes: entries.find((row) => row.id === "1:chat")?.bytes ?? 0 };
    }
  });
  assert.equal(storage.canManage.value, true);
  await storage.refresh();
  assert.equal(collected, 1);
  assert.equal(storage.entries.value.length, 3);
  assert.equal(storage.summary.value.totalBytes, 1000);
  assert.equal(storage.summary.value.byType.length > 0, true);

  // 频道过滤只作用于消息条目。
  storage.filters.channelId = 2;
  assert.deepEqual(storage.filteredEntries.value.map((row) => row.id), ["msgwin::2:prayers"]);
  storage.filters.channelId = undefined;
  assert.equal(storage.filteredEntries.value.length, 3);
  assert.equal(storage.channelName(1), "公告");
  assert.equal(storage.channelName(99), "频道 99");

  // 类型 chip 开关：全开 → filters.types 为 undefined；关到只剩部分 → 明确列表。
  storage.toggleType("消息");
  assert.equal(storage.isTypeActive("消息"), false);
  storage.toggleType("消息");
  assert.equal(storage.isTypeActive("消息"), true);

  // 选择 + 清理：只选两条消息条目（原生文件条目走 clearNativeFiles 的桥，测试环境不触发它）。
  storage.toggle("1:chat");
  storage.selectAllVisible();
  assert.equal(storage.selectedCount.value, 3);
  assert.equal(storage.selectedBytes.value, 1000);
  storage.toggle("file-1"); // 取消原生文件条目
  assert.equal(storage.selectedCount.value, 2);
  assert.equal(storage.selectedBytes.value, 500);
  const clearedSummary = await storage.clearSelected();
  assert.deepEqual(clearedSummary, { removed: 1, bytes: 200, failures: 0 });
  assert.equal(cleared.length, 1);
  assert.deepEqual([...cleared[0]].sort(), ["1:chat", "msgwin::2:prayers"]);
  assert.equal(collected, 2); // 清理后自动刷新
  assert.equal(storage.error.value, "");
});

test("采集失败时给出中文错误提示且清单清空", async () => {
  const storage = useStorageManagement({
    ...baseOptions,
    collector: async () => {
      throw new Error("boom");
    }
  });
  await storage.refresh();
  assert.equal(storage.error.value, "无法读取本机存储，请稍后重试。");
  assert.equal(storage.entries.value.length, 0);
});

test("清理执行失败时返回零值并提示，busy 状态被复位", async () => {
  const storage = useStorageManagement({
    ...baseOptions,
    collector: async () => [entry("1:chat")],
    clearExecutor: async () => {
      throw new Error("boom");
    }
  });
  await storage.refresh();
  storage.toggle("1:chat");
  const cleared = await storage.clearSelected();
  assert.deepEqual(cleared, { removed: 0, bytes: 0, failures: 0 });
  assert.equal(storage.error.value, "清理失败，请稍后重试。");
  assert.equal(storage.clearingBusy.value, false);
});
