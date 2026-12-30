<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from "vue";
import { CalendarRange, ChevronRight, FileText, Images, Link, Lock, MessageCircle, Music2, Search, Star, X } from "lucide-vue-next";
import type { MessageSearchCategory } from "@shared/messageSearch";
import type { MessageSearchCursorDTO, MessageSearchPageDTO, MessageSearchResultDTO } from "@shared/types";
import AppModal from "../../components/ui/AppModal.vue";
import { api, getToken } from "../../api";
import { useChatStore } from "../../store";
import { compactBytes } from "../../time";
import { plainTextFromHtml } from "../messages/messageRendering";
import {
  highlightMessageSearchText,
  messageSearchDateRange,
  messageSearchPageUrl,
  messageSearchSnippet,
  normalizeMessageSearchQuery,
  type MessageSearchFilters
} from "./messageSearch";

const emit = defineEmits<{
  close: [];
  jump: [result: MessageSearchResultDTO];
  channel: [channelId: number];
}>();

const store = useChatStore();
const categories = [
  { id: "media", label: "视频和图片", icon: Images },
  { id: "files", label: "文件", icon: FileText },
  { id: "links", label: "链接", icon: Link },
  { id: "music", label: "音乐", icon: Music2 },
  { id: "favorites", label: "收藏", icon: Star },
  { id: "channels", label: "频道", icon: MessageCircle }
] as const;
const dateOpen = ref(false);
const firstDay = ref("");
const lastDay = ref("");
const category = ref<MessageSearchCategory | "channels">("all");
const query = ref("");
const searchedQuery = ref("");
const searched = ref(false);
const results = ref<MessageSearchResultDTO[]>([]);
const nextCursor = ref<MessageSearchCursorDTO | null>(null);
const loading = ref(false);
const loadingMore = ref(false);
const error = ref("");
const minimized = ref(false);
let filters: MessageSearchFilters = {};
let activeController: AbortController | null = null;

const matchingChannels = computed(() => {
  const keyword = normalizeMessageSearchQuery(query.value).toLocaleLowerCase();
  return store.channels.filter(channel => channel.kind !== "aiLounge"
    && (channel.kind !== "reception" || !channel.receptionExpiresAt || Date.parse(channel.receptionExpiresAt) > Date.now())
    && [channel.name, channel.description].some(text => text.toLocaleLowerCase().includes(keyword)));
});
const channelNames = computed(() => new Map(store.channels.map(channel => [channel.id, channel.name])));
const visibleResults = computed(() => results.value.map((result) => {
  const label = result.type === "image" ? "图片" : result.type === "music_playlist" ? "歌单" : "消息";
  const text = result.fileName || plainTextFromHtml(result.content) || label;
  const snippet = messageSearchSnippet(text, searchedQuery.value);
  const channel = channelNames.value.get(result.channelId) || result.channelName;
  return { result, snippet, channel, segments: highlightMessageSearchText(snippet.text, searchedQuery.value) };
}));

const dateFormatter = new Intl.DateTimeFormat("zh-CN", { dateStyle: "medium", timeStyle: "short" });
const formatTime = (value: string) => dateFormatter.format(new Date(value));
const imageThumb = (id: number) => "/api/files/" + id + "?thumb=1&token=" + encodeURIComponent(getToken());

async function loadPage(cursor: MessageSearchCursorDTO | null) {
  activeController?.abort();
  const controller = new AbortController();
  activeController = controller;
  loadingMore.value = !!cursor;
  loading.value = !cursor;
  error.value = "";
  try {
    const response = await api<MessageSearchPageDTO>(
      messageSearchPageUrl(searchedQuery.value, cursor, filters),
      { signal: controller.signal }
    );
    if (controller.signal.aborted) return;
    results.value = cursor ? [...results.value, ...response.results] : response.results;
    nextCursor.value = response.nextCursor;
  } catch (cause) {
    if (controller.signal.aborted) return;
    error.value = cause instanceof Error ? cause.message : "查找失败，请重试";
  } finally {
    if (activeController === controller) {
      loading.value = false;
      loadingMore.value = false;
      activeController = null;
    }
  }
}

function search() {
  activeController?.abort();
  activeController = null;
  loading.value = false;
  loadingMore.value = false;
  error.value = "";
  results.value = [];
  nextCursor.value = null;
  searched.value = false;
  query.value = normalizeMessageSearchQuery(query.value);
  searchedQuery.value = query.value;
  if (category.value === "channels") return;

  try {
    filters = { category: category.value, ...messageSearchDateRange(firstDay.value, lastDay.value) };
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "请选择有效日期";
    return;
  }
  if (!searchedQuery.value && category.value === "all" && !filters.from && !filters.until) return;
  searched.value = true;
  void loadPage(null);
}

function selectCategory(value: MessageSearchCategory | "channels") {
  category.value = category.value === value ? "all" : value;
  search();
}

function toggleDate() {
  if (category.value === "channels") {
    category.value = "all";
    dateOpen.value = true;
    search();
    return;
  }
  dateOpen.value = !dateOpen.value;
  if (dateOpen.value) return;
  firstDay.value = "";
  lastDay.value = "";
  search();
}

function jumpToResult(result: MessageSearchResultDTO) {
  minimized.value = true;
  emit("jump", result);
}

function openChannel(channelId: number) {
  emit("close");
  emit("channel", channelId);
}

onBeforeUnmount(() => activeController?.abort());
</script>

<template>
  <AppModal
    v-if="!minimized"
    :open="true"
    size="medium"
    title="查找"
    close-label="关闭查找"
    content-class="message-search-modal"
    @close="emit('close')"
  >
    <form class="message-search-form" role="search" @submit.prevent="search">
      <label class="message-search-input">
        <Search :size="18" aria-hidden="true" />
        <input v-model="query" type="search" maxlength="100" enterkeyhint="search"
          placeholder="输入要查找的内容" aria-label="查找内容" />
      </label>
      <button class="message-search-submit" type="submit">查找</button>
    </form>
    <div class="message-search-body">
      <div class="message-search-categories" role="group" aria-label="查找分类">
        <button type="button" class="message-search-date" :aria-expanded="dateOpen && category !== 'channels'" @click="toggleDate">
          <CalendarRange :size="18" aria-hidden="true" />按时间区间查找
        </button>
        <button v-for="item in categories" :key="item.id" type="button" :aria-pressed="category === item.id" @click="selectCategory(item.id)">
          <component :is="item.icon" :size="18" aria-hidden="true" />{{ item.label }}
        </button>
      </div>
      <form v-if="dateOpen && category !== 'channels'" class="message-search-range" @submit.prevent="search">
        <label><span>开始日期</span><input v-model="firstDay" type="date" :max="lastDay || undefined" /></label>
        <label><span>结束日期</span><input v-model="lastDay" type="date" :min="firstDay || undefined" /></label>
        <button type="submit" class="message-search-submit" :disabled="!firstDay && !lastDay">应用日期</button>
      </form>

      <div v-if="category === 'channels'" class="message-search-results">
        <p v-if="!matchingChannels.length" class="message-search-state" role="status">没有找到相关频道</p>
        <button v-for="channel in matchingChannels" :key="channel.id" type="button" class="message-search-result message-search-channel"
          @click="openChannel(channel.id)">
          <component :is="channel.isPrivate ? Lock : MessageCircle" :size="18" aria-hidden="true" />
          <span>
            <strong>{{ channel.name }}</strong>
            <small v-if="channel.description">{{ channel.description }}</small>
          </span>
          <ChevronRight :size="16" aria-hidden="true" />
        </button>
      </div>
      <div v-else-if="searched || error" class="message-search-results" :aria-busy="loading || loadingMore">
        <p v-if="error" class="message-search-state error" role="alert">{{ error }}</p>
        <p v-if="loading" class="message-search-state" role="status">正在查找…</p>
        <p v-else-if="!results.length && !error" class="message-search-state" role="status">没有找到符合条件的消息</p>
        <button v-for="item in visibleResults" :key="item.result.id" type="button" class="message-search-result"
          @click="jumpToResult(item.result)">
          <span class="message-search-result-meta">
            <strong>{{ item.channel }}</strong>
            <span>{{ item.result.senderName }} · {{ formatTime(item.result.createdAt) }}</span>
          </span>
          <span class="message-search-result-text">
            <span v-if="item.snippet.startsEarlier" aria-hidden="true">…</span><template v-for="(segment, index) in item.segments" :key="index"><mark v-if="segment.match">{{ segment.text }}</mark><span v-else>{{ segment.text }}</span></template><span v-if="item.snippet.endsLater" aria-hidden="true">…</span>
            <small v-if="item.result.fileSize"> · {{ compactBytes(item.result.fileSize) }}</small>
          </span>
          <img v-if="item.result.type === 'image'" class="message-search-thumb" :src="imageThumb(item.result.id)" alt=""
            loading="lazy" decoding="async" @error="($event.target as HTMLImageElement).hidden = true" />
        </button>
        <button v-if="nextCursor" class="message-search-more" type="button" :disabled="loadingMore"
          @click="loadPage(nextCursor)">{{ loadingMore ? "正在加载…" : "加载更多" }}</button>
      </div>
    </div>
  </AppModal>
  <div v-else class="message-search-floating" role="group" aria-label="返回查找">
    <button class="message-search-restore" type="button" @click="minimized = false"><Search :size="17" />返回查找</button>
    <button class="message-search-floating-close" type="button" aria-label="关闭查找" @click="emit('close')"><X :size="14" /></button>
  </div>
</template>

<style scoped>
:global(.app-modal-medium.message-search-modal) {
  width: min(660px, 100%);
  grid-template-rows: auto auto minmax(0, 1fr);
  background: var(--panel);
  color: var(--text);
}

:global(.message-search-modal > .modal-head) {
  background: var(--panel);
  color: var(--text);
}

.message-search-form {
  display: flex;
  gap: 8px;
  padding: 14px 18px 12px;
}

.message-search-input {
  display: flex;
  flex: 1;
  min-width: 0;
  align-items: center;
  gap: 8px;
  padding: 0 11px;
  border: 1px solid var(--line);
  border-radius: 9px;
  color: var(--muted);
  background: var(--bubble-other);
}

.message-search-input:focus-within { outline: 2px solid var(--accent); outline-offset: -1px; }
.message-search-input svg { flex: 0 0 auto; }
.message-search-input input {
  flex: 1;
  min-width: 0;
  height: 42px;
  padding: 0;
  border: 0;
  outline: 0;
  color: var(--text);
  background: transparent;
  font: inherit;
  font-size: 16px;
}

.message-search-submit, .message-search-more {
  min-height: 42px;
  padding: 0 14px;
  border: 0;
  border-radius: 8px;
  color: var(--button-text);
  background: var(--accent);
  font: inherit;
  font-weight: 650;
  white-space: nowrap;
}
.message-search-submit:disabled, .message-search-more:disabled { opacity: .6; }

.message-search-body {
  min-height: 0;
  overflow: auto;
  overscroll-behavior: contain;
  padding: 0 18px 18px;
}

.message-search-categories {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 6px;
}
.message-search-categories button {
  display: flex;
  gap: 8px;
  align-items: center;
  justify-content: center;
  min-width: 0;
  min-height: 43px;
  padding: 6px;
  border: 1px solid var(--line);
  border-radius: 8px;
  color: var(--text);
  background: transparent;
  font: inherit;
  font-size: 14px;
}
.message-search-categories button svg { flex: 0 0 auto; color: var(--muted); }
.message-search-categories .message-search-date { grid-column: 1 / -1; justify-content: flex-start; padding-inline: 12px; }
.message-search-categories button[aria-pressed="true"], .message-search-categories button[aria-expanded="true"] {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 12%, var(--panel));
  font-weight: 650;
}

.message-search-range {
  display: flex;
  flex-wrap: wrap;
  align-items: end;
  gap: 8px;
  padding: 10px 0 2px;
}
.message-search-range label { flex: 1 1 120px; min-width: 0; display: grid; gap: 4px; font-size: 13px; }
.message-search-range input {
  box-sizing: border-box;
  width: 100%;
  min-width: 0;
  min-height: 42px;
  border-radius: 8px;
  background: var(--bubble-other);
  color: var(--text);
  font-size: 16px;
}
.message-search-results { margin-top: 12px; border-top: 1px solid var(--line); }
.message-search-state { margin: 18px 0 6px; color: var(--muted); font-size: 14px; text-align: center; }
.message-search-state.error { color: var(--danger); }

.message-search-result {
  width: 100%;
  padding: 10px 8px;
  border: 0;
  border-bottom: 1px solid var(--line);
  display: grid;
  gap: 5px;
  background: transparent;
  color: var(--text);
  text-align: left;
  font: inherit;
}
.message-search-result:hover, .message-search-result:focus-visible, .message-search-categories button:hover {
  background: color-mix(in srgb, var(--accent) 8%, var(--panel));
}
.message-search-result-meta { display: flex; flex-wrap: wrap; align-items: baseline; gap: 3px 10px; font-size: 13px; }
.message-search-result-meta strong { overflow-wrap: anywhere; }
.message-search-result-meta span, .message-search-result small { color: var(--muted); font-size: 12px; }
.message-search-result-text { overflow-wrap: anywhere; line-height: 1.45; }
.message-search-result-text mark {
  border-radius: 3px;
  color: inherit;
  background: color-mix(in srgb, var(--accent) 25%, var(--panel));
  font-weight: 750;
}
.message-search-thumb { width: 76px; height: 58px; object-fit: cover; border-radius: 5px; }
.message-search-channel { grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 10px; min-height: 46px; }
.message-search-channel span { display: grid; gap: 2px; overflow-wrap: anywhere; }
.message-search-channel svg { color: var(--muted); }
.message-search-more { width: 100%; margin-top: 10px; }

.message-search-floating {
  position: fixed;
  z-index: 120;
  top: calc(var(--safe-top, 0px) + 12px);
  right: max(16px, env(safe-area-inset-right));
  display: flex;
  background: var(--panel);
  border: 1px solid var(--line);
  border-radius: 9px;
  color: var(--text);
  box-shadow: 0 4px 16px #0002;
}
.message-search-restore, .message-search-floating-close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 42px;
  padding: 0 10px;
  gap: 6px;
  border: 0;
  color: inherit;
  background: transparent;
  font: inherit;
}
.message-search-floating-close { padding: 0 10px; border-left: 1px solid var(--line); }

@media (max-width: 600px) {
  .message-search-form { padding-inline: 12px; }
  .message-search-body { padding-inline: 12px; }
  .message-search-categories button { gap: 5px; padding-inline: 3px; }
  .message-search-categories button svg { width: 16px; }
}
</style>
