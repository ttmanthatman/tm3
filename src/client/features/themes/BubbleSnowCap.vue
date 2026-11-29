<script setup lang="ts">
import { computed } from "vue";
import powder from "./snow-powder.webp";
import rolled from "./snow-rolled.webp";
import trail from "./snow-trail.webp";
import tuft from "./snow-tuft.webp";
import wind from "./snow-wind.webp";

const props = defineProps<{ messageId: number }>();
const banks = [rolled, wind, powder, trail];

// A message keeps its own snow after virtualization, reload and theme changes.
// Mix consecutive IDs so neighbouring banks don't gradually step through sizes.
const snow = computed(() => {
  const bits = Math.imul(props.messageId ^ (props.messageId >>> 16), 0x45d9f3b) >>> 0;
  const bank = banks[bits % banks.length];
  const width = 52 + (bits >>> 8) % 32;
  const height = 11 + (bits >>> 18) % 6;
  const tuftWidth = 8 + (bits >>> 13) % 15;
  return {
    height: height + "px",
    backgroundImage: `url("${bank}"), url("${tuft}")`,
    backgroundSize: `min(${width}%, ${96 + bits % 45}px) 100%, min(${tuftWidth}%, 34px) ${34 + bits % 22}%`,
    backgroundPosition: `${(bits >>> 23) % 11}% bottom, ${92 + bits % 9}% 80%`,
    transform: (bits >>> 11) % 2 ? "scaleX(-1)" : undefined
  };
});
</script>

<template>
  <span aria-hidden="true" class="bubble-snow-cap" :style="snow"></span>
</template>

<style scoped>
.bubble > .bubble-snow-cap, .preview-message > .bubble-snow-cap {
  position: absolute; z-index: 2; top: -7px; left: -2px; right: -2px;
  pointer-events: none; user-select: none; background-repeat: no-repeat;
}
</style>
