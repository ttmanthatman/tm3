import { computed, onBeforeUnmount, ref, watch } from "vue";
import type { VersionDTO } from "@shared/types";
import { api } from "../../api";
import { isChangLiaoShell } from "../../nativeShell";

type BuildVersion = Pick<VersionDTO, "version" | "commit">;

function compareVersions(a: string, b: string) {
  const left = a.split(".").map(part => Number(part.replace(/\D.*/, "")) || 0);
  const right = b.split(".").map(part => Number(part.replace(/\D.*/, "")) || 0);
  for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
    const difference = (left[index] || 0) - (right[index] || 0);
    if (difference) return difference;
  }
  return 0;
}

function validCommit(commit?: string | null) {
  return typeof commit === "string" && /^[0-9a-f]{40}$/i.test(commit) ? commit.toLowerCase() : null;
}

export function clientVersionUpdate(client: BuildVersion, server: BuildVersion) {
  const currentCommit = validCommit(client.commit);
  const serverCommit = validCommit(server.commit);
  const id = [client.version, currentCommit, server.version, serverCommit].join(":");
  if (compareVersions(server.version, client.version) > 0) {
    return { id, message: `服务器已更新到 v${server.version}，当前是 v${client.version}` };
  }
  if (!serverCommit || !currentCommit || currentCommit === serverCommit) return null;
  return { id, message: `服务器构建为 ${serverCommit.slice(0, 7)}，当前是 ${currentCommit.slice(0, 7)}` };
}

async function clearAppCaches() {
  if ("serviceWorker" in navigator) {
    const registrations = await navigator.serviceWorker.getRegistrations();
    await Promise.all(registrations.map(registration => registration.update().catch(() => undefined)));
  }
  if ("caches" in window) {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith("team-chat-app-")).map(key => caches.delete(key)));
  }
}

export function useClientVersion(client: BuildVersion, hasDraft: () => boolean) {
  const serverVersion = ref<VersionDTO | null>(null);
  const reloading = ref(false);
  const update = computed(() => serverVersion.value ? clientVersionUpdate(client, serverVersion.value) : null);
  // A reload inside the same Android WebView would re-open the old bundle.
  // Only the native downloader can report when a complete replacement is on disk.
  const native = isChangLiaoShell();
  const staged = ref("");
  if (native) {
    const changed = (event: Event) => { staged.value = (event as CustomEvent<string>).detail; };
    window.addEventListener("changliao-web-update", changed);
    onBeforeUnmount(() => window.removeEventListener("changliao-web-update", changed));
  }
  const staleVersionMessage = computed(() => {
    if (native) return staged.value ? `聊天室页面 v${staged.value} 已保存，下次启动自动使用` : "";
    return reloading.value ? "正在刷新到最新版本…" : update.value?.message || "";
  });

  async function checkServerVersion() {
    const version = await api<VersionDTO>("/api/version").catch(() => null);
    if (version) serverVersion.value = version;
  }

  async function reload(automatic: boolean) {
    if (native) {
      if (!automatic && staged.value) window.location.assign("changliao://apply-update");
      return;
    }
    if (reloading.value || (automatic && hasDraft())) return;
    if (update.value) {
      const attempt = `team-chat-version-reload:${update.value.id}`;
      try {
        if (automatic && window.sessionStorage.getItem(attempt)) return;
        window.sessionStorage.setItem(attempt, "1");
      } catch {
        // A manual refresh still works when per-tab storage is unavailable.
        if (automatic) return;
      }
    }
    reloading.value = true;
    await clearAppCaches().catch(() => undefined);
    window.location.reload();
  }

  watch([() => update.value?.id, hasDraft], ([target, draft], _, onCleanup) => {
    if (native || !target || draft) return;
    const timer = window.setTimeout(() => void reload(true), 1200);
    onCleanup(() => window.clearTimeout(timer));
  });

  return { serverVersion, staleVersionMessage, checkServerVersion, reloadToLatestVersion: () => reload(false) };
}
