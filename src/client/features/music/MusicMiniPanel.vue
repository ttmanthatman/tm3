<script setup lang="ts">
import { vBackdropClick } from "../../components/ui/backdropClick";
import { androidShell, nativeAction } from "../android/host";
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Heart,
  ListMusic,
  Maximize2,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  Timer,
  X
} from "lucide-vue-next";
import type { MusicPlaybackModeDTO, MusicPlaylistDTO, MusicPlaylistSourceKind, MusicTrackDTO } from "../../../shared/types";
import OverflowMarquee from "../../components/OverflowMarquee.vue";
import BookShareCover from "../books/BookShareCover.vue";
import type { BookNarrationCatalog } from "../books/useBookNarrations";
import type { MusicPlayer } from "./useMusicPlayer";
import type { MusicSleepTimer } from "./useMusicSleepTimer";

const props = defineProps<{
  player: MusicPlayer;
  favoriteTracks: MusicTrackDTO[];
  playlists: MusicPlaylistDTO[];
  sleepTimer: MusicSleepTimer;
  fontSize: number;
  bookNarrations: BookNarrationCatalog;
  bookListeningOpen: boolean;
}>();
const emit = defineEmits<{
  close: [];
  "toggle-favorite": [track: MusicTrackDTO];
  "open-manager": [];
}>();

const { currentTrack, currentTrackId, currentNarration, canShiftNarration, playbackTitle, playableTracks, playbackMode, playbackSourceKind, playbackSourceName, playbackPlaylistId, playing, loading, error } = props.player.state;
const controls = props.player.controls;
const { kind: timerKind, label: timerLabel } = props.sleepTimer.state;
const { books, loading: booksLoading, error: booksError } = props.bookNarrations;

const bookMode = computed(() => props.bookListeningOpen || !!currentNarration.value);
const selected = computed(() => bookMode.value ? currentNarration.value : currentTrack.value);
const closeButton = ref<HTMLButtonElement | null>(null);
let previousFocus: HTMLElement | null = null;
onMounted(() => {
  if (!bookMode.value) return;
  if (document.activeElement instanceof HTMLElement) previousFocus = document.activeElement;
  closeButton.value?.focus();
});
onBeforeUnmount(() => {
  if (closeButton.value?.closest("[role=dialog]")?.contains(document.activeElement)) previousFocus?.focus();
});
function closeOnEscape(event: KeyboardEvent) {
  if (!bookMode.value) return;
  event.stopPropagation();
  emit("close");
}
const title = computed(() => playbackTitle.value || "歌单还是空的");
const titleScrolling = computed(() => Array.from(title.value).length > 14);

const queue = computed(() => playableTracks.value);

const modeIcons: Record<MusicPlaybackModeDTO, typeof Repeat> = {
  playlist: Repeat,
  shuffle: Shuffle,
  single: Repeat1
};
const modes: MusicPlaybackModeDTO[] = ["playlist", "shuffle", "single"];

const panelStyle = computed(() => ({ fontSize: `${props.fontSize}px` }));

const sourcePickerOpen = ref(false);
const sourceOptions = computed(() => {
  const options: { kind: MusicPlaylistSourceKind; playlistId: number | null; name: string; count: number }[] = [
    { kind: "library", playlistId: null, name: "聊天室曲库", count: -1 },
    { kind: "favorites", playlistId: null, name: "收藏的曲目", count: props.favoriteTracks.length }
  ];
  for (const playlist of props.playlists) {
    options.push({ kind: "playlist", playlistId: playlist.id, name: playlist.name, count: playlist.tracks.length });
  }
  return options;
});

function sourceOptionActive(option: { kind: MusicPlaylistSourceKind; playlistId: number | null }) {
  if (option.kind !== playbackSourceKind.value) return false;
  return option.kind !== "playlist" || option.playlistId === playbackPlaylistId.value;
}

function chooseSource(option: { kind: MusicPlaylistSourceKind; playlistId: number | null }) {
  sourcePickerOpen.value = false;
  controls.setPlaybackSource(option.kind, option.playlistId);
}

const currentSongProgress = ref(0);
function refreshSongProgress() {
  const durationMs = controls.currentPlaybackDurationMs();
  currentSongProgress.value = durationMs > 0 ? Math.min(100, Math.round((controls.currentPlaybackTimeMs() / durationMs) * 100)) : 0;
}
let progressTimer: number | undefined;
const narrationPosition = ref(0);
const narrationDuration = ref(0);
function refreshProgress() {
  refreshSongProgress();
  narrationPosition.value = controls.currentPlaybackTimeMs();
  narrationDuration.value = controls.currentPlaybackDurationMs();
}
function seekNarration(event: Event) {
  const value = Number((event.target as HTMLInputElement).value);
  controls.seekNarration(value);
  refreshProgress();
}
function clockTime(ms: number) {
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function stopSongProgressTimer() {
  if (progressTimer !== undefined) window.clearInterval(progressTimer);
  progressTimer = undefined;
}
watch([timerKind, playing, currentNarration, loading], ([kind, isPlaying, narration, isLoading]) => {
  stopSongProgressTimer();
  refreshProgress();
  if (narration ? !isPlaying && !isLoading : kind !== "tracks" || !isPlaying) return;
  progressTimer = window.setInterval(refreshProgress, narration ? 250 : 1000);
}, { immediate: true });
onBeforeUnmount(stopSongProgressTimer);

const minutesInput = ref("");
const tracksInput = ref("");
const timerError = ref("");

function parsePositiveInt(raw: string, min: number, max: number) {
  const text = raw.trim();
  if (!text || !/^\d+$/.test(text)) return null;
  const value = Number(text);
  return value >= min && value <= max ? value : null;
}

function armMinutes() {
  const minutes = parsePositiveInt(minutesInput.value, 1, 720);
  if (minutes === null) {
    timerError.value = "请输入 1-720 之间的分钟数";
    return;
  }
  timerError.value = "";
  props.sleepTimer.controls.startMinutes(minutes);
}

function armTracks() {
  const count = parsePositiveInt(tracksInput.value, 1, 99);
  if (count === null) {
    timerError.value = "请输入 1-99 之间的首数";
    return;
  }
  timerError.value = "";
  props.sleepTimer.controls.startTracks(count);
}

function cancelTimer() {
  timerError.value = "";
  props.sleepTimer.controls.cancel();
}

function backgroundPlay() {
  const part = currentNarration.value ? "books/" + currentNarration.value.bookId + "/narration"
    : currentTrack.value ? "music/tracks/" + currentTrack.value.id : "";
  if (!part || !window.ChatHost) return;
  const position = Math.round(controls.currentPlaybackTimeMs());
  controls.pause(true);
  nativeAction("play", { path: "/api/" + part + "/stream", title: playbackTitle.value, position });
  emit("close");
}

function playTrack(track: MusicTrackDTO) {
  controls.selectTrack(track);
}
</script>

<template>
  <Teleport to="body">
    <div class="music-mini-backdrop" :class="{ 'narration-backdrop': bookMode }" aria-hidden="true" v-backdrop-click="() => emit('close')"></div>
    <section class="music-mini-panel" :class="{ 'narration-panel': bookMode }" data-music-player role="dialog"
      :aria-label="bookMode ? '听本书' : '音乐播放器'" :style="panelStyle" @click.stop @keydown.esc="closeOnEscape">
      <button ref="closeButton" class="icon-btn music-mini-panel-close" type="button" aria-label="关闭播放器" @click="emit('close')"><X :size="18" /></button>

      <div v-if="bookMode" class="narration-heading">
        <h3><BookOpen :size="18" />听本书</h3>
        <div v-if="currentNarration" class="narration-book">
          <BookShareCover :book-id="currentNarration.bookId" :title="currentNarration.title" />
          <div class="narration-book-info">
            <strong>{{ currentNarration.title }}</strong>
            <span v-if="currentNarration.author">{{ currentNarration.author }}</span>
            <small v-if="error" class="music-mini-panel-status error" role="status">{{ error }}</small>
            <small v-else-if="loading" class="music-mini-panel-status" role="status">正在缓冲…</small>
            <small v-else-if="!playing" class="music-mini-panel-status">已暂停</small>
          </div>
        </div>
      </div>
      <div v-else class="music-mini-panel-title">
        <strong class="music-title-viewport">
          <span class="music-title-track" :class="{ scrolling: titleScrolling }">
            <span>{{ title }}</span>
            <span v-if="titleScrolling" aria-hidden="true">{{ title }}</span>
          </span>
        </strong>
        <small v-if="error" class="music-mini-panel-status error">{{ error }}</small>
        <small v-else-if="loading" class="music-mini-panel-status">正在缓冲…</small>
        <small v-else-if="!playing && currentTrack" class="music-mini-panel-status">已暂停</small>
      </div>

      <div class="music-mini-panel-transport">
        <button class="icon-btn" type="button" :disabled="bookMode ? !canShiftNarration : !playableTracks.length" aria-label="上一曲" @click="controls.shiftTrack(-1)"><ChevronLeft :size="20" /></button>
        <button class="icon-btn music-main-control" type="button" :disabled="!selected" :aria-label="selected && playing ? '暂停' : '播放'" @click="controls.togglePlayback()">
          <Pause v-if="selected && playing" :size="21" />
          <Play v-else :size="21" />
        </button>
        <button
          v-if="!bookMode"
          class="icon-btn music-mini-panel-heart"
          type="button"
          :class="{ active: !!currentTrack?.favorited }"
          :disabled="!currentTrack"
          :aria-label="currentTrack?.favorited ? '取消收藏当前歌曲' : '收藏当前歌曲'"
          @click="currentTrack && emit('toggle-favorite', currentTrack)"
        ><Heart :size="19" :fill="currentTrack?.favorited ? 'currentColor' : 'none'" /></button>
        <button class="icon-btn" type="button" :disabled="bookMode ? !canShiftNarration : !playableTracks.length" aria-label="下一曲" @click="controls.shiftTrack(1)"><ChevronRight :size="20" /></button>
      </div>

      <button v-if="androidShell && selected" type="button" class="text-btn" @click="backgroundPlay">在锁屏播放器中继续</button>
      <label v-if="currentNarration" class="narration-progress">
        <span>{{ clockTime(narrationPosition) }}</span>
        <input type="range" aria-label="解说进度" :aria-valuetext="clockTime(narrationPosition)"
          min="0" :max="narrationDuration || 1" step="100" :value="narrationPosition" :disabled="!narrationDuration" @input="seekNarration" />
        <span>{{ clockTime(narrationDuration) }}</span>
      </label>
      <div v-if="bookMode" class="music-mini-panel-section narration-queue">
        <h4 class="music-mini-panel-source-head">
          <span class="music-mini-panel-source-name"><ListMusic :size="15" />图书解说列表</span>
          <button class="music-source-switch" type="button" :disabled="!books.length" @click="controls.playRandomNarration()">
            <Shuffle :size="14" />随机听一本
          </button>
        </h4>
        <p v-if="booksLoading && !books.length" class="music-mini-panel-empty" role="status">正在加载图书解说…</p>
        <div v-else-if="booksError" class="narration-list-error">
          <p class="music-mini-panel-status error" role="status">{{ booksError }}</p>
          <button class="music-source-switch" type="button" @click="bookNarrations.reload()">重试</button>
        </div>
        <p v-else-if="!books.length" class="music-mini-panel-empty">还没有图书解说</p>
        <ul v-if="books.length" class="music-mini-panel-list" aria-label="图书解说列表">
          <li v-for="book in books" :key="book.bookId">
            <button type="button" class="music-mini-panel-track"
              :class="{ current: book.bookId === currentNarration?.bookId }"
              :aria-current="book.bookId === currentNarration?.bookId ? 'true' : undefined"
              @click="controls.playNarration(book)">
              <span>{{ book.title }}</span>
              <small v-if="book.author">{{ book.author }}</small>
              <small v-if="!book.isPublished">未上架</small>
            </button>
          </li>
        </ul>
      </div>
      <div v-if="!bookMode" class="music-mini-panel-modes" role="group" aria-label="播放方式">
        <button
          v-for="mode in modes"
          :key="mode"
          class="music-mini-panel-mode"
          type="button"
          :class="{ active: playbackMode === mode }"
          :aria-pressed="playbackMode === mode"
          @click="controls.setPlaybackMode(mode)"
        >
          <component :is="modeIcons[mode]" :size="14" />
          <OverflowMarquee :text="controls.playbackModeLabel(mode)" />
        </button>
      </div>

      <div v-if="!bookMode" class="music-mini-panel-section">
        <h4><Heart :size="13" />收藏的曲目</h4>
        <p v-if="!favoriteTracks.length" class="music-mini-panel-empty">还没有收藏歌曲</p>
        <ul v-else class="music-mini-panel-list">
          <li v-for="track in favoriteTracks" :key="track.id">
            <button
              class="music-mini-panel-track"
              type="button"
              :class="{ current: track.id === currentTrackId }"
              @click="playTrack(track)"
            >{{ track.title }}</button>
          </li>
        </ul>
      </div>

      <div v-if="!bookMode" class="music-mini-panel-section">
        <h4 class="music-mini-panel-source-head">
          <span class="music-mini-panel-source-name"><ListMusic :size="13" />{{ playbackSourceName }}</span>
          <button class="icon-btn music-mini-panel-expand" type="button" aria-label="打开歌单管理" title="打开歌单管理" @click="emit('open-manager')"><Maximize2 :size="13" /></button>
          <button class="music-source-switch" type="button" :aria-expanded="sourcePickerOpen" @click="sourcePickerOpen = !sourcePickerOpen">切换歌单</button>
        </h4>
        <p v-if="!queue.length" class="music-mini-panel-empty">播放队列是空的</p>
        <ul v-else class="music-mini-panel-list">
          <li v-for="track in queue" :key="track.id">
            <button
              class="music-mini-panel-track"
              type="button"
              :class="{ current: track.id === currentTrackId }"
              @click="playTrack(track)"
            >{{ track.title }}</button>
          </li>
        </ul>
      </div>

      <div v-if="!bookMode" class="music-mini-panel-section music-mini-panel-timer">
        <h4><Timer :size="13" />定时停止<small class="music-mini-panel-timer-hint">点击右边按钮开始计时</small></h4>
        <template v-if="timerKind === 'off'">
          <form class="music-mini-panel-timer-form" @submit.prevent="armMinutes">
            <input v-model="minutesInput" type="text" inputmode="numeric" placeholder="分钟" aria-label="几分钟后停止" />
            <button class="music-manager-btn" type="submit">分钟后停止</button>
          </form>
          <form class="music-mini-panel-timer-form" @submit.prevent="armTracks">
            <input v-model="tracksInput" type="text" inputmode="numeric" placeholder="首数" aria-label="播放几首后停止" />
            <button class="music-manager-btn" type="submit">首后停止</button>
          </form>
          <p v-if="timerError" class="music-mini-panel-status error" role="alert">{{ timerError }}</p>
        </template>
        <div v-else class="music-mini-panel-timer-active">
          <span>{{ timerLabel }}<template v-if="timerKind === 'tracks'"> · 本首已播 {{ currentSongProgress }}%</template></span>
          <button class="music-manager-btn" type="button" @click="cancelTimer">取消定时</button>
        </div>
      </div>
      <div v-if="!bookMode && sourcePickerOpen" class="music-source-picker" role="dialog" aria-label="切换歌单">
        <div class="music-source-picker-head">
          <strong>切换歌单</strong>
          <button class="icon-btn" type="button" aria-label="关闭歌单切换" @click="sourcePickerOpen = false"><X :size="16" /></button>
        </div>
        <ul class="music-source-picker-list">
          <li v-for="option in sourceOptions" :key="option.kind + ':' + (option.playlistId || 0)">
            <button
              class="music-source-option"
              type="button"
              :class="{ current: sourceOptionActive(option) }"
              @click="chooseSource(option)"
            >
              <span class="music-source-option-name">{{ option.name }}</span>
              <span v-if="option.count >= 0" class="music-source-option-count">{{ option.count }} 首</span>
            </button>
          </li>
        </ul>
      </div>
    </section>
  </Teleport>
</template>

<style scoped>
.narration-backdrop { z-index: 88; }
.narration-panel {
  z-index: 89;
  padding: 16px;
  color: #283a32;
  background: linear-gradient(150deg, #fffaf0 28%, #eef4e9);
  border-color: #d8dfcc;
}
.narration-panel :is(.icon-btn, h4, .music-mini-panel-empty, .music-mini-panel-status:not(.error)) { color: #465c50; }
.narration-panel .music-main-control { color: #fff; background: #285f58; }
.narration-panel :is(button, input):focus-visible { outline: 2px solid #285f58; outline-offset: -2px; }
.narration-heading h3 { display: flex; align-items: center; gap: 8px; margin: 0 36px 0 0; font-size: 1em; }
.narration-book { display: grid; grid-template-columns: 52px minmax(0, 1fr); align-items: center; gap: 12px; margin-top: 12px; }
.narration-book-info { display: grid; gap: 4px; overflow-wrap: anywhere; }
.narration-book-info > span { font-size: .85em; color: #465c50; }
.narration-progress { display: flex; align-items: center; gap: .5rem; margin: 0; font: inherit; font-size: .8em; font-variant-numeric: tabular-nums; }
.narration-progress input { min-width: 0; flex: 1; accent-color: #285f58; }
.narration-queue { padding-top: 8px; border-top: 1px solid #d8dfcc; }
.narration-queue .music-mini-panel-list { max-height: min(26dvh, 224px); }
.narration-queue .music-mini-panel-track { display: grid; gap: 3px; min-height: 42px; color: #283a32; white-space: normal; overflow-wrap: anywhere; }
.narration-queue .music-mini-panel-track.current { background: #dbead9; color: #245046; }
.narration-queue .music-mini-panel-track small { font-weight: 400; color: #465c50; }
.narration-queue .music-source-switch { display: inline-flex; align-items: center; gap: 5px; min-height: 32px; background: #fffaf0; color: #285f58; }
.narration-queue .music-source-switch:disabled { opacity: .45; }
.narration-list-error { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.narration-list-error p { margin: 0; }
</style>
