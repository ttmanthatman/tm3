<script setup lang="ts">
import { computed, ref } from "vue";
import { Play, X } from "lucide-vue-next";
import type { YouTubePlaylistEntryDTO } from "@shared/types";
import { youtubeWatchUrl } from "@shared/youtube";
import { useYouTubePlayback, youtubeMediaUrl } from "./useYouTubePlayback";

const props = defineProps<{
  title: string;
  url: string;
  entries: YouTubePlaylistEntryDTO[];
}>();

const activeIndex = ref<number | null>(null);
const activeEntry = computed(() => activeIndex.value === null ? undefined : props.entries[activeIndex.value]);
const missingImages = ref(new Set<string>());
const { player, playing, failed, startPlayback, stopPlayback, showPlaybackError } = useYouTubePlayback();

function selectEntry(index: number) {
  if (activeIndex.value === index && playing.value) return;
  activeIndex.value = index;
  startPlayback(props.entries[index].videoId);
}

function closePlayer() {
  stopPlayback();
  activeIndex.value = null;
}
</script>

<template>
  <div class="link-preview-card youtube-playlist-card">
    <a class="link-preview-copy playlist-source" :href="url" target="_blank" rel="noopener noreferrer" @click.stop>
      <small>YouTube 播放列表 · {{ entries.length }} 个视频</small>
      <strong>{{ title }}</strong>
    </a>
    <div v-show="activeEntry" class="playlist-player">
      <video v-show="playing" ref="player" controls playsinline @error="showPlaybackError" @click.stop />
      <div v-if="activeEntry" class="playlist-player-bar">
        <a :href="youtubeWatchUrl(activeEntry.videoId)" target="_blank" rel="noopener noreferrer" :title="activeEntry.title" @click.stop>
          {{ activeEntry.title }}
        </a>
        <button type="button" aria-label="关闭播放器" @click.stop="closePlayer"><X :size="17" aria-hidden="true" /></button>
      </div>
      <p v-if="failed" role="status">暂时无法播放。点击该集重试，或打开原视频。</p>
    </div>
    <ol v-if="entries.length" class="playlist-entries" role="list" aria-label="播放列表视频">
      <li v-for="(entry, index) in entries" :key="index + ':' + entry.videoId">
        <button type="button" class="playlist-entry youtube-message-play"
          :aria-current="activeIndex === index ? 'true' : undefined" :title="entry.title" @click.stop="selectEntry(index)">
          <span class="playlist-thumbnail">
            <img v-if="!missingImages.has(entry.videoId)" :src="youtubeMediaUrl(entry.videoId, 'thumbnail')"
              alt="" loading="lazy" @error="missingImages.add(entry.videoId)" />
            <Play :size="18" fill="currentColor" aria-hidden="true" />
          </span>
          <span class="playlist-entry-title">{{ entry.title }}</span>
        </button>
      </li>
    </ol>
    <p v-else class="playlist-empty">这个播放列表没有可预览的视频。</p>
  </div>
</template>

<style scoped>
.playlist-source {
  color: inherit;
  text-decoration: none;
}

.playlist-player video {
  display: block;
  width: 100%;
  aspect-ratio: 16 / 9;
  background: #101010;
}

.playlist-player-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-inline: 9px 4px;
  gap: 8px;
}

.playlist-player-bar a {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text);
  font-size: 13px;
}

.playlist-player-bar button {
  display: grid;
  place-items: center;
  flex: none;
  width: 36px;
  height: 36px;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: inherit;
  cursor: pointer;
}

.playlist-player p,
.playlist-empty {
  margin: 0;
  padding: 8px 9px;
  font-size: 13px;
}

.playlist-entries {
  max-height: min(280px, 35dvh);
  margin: 0;
  padding: 4px;
  overflow-y: auto;
  overscroll-behavior-y: contain;
  list-style: none;
  border-top: 1px solid var(--line);
}

.playlist-entry {
  display: grid;
  grid-template-columns: 88px minmax(0, 1fr);
  align-items: center;
  gap: 9px;
  width: 100%;
  padding: 4px;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: start;
  cursor: pointer;
}

.playlist-entry:hover,
.playlist-entry[aria-current="true"],
.playlist-player-bar button:hover {
  background: color-mix(in srgb, var(--accent) 14%, transparent);
}

.playlist-entry:focus-visible,
.playlist-player-bar button:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}

.playlist-thumbnail {
  display: grid;
  grid-template: 1fr / 1fr;
  place-items: center;
  aspect-ratio: 16 / 9;
  overflow: hidden;
  border-radius: 4px;
  background: #181818;
  color: #fff;
}

.playlist-thumbnail img,
.playlist-thumbnail svg {
  grid-area: 1 / 1;
}

.playlist-thumbnail img {
  border: 0;
}

.playlist-thumbnail svg {
  box-sizing: content-box;
  padding: 4px;
  border-radius: 4px;
  background: rgb(0 0 0 / 70%);
}

.playlist-entry-title {
  display: -webkit-box;
  overflow: hidden;
  overflow-wrap: anywhere;
  font-size: 13px;
  line-height: 1.35;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}
</style>
