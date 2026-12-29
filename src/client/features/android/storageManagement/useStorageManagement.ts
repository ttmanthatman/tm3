import { clearNativeFiles, listNativeFiles } from "./nativeFiles";
import { computed, reactive, ref } from "vue";
import { isChangLiaoShell } from "../../../nativeShell.js";
import {
  collectMessageEntries,
  executeStorageClear,
  filterStorageEntries,
  planStorageClear,
  STORAGE_ENTRY_TYPES,
  summarizeStorage,
  type StorageClearResult,
  type StorageEntry,
  type StorageEntryType,
  type StorageFilters,
  type StorageSummary
} from "./storageInventory.js";

export type StorageManagementOptions = {
  /** 当前账号 id（getter 保持响应式；0 / 未登录 = 面板完全惰性）。 */
  accountId: () => number;
  /** 频道列表（getter），用于频道过滤展示。 */
  channels: () => Array<{ id: number; name: string }>;
  /** 注入壳检测（测试用）；默认 isChangLiaoShell。 */
  isShell?: () => boolean;
  /** 注入清单采集（测试用）；默认读取畅聊吧原生文件清单 + 消息窗口 IndexedDB 副本。 */
  collector?: (accountId: number) => Promise<StorageEntry[]>;
  /** 注入清理执行（测试用）；默认 executeStorageClear（真实删除消息窗口副本；原生文件由 clearNativeFiles 删除）。 */
  clearExecutor?: (plan: ReturnType<typeof planStorageClear>, entries: StorageEntry[]) => Promise<StorageClearResult>;
};

export type StorageClearSummary = { removed: number; bytes: number; failures: number };

async function defaultCollector(accountId: number): Promise<StorageEntry[]> {
  // Do not enumerate browser-wide caches. They may refer to a different login.
  const [files, messages] = await Promise.all([listNativeFiles(accountId), collectMessageEntries(accountId)]);
  return [...files, ...messages];
}

/**
 * 存储管理面板的状态机。非畅聊吧壳（isChangLiaoShell() = false）或未登录（accountId = 0）时完全惰性：
 * 不读取任何存储、不发任何 API、entries 恒为空 —— 网页端零开销。
 */
export function useStorageManagement(options: StorageManagementOptions) {
  const inventoryBusy = ref(false);
  const clearingBusy = ref(false);
  const error = ref("");
  const entries = ref<StorageEntry[]>([]);
  const filters = reactive<StorageFilters>({ channelId: undefined, types: undefined, size: "all", date: "all" });
  const selectedIds = ref(new Set<string>());

  const canManage = computed(() => (options.isShell ?? isChangLiaoShell)() && options.accountId() > 0);
  const filteredEntries = computed(() => (canManage.value ? filterStorageEntries(entries.value, filters) : []));
  const summary = computed<StorageSummary>(() => summarizeStorage(entries.value));
  const selectedEntries = computed(() => entries.value.filter((entry) => selectedIds.value.has(entry.id)));
  const selectedCount = computed(() => selectedEntries.value.length);
  const selectedBytes = computed(() => selectedEntries.value.reduce((total, entry) => total + entry.bytes, 0));

  function channelName(channelId?: number): string {
    if (!channelId) return "全部频道";
    const channel = options.channels().find((candidate) => candidate.id === channelId);
    return channel?.name || `频道 ${channelId}`;
  }

  function isSelected(entryId: string): boolean {
    return selectedIds.value.has(entryId);
  }

  function toggle(entryId: string): void {
    const next = new Set(selectedIds.value);
    if (next.has(entryId)) next.delete(entryId);
    else next.add(entryId);
    selectedIds.value = next;
  }

  function selectAllVisible(): void {
    const next = new Set(selectedIds.value);
    for (const entry of filteredEntries.value) next.add(entry.id);
    selectedIds.value = next;
  }

  function clearSelection(): void {
    selectedIds.value = new Set();
  }

  function toggleType(type: StorageEntryType): void {
    const current = filters.types ?? [...STORAGE_ENTRY_TYPES];
    const next = current.includes(type) ? current.filter((candidate) => candidate !== type) : [...current, type];
    filters.types = next.length === STORAGE_ENTRY_TYPES.length ? undefined : next;
  }

  function isTypeActive(type: StorageEntryType): boolean {
    return (filters.types ?? [...STORAGE_ENTRY_TYPES]).includes(type);
  }

  async function refresh(): Promise<void> {
    error.value = "";
    if (!canManage.value) {
      entries.value = [];
      selectedIds.value = new Set();
      return;
    }
    inventoryBusy.value = true;
    try {
      const account = options.accountId();
      const collected = await (options.collector ?? defaultCollector)(account);
      if (account !== options.accountId()) return;
      entries.value = collected;
      const alive = new Set(collected.map((entry) => entry.id));
      selectedIds.value = new Set([...selectedIds.value].filter((entryId) => alive.has(entryId)));
    } catch {
      error.value = "无法读取本机存储，请稍后重试。";
      entries.value = [];
    } finally {
      inventoryBusy.value = false;
    }
  }

  /** 清理选中项：真实删除 CacheStorage 条目 / 旧版应用壳缓存 / 消息窗口副本，完成后重新读取清单。 */
  async function clearSelected(): Promise<StorageClearSummary> {
    if (!canManage.value || clearingBusy.value || inventoryBusy.value) return { removed: 0, bytes: 0, failures: 0 };
    const account = options.accountId();
    const scoped = entries.value.filter(row => row.accountId === account);
    const files = scoped.filter(row => row.source === "native" && selectedIds.value.has(row.id));
    const plan = planStorageClear(selectedIds.value, scoped);
    if (!files.length && !plan.cacheDeletes.length && !plan.cacheDrops.length && !plan.messageDeletes.length) return { removed: 0, bytes: 0, failures: 0 };
    clearingBusy.value = true;
    error.value = "";
    try {
      const result = options.clearExecutor ? await options.clearExecutor(plan, entries.value) : await executeStorageClear(plan, entries.value);
      const deleted = await clearNativeFiles(account, files);
      result.removed += deleted.removed;
      result.failures += deleted.failures;
      result.freedBytes += deleted.freedBytes;
      await refresh();
      if (result.failures > 0) error.value = `有 ${result.failures} 项未能清理，其余已完成。`;
      else if (result.removed === 0) error.value = "没有可清理的内容。";
      return { removed: result.removed, bytes: result.freedBytes, failures: result.failures };
    } catch {
      error.value = "清理失败，请稍后重试。";
      return { removed: 0, bytes: 0, failures: 0 };
    } finally {
      clearingBusy.value = false;
    }
  }

  return {
    canManage,
    inventoryBusy,
    clearingBusy,
    error,
    entries,
    filters,
    filteredEntries,
    summary,
    selectedIds,
    selectedCount,
    selectedBytes,
    channelName,
    isSelected,
    toggle,
    selectAllVisible,
    clearSelection,
    toggleType,
    isTypeActive,
    refresh,
    clearSelected
  };
}
