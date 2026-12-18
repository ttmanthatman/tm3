<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch, type CSSProperties } from "vue";
import { observeDecorationVisibility } from "../../components/decorations/decorationVisibility";
import { beijingClockTime, createBeijingClock } from "./beijingClock";
import type { WinterScene } from "./winterScenes";
import WinterTowerClock from "./WinterTowerClock.vue";

const props = defineProps<{ scene: WinterScene; frameStyle: CSSProperties; lightsEnabled: boolean }>();
const host = ref<HTMLElement | null>(null);
const visible = ref(false);
const time = ref(beijingClockTime(Date.now()));
const clock = createBeijingClock(value => { time.value = value; });
const hour = computed(() => Number(time.value.label.slice(0, 2)));
const layers = computed(() => props.scene.layers?.filter(layer => !layer.hours || layer.hours.includes(hour.value)));
const timed = computed(() => props.scene.clocks.length > 0 || !!props.scene.layers?.some(layer => layer.hours));
watch(() => visible.value && timed.value, active => clock.setActive(active));
let stopVisibility: (() => void) | undefined;
onMounted(() => {
  if (host.value) stopVisibility = observeDecorationVisibility(host.value, value => {
    visible.value = value;
  });
});
onBeforeUnmount(() => { stopVisibility?.(); clock.dispose(); });
</script>

<template>
  <div ref="host" class="winter-wallpaper-motion" aria-hidden="true" :data-orientation="scene.orientation" :data-symbol="scene.symbol">
    <div v-if="scene.sunlight" class="winter-sunlight"></div>
    <div v-if="visible" class="winter-scene-plane" :style="frameStyle">
      <div v-for="(layer, index) in layers" :key="layer.image + index" class="art-layer"
        :data-motion="lightsEnabled ? layer.motion : 'still'"
        :style="{ left: layer.x + 'px', top: layer.y + 'px', width: layer.width + 'px', height: layer.height + 'px', opacity: layer.opacity }">
        <img :src="layer.image" alt="" :style="{ animationDuration: layer.duration + 's' }" />
      </div>
      <template v-if="lightsEnabled">
        <i v-for="({ x, y, tree }, index) in scene.lights" :key="index" class="winter-tree-light" :data-tree="tree"
          :style="{ left: `${x}px`, top: `${y}px`, '--light-delay': `${-index * .73}s`, '--light-duration': `${5.6 + (index % 4) * .6}s` }">
          <i class="winter-light-red"></i><i class="winter-light-green"></i>
        </i>
      </template>
      <svg v-if="scene.towerTip" class="winter-tower-symbol" viewBox="0 0 100 100" :data-symbol="scene.symbol"
        :style="{ left: `${scene.towerTip.x}px`, top: `${scene.towerTip.y}px`, width: `${scene.towerTip.width}px`, height: `${scene.towerTip.height}px` }">
        <path v-if="scene.symbol === 'cross'" d="M50 12 V92 M20 40 H80" fill="none" stroke="#d84a43" stroke-width="11" stroke-linecap="round" />
        <polygon v-else points="50,5 61,37 95,39 68,60 78,93 50,73 22,93 32,60 5,39 39,37" fill="#862632" stroke="#68202a" stroke-width="2" />
      </svg>
      <WinterTowerClock v-for="(face, index) in scene.clocks" :key="index" :face="face" :time="time" />
    </div>
  </div>
</template>

<style scoped>
.winter-wallpaper-motion {
  position: absolute; grid-area: 1 / 1 / -1 / -1; inset: 0;
  overflow: hidden; pointer-events: none; z-index: 0; contain: strict;
}
/* The light enters from the visible corner, even when cover crops the treetop. */
.winter-sunlight, .winter-sunlight::before {
  position: absolute;
  inset: 0;
}
.winter-sunlight {
  background:
    radial-gradient(ellipse 55% 66% at 6% 3%, #fffcebfa, #ffe49d91 18%, #ffd48538 45%, transparent 85%),
    linear-gradient(160deg, #ffcf781a, transparent 62%, #ffd07826);
}
.winter-sunlight::before {
  content: "";
  background: conic-gradient(from 90deg at 5% 2%,
    transparent 9deg, #fff5c629 14deg, transparent 16deg,
    #fff4bf88 23deg, #fffbe6a6 24deg, transparent 27deg,
    #fff7d97a 31deg, transparent 38deg,
    #ffedbc40 40deg, transparent 42deg,
    #fff2bc99 50deg, transparent 54deg,
    #fffbea52 57deg, transparent 64deg, #ffefbc45 71deg, transparent 74deg);
  filter: blur(3px);
  mask-image: radial-gradient(ellipse 70% 85% at 5% 2%, #000 5%, #0009 46%, transparent 88%);
}
.winter-scene-plane {
  position: absolute; transform-origin: 0 0;
}
.winter-tower-symbol {
  position: absolute; overflow: visible; transform: translate(-50%, -100%);
}
.winter-tower-symbol[data-symbol="cross"] { filter: drop-shadow(0 0 2px #e9414170); }
.winter-tree-light {
  position: absolute; width: 18px; height: 18px; margin: -9px 0 0 -9px;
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
.art-layer { position: absolute; transform: translate(-50%, -50%); }
.art-layer img { display: block; width: 100%; height: 100%; animation: none ease-in-out infinite; }
.art-layer[data-motion="float"] img { animation-name: art-float; }
.art-layer[data-motion="pulse"] img { animation-name: art-pulse; }
.art-layer[data-motion="spin"] img { animation-name: art-spin; animation-timing-function: linear; }
.art-layer[data-motion="sway"] img { animation-name: art-sway; transform-origin: bottom; }
@keyframes art-float { 50% { transform: translateY(-14%); } }
@keyframes art-pulse { 50% { opacity: .25; } }
@keyframes art-spin { to { transform: rotate(360deg); } }
@keyframes art-sway { 25% { transform: rotate(-8deg); } 75% { transform: rotate(8deg); } }
@media (prefers-reduced-motion: reduce) {
  .art-layer[data-motion] img { animation-name: none; }
  .winter-tree-light { display: none; }
  .winter-tree-light, .winter-tree-light > i { animation: none; }
}
</style>
