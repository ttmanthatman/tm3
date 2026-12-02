<script setup lang="ts">
import { computed } from "vue";
import type { AppearanceDTO } from "@shared/types";
const fit = defineModel<AppearanceDTO["wallpaperFit"]>("fit", { required: true });
const focus = defineModel<number>("focus", { required: true });
const direction = defineModel<"left" | "right">("direction", { required: true });
const speed = defineModel<number>("speed", { required: true });
const winterFit = computed({ get: () => fit.value === "pan" ? "pan" : "cover", set: (value: string) => { fit.value = value === "pan" ? "pan" : "cover"; } });
</script>

<template>
  <div class="winter-wallpaper-controls">
    <label>冬夜壁纸显示方式
      <select v-model="winterFit"><option value="cover">填满（静止）</option><option value="pan">推拉摇移（随聊天滚动）</option></select>
    </label>
    <div v-if="winterFit === 'pan'" class="wallpaper-pan-controls">
      <label>初始画面中心 {{ Math.round(focus * 100) }}%<input v-model.number="focus" aria-label="冬夜壁纸初始画面中心" type="range" min="0" max="1" step="0.01" /></label>
      <label>初始方向<select v-model="direction" aria-label="冬夜壁纸初始方向"><option value="left">向左</option><option value="right">向右</option></select></label>
      <label>移动速度 {{ speed.toFixed(2) }}×<input v-model.number="speed" aria-label="冬夜壁纸移动速度" type="range" min="0.02" max="1" step="0.01" /></label>
      <small>上下滚动聊天时，整张壁纸随之平移；灯光与时钟保持对齐。画面没有横向余量时保持静止。</small>
    </div>
  </div>
</template>
