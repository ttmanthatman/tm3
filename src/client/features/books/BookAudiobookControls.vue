<script setup lang="ts">
import { Headphones, Pause, Play } from "lucide-vue-next";
import type { useAudiobook } from "./useAudiobook";

const props = defineProps<{ audio: ReturnType<typeof useAudiobook> }>();
const { ready, current, picking, playing, waiting, gapSeconds, busy, error, saved, time, duration, showCached, cacheError } = props.audio;
</script>

<template>
  <div class="audiobook-controls" aria-label="有声书">
    <div v-if="ready" class="audiobook-buttons">
      <button class="book-bar-btn" type="button" :aria-pressed="picking" @click="picking = !picking">
        <Headphones :size="16" aria-hidden="true" /> 点段开始
      </button>
      <button v-if="current || waiting" class="book-bar-btn" type="button" :aria-label="playing ? '暂停有声书' : '播放有声书'" @click="audio.togglePlaying">
        <Pause v-if="playing" :size="20" aria-hidden="true" /><Play v-else :size="20" aria-hidden="true" />
      </button>
      <button v-else-if="saved" class="book-bar-btn" type="button" :disabled="busy" @click="audio.resumeSaved">继续上次</button>
      <!-- Playback ticks must not patch a draft number before its change event. -->
      <label v-memo="[gapSeconds]" class="audiobook-gap">段间隔 <input type="number" min="0" max="10" step="0.1" :value="gapSeconds.toFixed(1)" aria-label="有声书段间隔（秒）" @change="audio.changeGap" /> 秒</label>
      <label class="audiobook-cached-toggle"><input v-model="showCached" type="checkbox" /> 显示已有音频（蓝色）</label>
    </div>
    <input v-if="current && duration > 0" type="range" min="0" :max="duration" step="0.1" :value="time" aria-label="有声书段内进度" @input="audio.seek" />
    <span v-if="busy" role="status">{{ ready ? "正在准备这一段音频…" : "正在读取有声书…" }}</span>
    <span v-else-if="error" role="status">{{ error }} <button v-if="!ready" class="book-bar-btn" type="button" @click="audio.check">重试</button></span>
    <span v-else-if="waiting" role="status">{{ playing ? "段间停顿…" : "已暂停段间停顿" }}</span>
    <span v-else-if="picking" role="status">点按任一正文段落，从那里开始播放</span>
    <span v-else-if="ready && !current" role="status">选择“点段开始”或继续上次播放</span>
    <span v-if="showCached && cacheError" role="status">{{ cacheError }} <button class="book-bar-btn" type="button" @click="audio.refreshCached">重试标记</button></span>
  </div>
</template>

<style scoped>
.audiobook-controls { display: grid; gap: 2px; font-size: 13px; }
.audiobook-buttons { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; }
.audiobook-cached-toggle { display: inline-flex; align-items: center; gap: 4px; min-height: 34px; }
.audiobook-gap { display: inline-flex; align-items: center; gap: 4px; }
.audiobook-gap input { width: 60px; min-height: 32px; padding: 2px 4px; font: inherit; color: inherit; background: transparent; border: 1px solid currentColor; border-radius: 4px; }
.audiobook-buttons button[aria-pressed="true"] { outline: 1px solid currentColor; outline-offset: -4px; }
.audiobook-controls > input[type="range"] { width: 100%; }
</style>
