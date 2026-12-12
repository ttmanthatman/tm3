<script setup lang="ts">
import { computed, ref } from "vue";
import { Play } from "lucide-vue-next";
import type { LinkPreviewDTO } from "@shared/types";
import { useYouTubePlayback, youtubeMediaUrl } from "./useYouTubePlayback";

const props = defineProps<{
  preview: LinkPreviewDTO;
  videoId: string;
  playable: boolean;
}>();

const { player, playing, failed, startPlayback, showPlaybackError } = useYouTubePlayback();
const imageFailed = ref(false);
const thumbnail = computed(() => youtubeMediaUrl(props.videoId, "thumbnail"));
</script>

<template>
  <div class="link-preview-card youtube-message-card">
    <a class="link-preview-copy youtube-message-source" :href="preview.url" target="_blank" rel="noopener noreferrer" @click.stop>
      <small>YouTube</small>
      <strong>{{ preview.title }}</strong>
    </a>
    <video v-if="playable" v-show="playing" ref="player" class="youtube-message-video" controls playsinline @error="showPlaybackError" @click.stop />
    <button v-if="playable && !playing" type="button" class="youtube-message-play" aria-label="在聊天室播放 YouTube 视频" @click.stop="startPlayback(videoId)">
      <img v-if="!imageFailed" :src="thumbnail" alt="" loading="lazy" @error="imageFailed = true" />
      <span><Play :size="23" fill="currentColor" /></span>
    </button>
    <img v-else-if="!playable && !imageFailed" :src="thumbnail" alt="" loading="lazy" @error="imageFailed = true" />
    <p v-if="failed" class="youtube-message-error" role="status">暂时无法播放。可以重试，或打开原视频。</p>
  </div>
</template>

<style scoped>
.youtube-message-source {
  color: inherit;
  text-decoration: none;
}

.youtube-message-play,
.youtube-message-video {
  display: block;
  width: 100%;
  aspect-ratio: 16 / 9;
  border: 0;
  background: #101010;
}

.youtube-message-play {
  position: relative;
  padding: 0;
  cursor: pointer;
}

.youtube-message-play:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}

.youtube-message-play span {
  position: absolute;
  inset: 50% auto auto 50%;
  transform: translate(-50%, -50%);
  display: grid;
  place-items: center;
  width: 52px;
  height: 40px;
  border-radius: 10px;
  color: #fff;
  background: #c71920;
}

.youtube-message-error {
  margin: 0;
  padding: 8px 9px;
  font-size: 13px;
}
</style>
