<script setup lang="ts">
import { Columns2, Maximize2, Minimize2, PanelsTopLeft, Play, Rows2, Settings2, Share2 } from "lucide-vue-next";
import { MAX_BIBLE_PANES, type BibleSplitOrientation } from "../../bibleSplitLayout";

defineProps<{
  inline: boolean;
  compact: boolean;
  study?: boolean;
  split?: boolean;
  splitAvailable?: boolean;
  showPlay: boolean;
  paneCount: number;
  canShare: boolean;
  allowColumns: boolean;
  orientation: BibleSplitOrientation;
}>();
const emit = defineEmits<{
  play: [];
  preferences: [];
  add: [];
  orient: [];
  share: [];
  toggleFullscreen: [];
}>();
</script>

<template>
  <div class="bible-topbar-actions" :class="{ inline, compact, study }" @pointerdown.stop>
    <button
      v-if="showPlay"
      type="button"
      class="bible-resource-link"
      aria-label="播放有声圣经"
      title="播放有声圣经"
      @click="emit('play')"
    ><Play :size="19" /></button>
    <button type="button" class="bible-resource-link" aria-label="圣经偏好设置" title="偏好设置" @click="emit('preferences')"><Settings2 :size="19" /></button>
    <button
      type="button"
      class="bible-resource-link"
      :disabled="paneCount >= MAX_BIBLE_PANES"
      :aria-label="paneCount >= MAX_BIBLE_PANES ? '已达到四窗格上限' : '添加圣经阅读窗格'"
      :title="paneCount >= MAX_BIBLE_PANES ? '最多四个窗格' : '添加阅读窗格'"
      @click="emit('add')"
    ><PanelsTopLeft :size="19" /></button>
    <button
      v-if="canShare && paneCount > 1 && allowColumns"
      type="button"
      class="bible-resource-link"
      :aria-label="orientation === 'columns' ? '改为上下分屏' : '改为左右分屏'"
      :title="orientation === 'columns' ? '上下分屏' : '左右分屏'"
      @click="emit('orient')"
    ><Rows2 v-if="orientation === 'columns'" :size="19" /><Columns2 v-else :size="19" /></button>
    <button
      v-if="canShare"
      type="button"
      class="bible-resource-link"
      aria-label="分享当前阅读窗格到聊天室"
      title="分享打开的圣经"
      @click="emit('share')"
    ><Share2 :size="19" /></button>
    <button v-if="splitAvailable" type="button" class="bible-topbar-button layout-control" :aria-label="split ? '圣经全屏' : '缩小圣经，恢复分屏'" :title="split ? '圣经全屏' : '恢复分屏'" @click="emit('toggleFullscreen')"><Maximize2 v-if="split" :size="20" /><Minimize2 v-else :size="20" /></button>
  </div>
</template>

<style scoped>
.bible-topbar-actions { grid-column: 3; grid-row: 1; display: flex; align-items: center; gap: 10px; color: var(--skin-header-text, #725537); }
.bible-topbar-actions.compact { gap: 5px; }
.bible-topbar-actions.inline { gap: 2px; }
button { flex: none; width: 36px; height: 36px; padding: 0; display: grid; place-items: center; border: 0; border-radius: 8px; color: inherit; background: rgba(128, 97, 63, .09); cursor: pointer; }
.compact button { width: 32px; height: 32px; }
.inline button, .layout-control { background: transparent; }
.study { color: inherit; }
.study button { background: #ffffff18; }
button:disabled { opacity: .36; cursor: not-allowed; }
button:enabled:hover { background: rgba(128, 97, 63, .16); }
</style>
