<script setup lang="ts">
import type { ThemeResources } from "@shared/themePack";
import { computed } from "vue";

const props = defineProps<{ messageId: number; images: string[]; placement?: ThemeResources["capStyle"] }>();
// Stable per message, so scrolling/reloading never makes the snow jump.
// Each illustration has its own rounded silhouette and fully transparent ends.
const snow = computed(() => {
  let bits = Math.imul(props.messageId ^ (props.messageId >>> 16), 0x45d9f3b);
  bits = Math.imul(bits ^ (bits >>> 16), 0x45d9f3b) >>> 0;
  const fixed = props.placement;
  const width = fixed?.width ?? 48 + (bits >>> 4) % 47;
  const left = fixed ? { left: 0, center: (100 - width) / 2, right: 100 - width }[fixed.align]
    : 1 + (bits >>> 12) % (98 - width);
  const height = fixed?.height ?? 12 + (bits >>> 20) % 6;
  return {
    width: `${width}%`, left: `${left}%`, height: `${height}px`, top: `${3 - height}px`,
    backgroundImage: `url("${props.images[bits % props.images.length]}")`,
    transform: !fixed && bits % 2 ? "scaleX(-1)" : undefined
  };
});
</script>

<template>
  <span aria-hidden="true" class="bubble-snow-cap" :style="snow"></span>
</template>

<style scoped>
.bubble > .bubble-snow-cap, .preview-message > .bubble-snow-cap {
  position: absolute; z-index: 2; max-width: 460px;
  pointer-events: none; user-select: none;
  background-size: 100% 100%; background-repeat: no-repeat;
}
</style>
