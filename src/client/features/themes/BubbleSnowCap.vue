<script setup lang="ts">
import { computed } from "vue";
import drift1 from "./snow-drift-1.webp";
import drift2 from "./snow-drift-2.webp";
import drift3 from "./snow-drift-3.webp";
import drift4 from "./snow-drift-4.webp";
import drift5 from "./snow-drift-5.webp";
import drift6 from "./snow-drift-6.webp";

const props = defineProps<{ messageId: number }>();
const drifts = [drift1, drift2, drift3, drift4, drift5, drift6];
// Stable per message, so scrolling/reloading never makes the snow jump.
// Each illustration has its own rounded silhouette and fully transparent ends.
const snow = computed(() => {
  let bits = Math.imul(props.messageId ^ (props.messageId >>> 16), 0x45d9f3b);
  bits = Math.imul(bits ^ (bits >>> 16), 0x45d9f3b) >>> 0;
  const width = 48 + (bits >>> 4) % 47;
  const left = 1 + (bits >>> 12) % (98 - width);
  const height = 12 + (bits >>> 20) % 6;
  return {
    width: `${width}%`, left: `${left}%`, height: `${height}px`, top: `${3 - height}px`,
    backgroundImage: `url("${drifts[bits % drifts.length]}")`,
    transform: bits % 2 ? "scaleX(-1)" : undefined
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
