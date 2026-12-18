<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";
import { observeDecorationVisibility } from "../../components/decorations/decorationVisibility";

defineProps<{ image: string; seconds?: number }>();
const host = ref<HTMLElement | null>(null);
const visible = ref(false);
let stopObserving: (() => void) | undefined;
onMounted(() => {
  if (host.value) stopObserving = observeDecorationVisibility(host.value, value => { visible.value = value; });
});
onBeforeUnmount(() => stopObserving?.());
</script>

<template>
  <div ref="host" class="skin-snowfall" :style="{ '--particle': 'url(' + image + ')', '--near-time': seconds && seconds + 's', '--far-time': seconds && seconds * 1.6 + 's' }" aria-hidden="true">
    <template v-if="visible">
      <i class="snow-sheet snow-far"></i>
      <i class="snow-sheet snow-near"></i>
    </template>
  </div>
</template>

<style scoped>
/* An absolutely positioned grid child stays inside the message viewport, clear
   of the blurred header and composer. Only the cached textures move. */
.chat-pane > .skin-snowfall {
  position: absolute; grid-row: 6; grid-column: 1; inset: 0; z-index: 0;
  overflow: hidden; contain: strict; pointer-events: none;
}
.snow-sheet {
  position: absolute; inset: calc(0px - var(--tile-height)) -16px 0;
  background: var(--particle) repeat left top / var(--tile-width) var(--tile-height);
  animation: park-snow var(--duration) linear infinite;
  will-change: transform;
}
.snow-near { --tile-width: 295px; --tile-height: 196px; --duration: var(--near-time, 7.5s); --sway: 16px; opacity: .75; }
.snow-far { --tile-width: 223px; --tile-height: 149px; --duration: var(--far-time, 12s); --sway: -12px; opacity: .42; animation-delay: -7s; }
@keyframes park-snow {
  from { transform: translate3d(0, 0, 0); }
  48% { transform: translate3d(var(--sway), calc(var(--tile-height) * .48), 0); }
  to { transform: translate3d(0, var(--tile-height), 0); }
}
@media (max-width: 760px), (pointer: coarse) {
  .snow-far { will-change: auto; }
}
@media (prefers-reduced-motion: reduce) {
  .chat-pane > .skin-snowfall { display: none; }
  .snow-sheet { animation: none; will-change: auto; }
}
</style>
