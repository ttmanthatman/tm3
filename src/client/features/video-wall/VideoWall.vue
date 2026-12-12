<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from "vue";
import { ArrowLeft, ExternalLink, Pin, Play, Plus, Tv } from "lucide-vue-next";
import { VIDEO_WALL_TITLE, type VideoWallCatalog, type VideoWallEntry } from "@shared/videoWall";
import { api, getToken } from "../../api";
import AppModal from "../../components/ui/AppModal.vue";
import { youtubeMediaUrl } from "../messages/useYouTubePlayback";
import VideoWallForm from "./VideoWallForm.vue";
import VideoWallPlayer from "./VideoWallPlayer.vue";
import screwtapeCover from "./screwtape-cover.webp";

defineProps<{ admin: boolean }>();
const emit = defineEmits<{ close: [] }>();

const entries = ref<VideoWallEntry[]>([]);
const featuredId = ref("");
const orderedEntries = computed(() => {
  const featured = entries.value.find(entry => entry.id === featuredId.value);
  return featured ? [featured, ...entries.value.filter(entry => entry.id !== featured.id)] : entries.value;
});
const featuredOpen = ref(false);
const featuredBusy = ref(false);
const featuredChoice = ref("");
const featuredError = ref("");
const featuredButton = ref<HTMLButtonElement | null>(null);
const featuredSelect = ref<HTMLSelectElement | null>(null);
const selected = ref<Exclude<VideoWallEntry, { kind: "external" }>>();
const addOpen = ref(false);
const addBusy = ref(false);
const listBusy = ref(true);
const error = ref("");
const failedPosters = ref(new Set<string>());
const body = ref<HTMLElement | null>(null);
const backButton = ref<HTMLButtonElement | null>(null);
const addButton = ref<HTMLButtonElement | null>(null);
const controller = new AbortController();
let scrollPosition = 0;

async function load() {
  listBusy.value = true;
  error.value = "";
  try {
    const catalog = await api<VideoWallCatalog>("/api/video-wall", { signal: controller.signal });
    entries.value = catalog.entries;
    featuredId.value = catalog.featuredId;
  } catch (cause) {
    if (!controller.signal.aborted) error.value = cause instanceof Error ? cause.message : "视频墙暂时无法加载";
  } finally {
    listBusy.value = false;
  }
}
onMounted(load);
onBeforeUnmount(() => controller.abort());

function uploadUrl(entry: VideoWallEntry, asset: "video" | "poster") {
  return `/api/video-wall/${encodeURIComponent(entry.id)}/${asset}?token=${encodeURIComponent(getToken())}`;
}

function poster(entry: VideoWallEntry) {
  if (failedPosters.value.has(entry.id)) return "";
  if (entry.kind === "upload") return uploadUrl(entry, "poster");
  if (entry.kind === "youtube") {
    return entry.overview ? screwtapeCover : youtubeMediaUrl(entry.videoId, "thumbnail");
  }
  return "";
}

function focusEntry(id: string, preventScroll = false) {
  body.value?.querySelector<HTMLElement>(`[data-video="${CSS.escape(id)}"]`)?.focus({ preventScroll });
}

async function openVideo(entry: VideoWallEntry) {
  if (entry.kind === "external") return;
  scrollPosition = body.value?.scrollTop ?? 0;
  selected.value = entry;
  await nextTick();
  if (body.value) body.value.scrollTop = 0;
  backButton.value?.focus();
}

async function returnToWall() {
  const id = selected.value?.id;
  selected.value = undefined;
  await nextTick();
  if (body.value) body.value.scrollTop = scrollPosition;
  if (id) focusEntry(id, true);
}

function openAdd() {
  scrollPosition = body.value?.scrollTop ?? 0;
  addOpen.value = true;
}
async function closeAdd() {
  addOpen.value = false;
  await nextTick();
  if (body.value) body.value.scrollTop = scrollPosition;
  addButton.value?.focus();
}
async function addEntry(entry: VideoWallEntry) {
  if (!entries.value.some(item => item.id === entry.id)) entries.value.splice(1, 0, entry);
  scrollPosition = 0;
  await closeAdd();
  focusEntry(entry.id);
}

async function openFeatured() {
  scrollPosition = body.value?.scrollTop ?? 0;
  featuredChoice.value = orderedEntries.value[0]?.id ?? "";
  featuredError.value = "";
  featuredOpen.value = true;
  await nextTick();
  featuredSelect.value?.focus();
}

async function closeFeatured() {
  featuredOpen.value = false;
  await nextTick();
  if (body.value) body.value.scrollTop = scrollPosition;
  featuredButton.value?.focus();
}

async function saveFeatured() {
  if (featuredBusy.value || !featuredChoice.value) return;
  featuredBusy.value = true;
  featuredError.value = "";
  try {
    const result = await api<Pick<VideoWallCatalog, "featuredId">>("/api/admin/video-wall/featured", {
      method: "PUT", body: JSON.stringify({ id: featuredChoice.value }), signal: controller.signal
    });
    featuredId.value = result.featuredId;
  } catch (cause) {
    if (!controller.signal.aborted) featuredError.value = cause instanceof Error ? cause.message : "大卡设置失败，请重试";
    return;
  } finally {
    featuredBusy.value = false;
  }
  scrollPosition = 0;
  await closeFeatured();
  focusEntry(featuredId.value);
}
</script>

<template>
  <AppModal class="video-wall-layer" :open="true" size="medium" :aria-label="VIDEO_WALL_TITLE" content-class="video-wall-modal"
    :busy="addBusy || featuredBusy" close-label="关闭视频墙" @close="emit('close')">
    <template #header>
      <div class="wall-heading">
        <Tv :size="23" :stroke-width="1.8" aria-hidden="true" />
        <h1>{{ VIDEO_WALL_TITLE }}</h1>
        <div v-if="admin && !addOpen && !featuredOpen && !selected && !listBusy && !error" class="wall-actions">
          <button ref="featuredButton" type="button" class="video-wall-button" @click="openFeatured"><Pin :size="16" />设置大卡</button>
          <button ref="addButton" type="button" class="video-wall-button primary" @click="openAdd"><Plus :size="17" />添加视频</button>
        </div>
      </div>
    </template>

    <div ref="body" class="wall-body">
      <VideoWallForm v-if="admin && addOpen" @busy="addBusy = $event" @close="closeAdd" @saved="addEntry" />
      <form v-else-if="admin && featuredOpen" class="wall-featured-form" :aria-busy="featuredBusy" @submit.prevent="saveFeatured">
        <h2>设置视频墙大卡</h2>
        <label>大卡视频
          <select ref="featuredSelect" v-model="featuredChoice" :disabled="featuredBusy" required>
            <option v-for="entry in entries" :key="entry.id" :value="entry.id">{{ entry.title }}</option>
          </select>
        </label>
        <p v-if="featuredError" class="wall-featured-error" role="alert">{{ featuredError }}</p>
        <div class="wall-featured-actions">
          <button class="video-wall-button" type="button" :disabled="featuredBusy" @click="closeFeatured">取消</button>
          <button class="video-wall-button primary" type="submit" :disabled="featuredBusy || !featuredChoice">{{ featuredBusy ? '正在保存…' : '保存大卡' }}</button>
        </div>
      </form>
      <template v-else-if="selected">
        <button ref="backButton" type="button" class="video-wall-button wall-back" @click="returnToWall"><ArrowLeft :size="17" />返回视频墙</button>
        <VideoWallPlayer :key="selected.id" :entry="selected" :poster="poster(selected)"
          :video-url="selected.kind === 'upload' ? uploadUrl(selected, 'video') : ''" />
      </template>
      <p v-else-if="listBusy" class="wall-state" role="status">正在打开视频墙…</p>
      <div v-else-if="error" class="wall-state" role="status">
        <p>{{ error }}</p><button type="button" class="video-wall-button" @click="load">重试</button>
      </div>
      <ul v-else class="wall-grid" aria-label="视频列表">
        <li v-for="(entry, index) in orderedEntries" :key="entry.id" :class="{ featured: index === 0 }">
          <component :is="entry.kind === 'external' ? 'a' : 'button'"
            class="wall-tile" :data-video="entry.id" :type="entry.kind === 'external' ? undefined : 'button'"
            :href="entry.kind === 'external' ? entry.url : undefined" :target="entry.kind === 'external' ? '_blank' : undefined"
            :rel="entry.kind === 'external' ? 'noopener noreferrer' : undefined" @click="openVideo(entry)">
            <span class="wall-screen">
              <img v-if="poster(entry)" :src="poster(entry)" :loading="index === 0 ? 'eager' : 'lazy'" decoding="async" alt=""
                @error="failedPosters.add(entry.id)" />
              <component :is="entry.kind === 'external' ? ExternalLink : Play" class="wall-play" :size="37"
                :fill="entry.kind === 'external' ? 'none' : 'currentColor'" aria-hidden="true" />
            </span>
            <span class="wall-label">
              <small v-if="entry.kind === 'youtube' && entry.overview">全解读</small>
              <small v-else-if="entry.kind === 'youtube' && entry.episode">第 {{ String(entry.episode).padStart(2, '0') }} 封</small>
              <small v-else-if="entry.kind === 'external'">在原站打开</small>
              <strong>{{ entry.title }}</strong>
            </span>
          </component>
        </li>
      </ul>
    </div>
  </AppModal>
</template>

<style scoped>
.video-wall-layer { z-index: 100; }
:deep(.video-wall-modal) {
  --wall-surface: #101820;
  --wall-screen: #17232d;
  --wall-edge: #354652;
  --wall-text: #f5f4eb;
  --wall-muted: #b4c4ca;
  --wall-accent: #edc473;
  width: min(1152px, 100%);
  height: min(910px, calc(var(--app-height) - var(--safe-top) - var(--safe-bottom) - 28px));
  max-height: none;
  min-width: 0;
  grid-template-rows: auto minmax(0, 1fr);
  border: 1px solid var(--wall-edge);
  border-radius: 13px;
  background: var(--wall-surface);
  color: var(--wall-text);
  color-scheme: dark;
  box-shadow: 0 32px 80px #0008;
}
:deep(.video-wall-modal > .modal-head) {
  min-width: 0; gap: 8px; min-height: 62px; padding: 8px clamp(10px, 2vw, 24px);
  color: var(--wall-text); background: var(--wall-surface); border-color: var(--wall-edge);
}
:deep(.video-wall-modal > .modal-head > .icon-btn) { flex: 0 0 auto; color: var(--wall-text); }
.wall-heading { flex: 1; min-width: 0; display: flex; align-items: center; gap: clamp(5px, 1.2vw, 12px); }
.wall-heading > svg { flex: none; color: var(--wall-accent); }
.wall-heading h1 { margin: 0; font-size: clamp(16px, 2.3vw, 24px); font-weight: 800; letter-spacing: .04em; line-height: 1.25; }
.wall-actions { margin-left: auto; flex: none; display: flex; gap: 6px; }
.wall-body { overflow: auto; overscroll-behavior: contain; padding: clamp(10px, 2vw, 24px); }
.wall-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); align-items: start; gap: clamp(8px, 1.4vw, 16px); padding: 0; margin: 0; list-style: none; }
.wall-grid .featured { grid-area: span 2 / span 2; }
.wall-tile {
  display: block; min-width: 0; width: 100%; padding: 0; overflow: hidden;
  border: 1px solid var(--wall-edge); border-radius: 9px; background: var(--wall-screen);
  color: var(--wall-text); cursor: pointer; font: inherit; text-align: left; text-decoration: none;
}
.wall-tile:hover { border-color: var(--wall-accent); }
.wall-screen {
  display: grid; place-items: center; position: relative; width: 100%; aspect-ratio: 16 / 9; overflow: hidden;
  background: repeating-linear-gradient(0deg, #ffffff04 0 1px, transparent 1px 5px), radial-gradient(at 45% 35%, #293d4a, #111c25 82%);
}
.wall-screen img { position: absolute; inset: 0; display: block; width: 100%; height: 100%; object-fit: cover; }
.wall-play {
  position: relative; width: clamp(30px, 4vw, 48px); height: clamp(30px, 4vw, 48px); padding: 9px;
  color: var(--wall-accent); background: #101820e8; border: 1px solid #eddabc66; border-radius: 50%;
}
.featured .wall-play { left: auto; margin: 0 12px 12px 0; align-self: end; justify-self: end; }
.wall-label { display: grid; align-content: center; gap: 3px; padding: 9px 11px; min-height: 54px; }
.wall-label strong { font-size: clamp(13px, 1.5vw, 16px); line-height: 1.4; overflow-wrap: anywhere; }
.wall-label small { color: var(--wall-accent); font-size: 11px; line-height: 1.25; }
.featured strong { font-size: clamp(16px, 2.3vw, 23px); }
.wall-back { margin-bottom: 14px; }
.wall-featured-form { width: min(510px, 100%); margin: 8px auto 28px; }
.wall-featured-form h2 { margin: 0 0 22px; font-size: 24px; }
.wall-featured-form label { display: grid; gap: 7px; min-width: 0; font-size: 14px; }
.wall-featured-form select {
  width: 100%; min-width: 0; min-height: 44px; padding: 8px;
  border-radius: 7px; border: 1px solid var(--wall-edge); background: var(--wall-screen); color: var(--wall-text); font: inherit;
}
.wall-featured-error { color: #ffad9e; font-size: 14px; }
.wall-featured-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; margin-top: 22px; }
.wall-state { margin: 26px 0; text-align: center; color: var(--wall-muted); }
:deep(.video-wall-button) {
  min-height: 38px; display: inline-flex; justify-content: center; align-items: center; gap: 5px;
  padding: 6px 10px; border-radius: 7px; font: inherit; font-size: 13px;
  color: var(--wall-text); border: 1px solid var(--wall-edge); background: var(--wall-screen); cursor: pointer;
}
:deep(.video-wall-button.primary) { color: var(--wall-surface); border-color: var(--wall-accent); background: var(--wall-accent); font-weight: 700; }
:deep(.video-wall-button:disabled) { opacity: .6; cursor: default; }
:deep(:is(button, a, input, select):focus-visible) { outline: 2px solid var(--wall-accent); outline-offset: 2px; }
@media (max-width: 640px) {
  :deep(.video-wall-modal) { height: calc(var(--app-height) - var(--safe-top) - var(--safe-bottom) - 18px); }
  .wall-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .wall-grid .featured { grid-area: auto / span 2; }
  .wall-label { padding: 8px; }
}
@media (max-width: 430px) {
  .wall-heading > svg, .wall-actions svg { display: none; }
  .wall-actions { gap: 4px; }
}
</style>
