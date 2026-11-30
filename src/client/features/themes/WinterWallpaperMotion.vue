<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";
import { observeDecorationVisibility } from "../../components/decorations/decorationVisibility";
import { winterSceneFrame } from "./winterScene";

const host = ref<HTMLElement | null>(null);
const visible = ref(false);
const frameStyle = ref({ left: "0px", top: "0px", transform: "scale(1)" });
let dispose: (() => void) | undefined;

// Centres sampled from the existing painted bulbs, rather than new lights.
const pineLights = [
  [1440, 433], [1457, 436], [1469, 439], [1478, 440],
  [1440, 497], [1448, 502], [1464, 509], [1472, 511],
  [1383, 557], [1406, 564], [1417, 562], [1437, 564],
  [1417, 663], [1435, 668], [1445, 668], [1468, 663],
  [1352, 711], [1360, 712], [1455, 708], [1474, 705]
];
const branchLights = [
  [185, 66], [202, 82], [372, 129], [424, 113], [478, 112],
  [511, 85], [545, 171], [518, 180], [495, 192], [451, 197],
  [397, 198], [352, 182], [262, 271], [310, 272], [340, 277],
  [649, 68], [670, 55], [732, 146], [776, 127]
];
const lights = [
  ...pineLights.map(([x, y]) => ({ x, y, tree: "pine" })),
  ...branchLights.map(([x, y]) => ({ x, y, tree: "sycamore" }))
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
      <i v-for="({ x, y, tree }, index) in lights" :key="index" class="winter-tree-light" :data-tree="tree"
        :style="{ left: `${x}px`, top: `${y}px`, '--light-delay': `${-index * .73}s`, '--light-duration': `${5.6 + (index % 4) * .6}s` }">
        <i class="winter-light-red"></i><i class="winter-light-green"></i>
      </i>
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
  border-radius: 50%;
  animation: winter-tree-glimmer var(--light-duration) ease-in-out var(--light-delay) infinite;
}
.winter-tree-light > i {
  position: absolute; inset: 0; border-radius: inherit;
  animation: var(--light-duration) ease-in-out var(--light-delay) infinite;
}
.winter-tree-light > .winter-light-red {
  background: radial-gradient(circle, #fff0e7 0 3%, #ff4038 10%, #fa2523d9 18%, #e72a3470 35%, #e5283420 55%, transparent 72%);
  animation-name: winter-light-red;
}
.winter-tree-light > .winter-light-green {
  background: radial-gradient(circle, #e9ffe4 0 3%, #56ff72 10%, #25e951d9 18%, #17ce5570 35%, #17ce5520 55%, transparent 72%);
  animation-name: winter-light-green;
}
@keyframes winter-tree-glimmer {
  0%, 100% { opacity: .05; transform: scale(.7); }
  25%, 38%, 65%, 78% { opacity: 1; transform: scale(1.15); }
  48%, 90% { opacity: .2; transform: scale(.8); }
}
@keyframes winter-light-red {
  0%, 38%, 100% { opacity: 1; }
  48%, 90% { opacity: 0; }
}
@keyframes winter-light-green {
  0%, 38%, 100% { opacity: 0; }
  48%, 90% { opacity: 1; }
}
@media (prefers-reduced-motion: reduce) {
  .winter-wallpaper-motion { display: none; }
  .winter-tree-light, .winter-tree-light > i { animation: none; }
}
</style>
