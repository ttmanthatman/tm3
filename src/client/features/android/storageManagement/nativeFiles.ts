import type { StorageEntry, StorageClearResult } from "./storageInventory";

declare global {
  interface Window {
    changLiaoStorage?: (requestId: number, items: unknown[]) => void;
  }
}

let nextRequest = 0;
const pending = new Map<number, (items: unknown[]) => void>();

function request<T>(account: number, remove?: string[]) {
  return new Promise<T[]>((resolve, reject) => {
    if (!window.ChatHost) return reject(new Error("请更新 Android System WebView 后再管理文件"));
    const request = ++nextRequest;
    window.changLiaoStorage = (id, items) => pending.get(id)?.(items);
    const timeout = window.setTimeout(() => {
      pending.delete(request);
      reject(new Error("本机文件操作超时，请重试"));
    }, 10000);
    pending.set(request, items => {
      window.clearTimeout(timeout);
      pending.delete(request);
      resolve(items as T[]);
    });
    window.ChatHost.postMessage(JSON.stringify({ action: "storage", request, account, remove }));
  });
}

export function listNativeFiles(account: number) {
  return request<StorageEntry>(account);
}

export async function clearNativeFiles(account: number, entries: StorageEntry[]): Promise<StorageClearResult> {
  const targets = entries.filter(row => row.source === "native" && row.accountId === account);
  const removed = new Set<string>();
  for (let i = 0; i < targets.length; i += 100) {
    const ids = targets.slice(i, i + 100).map(row => row.id);
    for (const id of await request<string>(account, ids)) removed.add(id);
  }
  return {
    removed: removed.size,
    failures: targets.length - removed.size,
    freedBytes: targets.reduce((bytes, row) => bytes + (removed.has(row.id) ? row.bytes : 0), 0)
  };
}
