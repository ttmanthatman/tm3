<script setup lang="ts">
import { Sticker } from "lucide-vue-next";
import { computed, ref, watch } from "vue";
import { STICKER_ANIMATION_EXTENSION, type MessageStickerStatus } from "@shared/chatStickers";
import type { MessageDTO } from "@shared/types";
import { api } from "../../api";
import { mergeMessageUpdate } from "../../messageUpdates";
import { useChatStore } from "../../store";

const props = defineProps<{ message: MessageDTO }>();
const emit = defineEmits<{ saved: [] }>();
const store = useChatStore();
const status = ref<MessageStickerStatus>("unavailable");
const busy = ref(false);
const failure = ref("");

const url = computed(() => {
  const { id, channelId, type, fileName } = props.message;
  const channel = store.channels.find(channel => channel.id === channelId);
  if (!store.account || store.account.isGuest || id <= 0 || type !== "image" || !fileName
    || !STICKER_ANIMATION_EXTENSION.test(fileName) || channel?.kind !== "standard" || channel.isPrivate
    || channel.directKey) return "";
  return `/api/chat-stickers/from-message/${id}`;
});

watch(url, async (endpoint, _previous, onCleanup) => {
  status.value = "unavailable";
  failure.value = "";
  if (!endpoint) return;
  const controller = new AbortController();
  onCleanup(() => controller.abort());
  try {
    const result = await api<{ status: MessageStickerStatus }>(endpoint, { signal: controller.signal });
    if (!controller.signal.aborted) status.value = result.status;
  } catch (error) {
    if (!controller.signal.aborted) failure.value = error instanceof Error ? error.message : "无法检查表情收藏";
  }
}, { immediate: true });

async function save() {
  if (!url.value || busy.value || status.value !== "available") return;
  const accountId = store.account?.id;
  busy.value = true;
  failure.value = "";
  try {
    const { message } = await api<{ message: MessageDTO }>(url.value, { method: "PUT" });
    if (store.account?.id !== accountId) return;
    const existing = store.messages.find(row => row.id === message.id);
    if (existing && store.currentChannelId === message.channelId && existing.type === "image") {
      store.replaceMessage(mergeMessageUpdate(existing, message));
    }
    emit("saved");
  } catch (error) {
    failure.value = error instanceof Error ? error.message : "收藏表情失败";
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <button v-if="status !== 'unavailable'" type="button" :disabled="busy || status === 'saved'"
    title="收藏后所有成员均可使用" @click="save">
    <Sticker :size="15" aria-hidden="true" />
    {{ status === "saved" ? "已收藏到表情包" : busy ? "正在收藏…" : "收藏到表情包" }}
  </button>
  <p v-if="failure" class="sticker-action-error" role="alert">{{ failure }}</p>
</template>

<style scoped>
.sticker-action-error { margin: 2px 8px; max-width: 190px; color: var(--danger, #b33); font-size: 12px; }
button:disabled { opacity: .6; cursor: default; }
</style>
