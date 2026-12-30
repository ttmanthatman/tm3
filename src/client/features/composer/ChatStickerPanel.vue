<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { ChevronLeft, ChevronRight, EyeOff, Plus, Trash2 } from "lucide-vue-next";
import { MAX_CHAT_STICKER_BYTES, type ChatSticker, type SharedChatSticker } from "@shared/chatStickers";
import { api, authHeaders } from "../../api";
import { useChatStore } from "../../store";

const store = useChatStore();
const emit = defineEmits<{ send: [file: File] }>();
const collectionUrl = "/api/chat-stickers";
const pageSize = 12;
const stickers = ref<ChatSticker[]>([]);
const sharedStickers = ref<SharedChatSticker[]>([]);
const previews = ref<Record<string, { url: string; blob: Blob }>>({});
const page = ref(0);
const collection = computed(() => [...stickers.value, ...sharedStickers.value]
  .sort((left, right) => (right.savedAt ?? 0) - (left.savedAt ?? 0)));
const pageCount = computed(() => Math.max(1, Math.ceil(collection.value.length / pageSize)));
const visibleStickers = computed(() => collection.value.slice(page.value * pageSize, (page.value + 1) * pageSize));
const fileInput = ref<HTMLInputElement | null>(null);
const loading = ref(false);
const busy = ref(false);
const managing = ref(false);
const failure = ref("");
const sharedFailure = ref("");
const previewFailure = ref(false);
const lifecycle = new AbortController();
let sharedRequest: AbortController | undefined;
const stickerUrl = (sticker: ChatSticker) => `${collectionUrl}/${encodeURIComponent(sticker.id)}`;

async function load() {
  loading.value = true;
  failure.value = "";
  try {
    stickers.value = (await api<{ stickers: ChatSticker[] }>(collectionUrl, { signal: lifecycle.signal })).stickers;
  } catch (error) {
    if (!lifecycle.signal.aborted) failure.value = error instanceof Error ? error.message : "无法加载自定义表情";
  } finally {
    loading.value = false;
  }
}

async function refreshShared() {
  sharedRequest?.abort();
  const controller = new AbortController();
  sharedRequest = controller;
  try {
    const result = await api<{ stickers: SharedChatSticker[] }>(`${collectionUrl}/shared`, { signal: controller.signal });
    if (controller.signal.aborted) return;
    sharedStickers.value = result.stickers;
    sharedFailure.value = "";
  } catch (error) {
    if (!controller.signal.aborted) sharedFailure.value = error instanceof Error ? error.message : "无法加载共享表情";
  }
}

watch(() => store.socket, (socket, _, onCleanup) => {
  if (!socket) return;
  socket.on("chat-stickers:updated", refreshShared);
  socket.on("channel:updated", refreshShared);
  socket.on("connect", refreshShared);
  onCleanup(() => {
    socket.off("chat-stickers:updated", refreshShared);
    socket.off("channel:updated", refreshShared);
    socket.off("connect", refreshShared);
  });
}, { immediate: true });

watch(pageCount, count => { page.value = Math.min(page.value, count - 1); });

watch(visibleStickers, (entries, _, onCleanup) => {
  const controller = new AbortController();
  const activePreviews: Record<string, { url: string; blob: Blob }> = {};
  previews.value = activePreviews;
  previewFailure.value = false;
  onCleanup(() => {
    controller.abort();
    for (const item of Object.values(activePreviews)) URL.revokeObjectURL(item.url);
  });
  for (const sticker of entries) {
    const contentUrl = "sourceMessageId" in sticker
      ? `/api/files/${sticker.sourceMessageId}`
      : `${stickerUrl(sticker)}/content`;
    void fetch(contentUrl, { headers: authHeaders(), signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error("无法读取表情");
        const blob = await response.blob();
        if (controller.signal.aborted) return;
        activePreviews[sticker.id] = { url: URL.createObjectURL(blob), blob };
        previews.value = { ...activePreviews };
      })
      .catch(() => { if (!controller.signal.aborted) previewFailure.value = true; });
  }
});

async function add(event: Event) {
  const input = event.target as HTMLInputElement;
  const files = Array.from(input.files ?? []);
  input.value = "";
  if (!files.length || busy.value) return;
  busy.value = true;
  failure.value = "";
  const errors: string[] = [];
  const added: ChatSticker[] = [];
  try {
    for (const file of files) {
      if (lifecycle.signal.aborted) return;
      try {
        if (file.size > MAX_CHAT_STICKER_BYTES) throw new Error("单个表情最大 4 MB");
        const body = new FormData();
        body.append("file", file);
        const { sticker } = await api<{ sticker: ChatSticker }>(collectionUrl, { method: "POST", body, signal: lifecycle.signal });
        added.unshift(sticker);
      } catch (error) {
        errors.push(`${file.name}：${error instanceof Error ? error.message : "上传失败"}`);
      }
    }
    if (added.length) {
      stickers.value = [...added, ...stickers.value];
      page.value = 0;
    }
    failure.value = errors.join("\n");
  } finally {
    busy.value = false;
  }
}

async function remove(sticker: ChatSticker | SharedChatSticker) {
  if (busy.value) return;
  busy.value = true;
  failure.value = "";
  try {
    if ("sourceMessageId" in sticker) {
      await api(collectionUrl + "/from-message/" + sticker.sourceMessageId, { method: "DELETE", signal: lifecycle.signal });
      sharedStickers.value = sharedStickers.value.filter(item => item.id !== sticker.id);
      void refreshShared();
    } else {
      await api(stickerUrl(sticker), { method: "DELETE", signal: lifecycle.signal });
      stickers.value = stickers.value.filter(item => item.id !== sticker.id);
    }
    if (!collection.value.length) managing.value = false;
  } catch (error) {
    if (!lifecycle.signal.aborted) failure.value = error instanceof Error ? error.message : "无法移除表情";
  } finally {
    busy.value = false;
  }
}

function send(sticker: ChatSticker) {
  const blob = previews.value[sticker.id]?.blob;
  if (blob && !busy.value) emit("send", new File([blob], sticker.fileName, { type: blob.type }));
}

onMounted(() => {
  void load();
  void refreshShared();
});
onUnmounted(() => {
  lifecycle.abort();
  sharedRequest?.abort();
});
</script>

<template>
  <div v-if="collection.length || busy" class="chat-sticker-actions">
    <span v-if="busy && !managing" role="status">正在保存…</span>
    <button v-if="collection.length" type="button" :disabled="busy" :aria-pressed="managing" @click="managing = !managing">
      {{ managing ? "完成" : "管理" }}
    </button>
  </div>
  <input ref="fileInput" type="file" accept=".gif,.png,.apng,.jpg,.jpeg,.webp" multiple hidden aria-label="选择表情图片" @change="add" />

  <div class="chat-sticker-scroll">
    <p v-if="loading" role="status">正在加载表情…</p>
    <p v-if="failure || sharedFailure || previewFailure" class="chat-sticker-error" role="alert">{{ failure || sharedFailure || "部分表情预览无法加载" }}</p>
    <div v-if="!loading" class="chat-sticker-grid">
      <button
        v-for="sticker in visibleStickers" :key="sticker.id" type="button"
        :aria-label="`${managing ? ('sourceMessageId' in sticker ? '隐藏共享表情' : '移除') : '发送'} ${sticker.name}`"
        :title="'sourceMessageId' in sticker ? `${managing ? '仅从我的列表隐藏' : '共享表情'} · ${sticker.name}` : sticker.name"
        :disabled="busy || (!managing && !previews[sticker.id])"
        @click="managing ? remove(sticker) : send(sticker)"
      >
        <img v-if="previews[sticker.id]" :src="previews[sticker.id].url" alt="" draggable="false" />
        <span v-else class="chat-sticker-label">{{ sticker.name }}</span>
        <component v-if="managing" :is="'sourceMessageId' in sticker ? EyeOff : Trash2"
          class="chat-sticker-remove" :size="16" aria-hidden="true" />
      </button>
      <button v-if="!managing" type="button" class="chat-sticker-add" aria-label="上传表情"
        title="上传表情" :disabled="busy" @click="fileInput?.click()">
        <Plus :size="24" aria-hidden="true" />
      </button>
    </div>
  </div>
  <div v-if="pageCount > 1" class="chat-sticker-pages">
    <button type="button" :disabled="page === 0" aria-label="上一页表情" @click="page -= 1"><ChevronLeft :size="18" /></button>
    <span>{{ page + 1 }} / {{ pageCount }}</span>
    <button type="button" :disabled="page + 1 === pageCount" aria-label="下一页表情" @click="page += 1"><ChevronRight :size="18" /></button>
  </div>
</template>

<style scoped>
.chat-sticker-actions, .chat-sticker-pages { display: flex; align-items: center; gap: 8px; flex-shrink: 0; }
.chat-sticker-actions { justify-content: flex-end; }
.chat-sticker-actions span { margin-right: auto; font-size: 13px; }
.chat-sticker-pages { justify-content: center; }
.chat-sticker-actions button, .chat-sticker-pages button {
  display: inline-flex; align-items: center; justify-content: center; gap: 4px;
  min-height: 36px; min-width: 36px; padding: 4px 8px; border: 1px solid var(--line);
  border-radius: 8px; background: transparent; color: inherit; font: inherit;
}
.chat-sticker-actions button:disabled, .chat-sticker-pages button:disabled { opacity: .55; }
.chat-sticker-scroll { min-height: 0; overflow: auto; overscroll-behavior: contain; }
.chat-sticker-scroll p { margin: 8px 0; font-size: 13px; white-space: pre-line; overflow-wrap: anywhere; }
.chat-sticker-error { color: var(--danger, #b33); }
.chat-sticker-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 4px; margin-top: 6px; }
.chat-sticker-grid button {
  position: relative; box-sizing: border-box; display: grid; place-items: center; min-width: 0; aspect-ratio: 1; padding: 4px;
  border: 0; border-radius: 6px; background: transparent;
}
.chat-sticker-grid button:hover { background: color-mix(in srgb, var(--accent) 12%, var(--panel)); }
.chat-sticker-grid button:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
.chat-sticker-grid .chat-sticker-add { padding: 0; border: 1px dashed var(--line); color: inherit; line-height: 0; }
.chat-sticker-add svg { display: block; }
.chat-sticker-add:disabled { opacity: .55; }
.chat-sticker-grid img { width: 100%; height: 100%; max-height: 76px; object-fit: contain; }
.chat-sticker-label { overflow-wrap: anywhere; font-size: 12px; }
.chat-sticker-remove {
  position: absolute; right: 3px; top: 3px; box-sizing: content-box; padding: 4px;
  border-radius: 6px; background: var(--panel); color: var(--danger, #b33);
}
</style>
