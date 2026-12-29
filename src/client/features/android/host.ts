import { onMounted, onBeforeUnmount, watch, type Ref } from "vue";
import type { useChatStore } from "../../store";
import { getToken } from "../../api";

export const androidShell = typeof navigator !== "undefined" && navigator.userAgent.includes("ChangLiao/");

declare global {
  interface Window {
    ChatHost?: { postMessage: (json: string) => void };
    changLiaoOpen?: (account: number, channel: number, message: number) => void;
  }
}

export function nativeAction(action: "settings" | "ready" | "identity" | "storage" | "download" | "play" | "stopPlayer", values: Record<string, string | number> = {}) {
  if (!androidShell) return;
  // Older WebViews can still open the native menu via a user-initiated navigation.
  if (action === "settings" && !window.ChatHost) {
    window.location.assign("changliao://settings");
    return;
  }
  window.ChatHost?.postMessage(JSON.stringify({ action, ...values }));
}

export function useAndroidHost(store: ReturnType<typeof useChatStore>, input: Ref<string>, jump: (channel: number, id: number) => Promise<void>) {
  if (!androidShell) return;
  const storageWarning = () => alert("设备存储空间不足，请在设置中清理本机缓存。草稿和聊天记录仍保留在原位置。");
  onBeforeUnmount(() => window.removeEventListener("changliao-low-storage", storageWarning));
  onMounted(() => {
    window.addEventListener("changliao-low-storage", storageWarning, { once: true });
    window.changLiaoOpen = (account, channel, message) => {
      if (account === store.account?.id) void store.whenChannelsReady().then(() => {
        if (account === store.account?.id && store.channels.some(row => row.id === channel)) return jump(channel, message);
      });
    };
    nativeAction("ready");
  });
  const draftKey = () => store.account?.id && store.currentChannelId ? "changliao-draft-" + store.account.id + "-" + store.currentChannelId : "";
  watch(draftKey, key => {
    input.value = key ? localStorage.getItem(key) || "" : "";
  }, { immediate: true, flush: "sync" });
  watch(input, value => {
    const key = draftKey();
    if (!key) return;
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  }, { flush: "sync" });
  watch(() => [store.account?.id, store.currentChannelId], () => {
    nativeAction("identity", { account: store.account?.id || 0, channel: store.currentChannelId || 0, token: getToken() });
  }, { flush: "post", immediate: true });
}
