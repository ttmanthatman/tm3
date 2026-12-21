<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from "vue";
import type { MessageDTO } from "@shared/types";
import { chainGroupRootIds } from "@shared/chainGroups";
import { api } from "../../api";
import { useChatStore } from "../../store";
import { escapeHtmlText } from "../messages/messageRendering";
import { renderWechatEmojiHtml } from "../messages/wechatEmojiHtml";
import { canEndChain, chainPayload, type ChainBibleBindings } from "./chain";
import ChainCard from "./ChainCard.vue";

const props = defineProps<{ message: MessageDTO; bible: ChainBibleBindings }>();
const emit = defineEmits<{ join: [message: MessageDTO, event: MouseEvent]; end: [message: MessageDTO] }>();
const store = useChatStore();
type Entry = { rootId: number; message: MessageDTO | null };
const entries = ref<Entry[]>([]);
const activeRootId = ref(0);
const error = ref("");
const active = computed(() => entries.value.find(entry => entry.rootId === activeRootId.value));
const rootIds = computed(() => chainGroupRootIds(props.message.payload));
let request: AbortController | undefined;

async function refresh() {
  request?.abort();
  const controller = new AbortController();
  request = controller;
  error.value = "";
  try {
    const result = await api<{ entries: Entry[] }>(`/api/chains/groups/${props.message.id}`, { signal: controller.signal });
    if (controller.signal.aborted) return;
    entries.value = result.entries;
    if (!active.value) activeRootId.value = entries.value.find(entry => entry.message)?.rootId ?? entries.value[0]?.rootId ?? 0;
  } catch (cause) {
    if (!controller.signal.aborted) error.value = cause instanceof Error ? cause.message : "无法加载接龙";
  }
}

function onMessage(message: MessageDTO) {
  if (message.channelId === props.message.channelId && message.type === "chain"
    && rootIds.value.includes(message.chainRootId || message.id)) void refresh();
}

function onRefresh(event: { channelId: number }) {
  if (event.channelId === props.message.channelId) void refresh();
}

watch(() => props.message.id, () => {
  entries.value = [];
  activeRootId.value = 0;
  void refresh();
}, { immediate: true });
watch(() => store.socket, (socket, _, onCleanup) => {
  if (!socket) return;
  socket.on("message:new", onMessage);
  socket.on("message:updated", onMessage);
  socket.on("messages:refresh", onRefresh);
  socket.on("session:ready", refresh);
  onCleanup(() => {
    socket.off("message:new", onMessage);
    socket.off("message:updated", onMessage);
    socket.off("messages:refresh", onRefresh);
    socket.off("session:ready", refresh);
  });
}, { immediate: true });
onBeforeUnmount(() => request?.abort());

function tabLabel(entry: Entry) {
  return entry.message ? chainPayload(entry.message).topic.split(/\r?\n/, 1)[0].trim() || "接龙" : "接龙已移除";
}

function moveTab(event: KeyboardEvent) {
  if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
  const list = event.currentTarget as HTMLElement;
  const buttons = Array.from(list.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
  const index = buttons.indexOf(event.target as HTMLButtonElement);
  if (index < 0) return;
  event.preventDefault();
  const next = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1
    : (index + (event.key === "ArrowRight" ? 1 : -1) + buttons.length) % buttons.length;
  activeRootId.value = entries.value[next].rootId;
  buttons[next].focus();
}
</script>

<template>
  <div class="chain-group">
    <div v-if="entries.length" class="chain-group-tabs" role="tablist" aria-label="接龙合集" @keydown="moveTab" @pointerdown.stop>
      <button
        v-for="entry in entries" :key="entry.rootId" :id="`chain-tab-${message.id}-${entry.rootId}`"
        type="button" role="tab" :aria-selected="entry.rootId === activeRootId"
        :tabindex="entry.rootId === activeRootId ? 0 : -1" :aria-controls="`chain-panel-${message.id}`"
        :title="tabLabel(entry)" @click.stop="activeRootId = entry.rootId"
      ><span class="chain-group-tab-label" v-html="renderWechatEmojiHtml(escapeHtmlText(tabLabel(entry)))"></span></button>
    </div>
    <p v-if="error" role="alert" class="chain-group-status">
      {{ error }} <button type="button" class="mini-btn secondary" @click.stop="refresh">重试</button>
    </p>
    <p v-else-if="!entries.length" class="chain-group-status" role="status">正在加载接龙…</p>
    <div v-if="active" :id="`chain-panel-${message.id}`" role="tabpanel"
      :aria-labelledby="`chain-tab-${message.id}-${active.rootId}`">
      <template v-if="active.message">
        <ChainCard
          :message="active.message" :bible="bible" :reference-scope="`chain-group-${message.id}-${active.rootId}`"
          @join="(chain, event) => emit('join', chain, event)"
        />
        <button v-if="canEndChain(active.message, store.account?.actorId, !!store.account?.isAdmin)"
          type="button" class="mini-btn secondary chain-group-end" @click.stop="emit('end', active.message)">
          终止接龙
        </button>
      </template>
      <p v-else class="chain-group-status">这条接龙已移除</p>
    </div>
  </div>
</template>

<style scoped>
.chain-group { width: min(420px, 70vw); max-width: 100%; min-width: 0; }
.chain-group-tabs {
  display: flex;
  gap: 5px;
  overflow-x: auto;
  overscroll-behavior-inline: contain;
  padding: 2px 2px 7px;
  margin-bottom: 7px;
  border-bottom: 1px solid color-mix(in srgb, currentColor 24%, transparent);
}
.chain-group-tabs button {
  flex: 0 0 auto;
  max-width: min(190px, 72%);
  min-height: 34px;
  overflow: hidden;
  padding: 4px 9px;
  border: 1px solid color-mix(in srgb, currentColor 24%, transparent);
  border-radius: 6px;
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 13px;
}
.chain-group-tab-label { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.chain-group-tabs button[aria-selected="true"] { background: var(--panel); color: var(--text); font-weight: 600; }
.chain-group-tabs button:focus-visible { outline: 2px solid currentColor; outline-offset: -2px; }
.chain-group-status { padding: 4px 0; font-size: 13px; }
.chain-group-end { margin-top: 6px; }
</style>
