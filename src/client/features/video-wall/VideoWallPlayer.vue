<script setup lang="ts">
import { onMounted, ref } from "vue";
import { ExternalLink, RotateCw } from "lucide-vue-next";
import type { VideoWallEntry } from "@shared/videoWall";
import { youtubeWatchUrl } from "@shared/youtube";
import { useYouTubePlayback } from "../messages/useYouTubePlayback";

const props = defineProps<{
  entry: Exclude<VideoWallEntry, { kind: "external" }>;
  poster: string;
  videoUrl: string;
}>();

const fileFailed = ref(false);
const { player, failed, startPlayback, showPlaybackError } = useYouTubePlayback();
function retry() {
  if (props.entry.kind === "youtube") startPlayback(props.entry.videoId);
  else {
    fileFailed.value = false;
    player.value?.load();
    void player.value?.play().catch(() => undefined);
  }
}
function playbackError() {
  if (props.entry.kind === "youtube") showPlaybackError();
  else fileFailed.value = true;
}
onMounted(() => {
  if (props.entry.kind === "youtube") startPlayback(props.entry.videoId);
});
</script>

<template>
  <article class="video-wall-player">
    <video ref="player" :src="videoUrl || undefined" :poster="poster || undefined" :aria-label="entry.title"
      :autoplay="entry.kind === 'upload'" controls playsinline @error="playbackError" />
    <div class="video-wall-player-details">
      <h2>{{ entry.kind === 'youtube' && entry.episode ? `《魔鬼家书》第 ${entry.episode} 封 · ` : '' }}{{ entry.title }}</h2>
      <p v-if="failed || fileFailed" role="status">视频暂时无法播放。<button class="video-wall-button" type="button" @click="retry"><RotateCw :size="14" />重试</button></p>
      <a v-if="entry.kind === 'youtube'" :href="youtubeWatchUrl(entry.videoId)" target="_blank" rel="noopener noreferrer" class="video-wall-button">在 YouTube 打开 <ExternalLink :size="14" /></a>
    </div>
  </article>
</template>

<style scoped>
.video-wall-player { width: min(900px, 100%); margin: 0 auto; }
.video-wall-player video { display: block; width: 100%; aspect-ratio: 16 / 9; max-height: min(64vh, 580px); background: #080c11; border-radius: 10px; }
.video-wall-player-details { padding: 12px 0; }
.video-wall-player-details h2 { font-size: clamp(17px, 2vw, 24px); margin: 0 0 13px; line-height: 1.45; }
.video-wall-player-details p { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; color: var(--wall-muted); }
.video-wall-player-details a { text-decoration: none; }
</style>
