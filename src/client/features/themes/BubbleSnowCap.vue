<script setup lang="ts">
import { computed } from "vue";

const props = defineProps<{ messageId: number }>();
// Shallow rounded banks sit across the actual bubble edge. Unlike stretched
// shaded cutouts these have no folded underside or detached second snow patch.
const banks = [
  "M0 9 Q3 5 12 6 Q20 1 33 4 Q42 2 54 5 Q69 3 80 6 Q95 5 106 7 Q121 3 135 5 Q147 0 161 4 Q174 2 187 6 Q201 4 213 7 Q232 5 240 9 L240 12 Q217 13 195 11 Q176 12 156 11 Q137 13 117 11 Q98 13 77 11 Q57 12 37 11 Q15 13 0 12Z",
  "M0 9 Q9 6 21 7 Q37 4 50 6 Q66 2 78 4 Q91 1 103 5 Q117 3 129 6 Q147 4 163 7 Q180 5 194 7 Q207 2 220 5 Q235 4 240 9 L240 12 Q220 13 199 11 Q180 12 159 11 Q136 13 114 11 Q91 12 72 11 Q54 13 34 11 Q15 12 0 12Z",
  "M0 9 Q5 4 18 5 Q32 2 43 5 Q58 4 71 7 Q85 5 99 7 Q115 2 131 5 Q146 2 160 5 Q176 3 190 6 Q207 5 218 7 Q234 6 240 9 L240 12 Q221 12 201 11 Q178 13 157 11 Q137 12 116 11 Q97 13 76 11 Q56 13 35 11 Q15 12 0 12Z"
];
const snow = computed(() => {
  const bits = Math.imul(props.messageId ^ (props.messageId >>> 16), 0x45d9f3b) >>> 0;
  return { path: banks[bits % banks.length], height: `${10 + (bits >>> 8) % 3}px` };
});
</script>

<template>
  <span aria-hidden="true" class="bubble-snow-cap" :style="{ height: snow.height }">
    <svg viewBox="0 0 240 14" preserveAspectRatio="none" focusable="false">
      <path :d="snow.path" fill="#fffdf6" />
    </svg>
  </span>
</template>

<style scoped>
.bubble > .bubble-snow-cap, .preview-message > .bubble-snow-cap {
  position: absolute; z-index: 2; top: -5px; left: 2px; right: 2px;
  pointer-events: none; user-select: none;
}
.bubble-snow-cap svg { display: block; width: 100%; height: 100%; overflow: visible; }
</style>
