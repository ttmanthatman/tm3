<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from "vue";
import { Play } from "lucide-vue-next";
import type { LinkPreviewDTO } from "@shared/types";
import { getToken } from "../../api";
import { playYouTubeStream } from "./youtubePlayback";

const props = defineProps<{
  preview: LinkPreviewDTO;
  videoId: string;
  playable: boolean;
}>();

const playing = ref(false);
const failed = ref(false);
const imageFailed = ref(false);
const player = ref<HTMLVideoElement | null>(null);
let playback: AbortController | undefined;
const mediaPath = computed(() => `/api/youtube/${props.videoId}`);
const thumbnail = computed(() => `${mediaPath.value}/thumbnail?token=${encodeURIComponent(getToken())}`);
const video = computed(() => `${mediaPath.value}/video?token=${encodeURIComponent(getToken())}`);

function startPlayback() {
  if (!player.value || playing.value) return;
  failed.value = false;
  playing.value = true;
  const controller = new AbortController();
  playback = controller;
  void playYouTubeStream(player.value, video.value, controller.signal).catch(() => {
    if (!controller.signal.aborted) showPlaybackError();
  });
}

function showPlaybackError() {
  if (!playing.value) return;
  stopPlayback();
  failed.value = true;
}

function stopPlayback() {
  playing.value = false;
  playback?.abort();
  playback = undefined;
  if (!player.value) return;
  player.value.removeAttribute("src");
  player.value.load();
}

onBeforeUnmount(stopPlayback);
</script>

<template>
  <div class="link-preview-card youtube-message-card">
    <a class="link-preview-copy youtube-message-source" :href="preview.url" target="_blank" rel="noopener noreferrer" @click.stop>
      <small>YouTube</small>
      <strong>{{ preview.title }}</strong>
    </a>
    <video v-if="playable" v-show="playing" ref="player" class="youtube-message-video" controls playsinline @error="showPlaybackError" @click.stop />
    <button v-if="playable && !playing" type="button" class="youtube-message-play" aria-label="在聊天室播放 YouTube 视频" @click.stop="startPlayback">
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
