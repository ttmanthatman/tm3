<script setup lang="ts">
import type { WallpaperConfig } from "@shared/wallpaper";

defineProps<{ artwork?: boolean }>();
const config = defineModel<WallpaperConfig>({ required: true });

function change<K extends keyof WallpaperConfig>(key: K, value: WallpaperConfig[K]) {
  config.value = { ...config.value, [key]: value };
}
</script>

<template>
  <div class="wallpaper-display-controls">
    <label>壁纸显示方式
      <select :value="config.wallpaperFit" @change="change('wallpaperFit', ($event.target as HTMLSelectElement).value as WallpaperConfig['wallpaperFit'])">
        <option value="cover">填满（静止）</option>
        <template v-if="!artwork">
          <option value="contain">完整显示</option>
          <option value="stretch">拉伸</option>
          <option value="repeat">平铺</option>
        </template>
        <option value="pan">推拉摇移（随聊天滚动）</option>
      </select>
    </label>
    <div v-if="config.wallpaperFit === 'pan'" class="wallpaper-pan-controls">
      <label>初始画面中心 {{ Math.round(config.wallpaperPanFocusX * 100) }}%
        <input type="range" min="0" max="1" step="0.01" aria-label="壁纸初始画面中心" :value="config.wallpaperPanFocusX"
          @input="change('wallpaperPanFocusX', ($event.target as HTMLInputElement).valueAsNumber)" />
      </label>
      <label>初始方向
        <select :value="config.wallpaperPanDirection" aria-label="壁纸初始方向"
          @change="change('wallpaperPanDirection', ($event.target as HTMLSelectElement).value as WallpaperConfig['wallpaperPanDirection'])">
          <option value="left">向左</option>
          <option value="right">向右</option>
        </select>
      </label>
      <label>移动速度 {{ config.wallpaperPanSpeed.toFixed(2) }}×
        <input type="range" min="0.02" max="1" step="0.01" aria-label="壁纸移动速度" :value="config.wallpaperPanSpeed"
          @input="change('wallpaperPanSpeed', ($event.target as HTMLInputElement).valueAsNumber)" />
      </label>
      <small>滚动预览中的消息可试看移动效果。图片没有横向余量时保持静止。</small>
    </div>
  </div>
</template>

<style scoped>
.wallpaper-display-controls { display: grid; gap: 10px; }
.wallpaper-display-controls label { display: grid; gap: 5px; }
</style>
