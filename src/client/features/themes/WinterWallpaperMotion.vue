<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";
import { observeDecorationVisibility } from "../../components/decorations/decorationVisibility";
import { winterSceneFrame } from "./winterScene";

const host = ref<HTMLElement | null>(null);
const visible = ref(false);
const frameStyle = ref({ left: "0px", top: "0px", transform: "scale(1)" });
let dispose: (() => void) | undefined;

// Centres sampled from the existing painted bulbs, rather than new lights.
const lights = [
  [1440, 433], [1457, 436], [1469, 439], [1478, 440],
  [1440, 497], [1448, 502], [1464, 509], [1472, 511],
  [1383, 557], [1406, 564], [1417, 562], [1437, 564],
  [1417, 663], [1435, 668], [1445, 668], [1468, 663],
  [1352, 711], [1360, 712], [1455, 708], [1474, 705]
];

onMounted(() => {
  const element = host.value;
  const pane = element?.parentElement;
  if (!element || !pane) return;
  const resize = () => {
    const position = getComputedStyle(pane).getPropertyValue("--wallpaper-position").trim().split(/\s+/)[0];
    const positionX = position.endsWith("%") ? parseFloat(position) / 100 : .5;
    const frame = winterSceneFrame(pane.clientWidth, pane.clientHeight, positionX);
    frameStyle.value = { left: `${frame.left}px`, top: `${frame.top}px`, transform: `scale(${frame.scale})` };
  };
  const observer = new ResizeObserver(resize);
  observer.observe(pane);
  resize();
  const stopVisibility = observeDecorationVisibility(element, value => { visible.value = value; });
  dispose = () => { observer.disconnect(); stopVisibility(); };
});
onBeforeUnmount(() => dispose?.());
</script>

<template>
  <div ref="host" class="winter-wallpaper-motion" aria-hidden="true">
    <div v-if="visible" class="winter-scene-plane" :style="frameStyle">
      <i v-for="([x, y], index) in lights" :key="index" class="winter-tree-light"
        :style="{ left: `${x}px`, top: `${y}px`, animationDelay: `${-index * .73}s`, animationDuration: `${3.2 + (index % 4) * .6}s` }"></i>
    </div>
  </div>
</template>

<style scoped>
.winter-wallpaper-motion {
  position: absolute; grid-area: 1 / 1 / -1 / -1; inset: 0;
  overflow: hidden; pointer-events: none; z-index: 0; contain: strict;
}
.winter-scene-plane {
  position: absolute; width: 1536px; height: 1024px; transform-origin: 0 0;
}
.winter-tree-light {
  position: absolute; width: 23px; height: 23px; margin: -11.5px 0 0 -11.5px;
  border-radius: 50%; mix-blend-mode: screen;
  background: radial-gradient(circle, #fffce3 0 7%, #ffe5a8e8 12%, #ffce7970 30%, #ffb74720 52%, transparent 72%);
  animation: winter-tree-glimmer 4s ease-in-out infinite;
}
@keyframes winter-tree-glimmer {
  0%, 100% { opacity: .05; transform: scale(.7); }
  45%, 58% { opacity: 1; transform: scale(1.15); }
}
@media (prefers-reduced-motion: reduce) {
  .winter-wallpaper-motion { display: none; }
  .winter-tree-light { animation: none; }
}
</style>
