<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from "vue";
import { stepAtTime, type Chapter } from "./guide";

const props = defineProps<{ chapter: Chapter; index: number; figures: Record<string, string> }>();
const emit = defineEmits<{ step: [index: number]; read: [] }>();
const tracks = import.meta.glob<string>("./narration/*.mp3", { eager: true, query: "?url", import: "default" });
const audio = ref<HTMLAudioElement>();
const failed = ref(false);
const clock = ref(props.chapter.steps[props.index].at);
const scene = computed(() => {
  const step = props.chapter.steps[stepAtTime(props.chapter, clock.value)];
  const time = clock.value - step.at;
  return step.scenes.reduce((last, next) => next.offset <= time ? next : last);
});

function sync() {
  if (!audio.value || audio.value.seeking) return;
  clock.value = audio.value.currentTime;
  const index = stepAtTime(props.chapter, clock.value);
  if (index !== props.index) emit("step", index);
}

function seek(index: number, play = true) {
  const el = audio.value;
  if (!el) return;
  clock.value = props.chapter.steps[index].at;
  el.currentTime = clock.value;
  if (play) {
    el.play().catch(() => {
      // Native controls remain available when the browser requires a user gesture.
      if (el.error) failed.value = true;
    });
  }
}

function pause() { audio.value?.pause(); }
onBeforeUnmount(pause);
defineExpose({ seek, pause });
</script>

<template>
  <div class="demo">
    <template v-if="!failed">
      <strong>{{ scene.label }}</strong>
      <div class="stage">
        <div class="still">
          <img :src="figures['./figures/' + scene.figure + '.webp']" :alt="scene.label" />
          <i v-if="'point' in scene && scene.point" :style="{ left: scene.point[0] + '%', top: scene.point[1] + '%' }" aria-hidden="true" />
        </div>
      </div>
      <audio ref="audio" controls preload="metadata" :aria-label="chapter.title + '演示解说'"
        :src="tracks['./narration/' + chapter.id + '.mp3']"
        @error="failed = true" @timeupdate="sync" @seeked="sync" />
    </template>
    <div v-else role="alert">演示解说暂时无法播放。<button type="button" @click="emit('read')">查看图文版</button></div>
  </div>
</template>

<style scoped>
.demo {
  background: #122e2a; color: white; padding: 8px 10px;
  display: flex; flex-direction: column; gap: 8px; align-items: center;
  min-height: 0; box-sizing: border-box; justify-content: center;
}
strong { font-size: 16px; line-height: 1.4; text-align: center; }
.stage { flex: 1; min-height: 0; width: 100%; display: flex; align-items: center; justify-content: center; }
.still { position: relative; max-height: 100%; max-width: 100%; display: flex; }
img { display: block; width: auto; max-width: 100%; height: auto; object-fit: contain; border-radius: 8px; }
i {
  position: absolute; border-radius: 50%; width: 26px; height: 26px; transform: translate(-50%,-50%);
  border: 3px solid #f59d12; box-shadow: 0 0 0 2px #fff, 0 0 0 7px #f59d1233;
}
audio { display: block; flex: none; width: 100%; height: 44px; max-width: 480px; }
button { min-height: 44px; font: inherit; text-decoration: underline; color: white; background: none; border: none; }
</style>
