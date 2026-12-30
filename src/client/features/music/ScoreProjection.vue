<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref, watch } from "vue";
import { ChevronLeft, ChevronRight, Maximize, X } from "lucide-vue-next";
import type { ScoreEditionPage, ScoreStep } from "@shared/scoreEdition";
import AppModal from "../../components/ui/AppModal.vue";
import { getToken } from "../../api";
import { renderRow, shiftRow } from "./scoreLayout";

const props = defineProps<{ scoreId: number; page: ScoreEditionPage; order: ScoreStep[]; verse: number; start: number }>();
const emit = defineEmits<{ close: [] }>();
const screen = ref<HTMLElement>();
const raw = ref(false);
const hint = ref("");
const cursor = ref(Math.min(props.start, Math.max(0, props.order.length - 4)));
const motion = ref("");
watch(cursor, (next, previous) => {
  motion.value = Math.abs(next - previous) === 2 ? (next > previous ? "forward" : "backward") : "";
});
const ending = computed(() => props.order.slice(cursor.value, cursor.value + 4)
  .map(step => props.page.melody[step.measure - 1].ending).find(Boolean));
const first = computed(() => props.order[cursor.value]);
const measure = computed(() => props.page.melody[first.value.measure - 1]);
const rows = computed(() => [cursor.value, cursor.value + 2].filter(offset => offset < props.order.length));
const imageUrl = computed(() => `/api/music/scores/${props.scoreId}/pages/${props.page.id}?token=${encodeURIComponent(getToken())}`);
const crops = computed(() => props.page.grid.flatMap(([top, bottom, , bars]) =>
  bars.slice(1).map((right, i) => [bars[i] - 4, top, right - bars[i] + 8, bottom - top].join(" "))));
function step(delta: number) {
  cursor.value = shiftRow(cursor.value, delta, props.order.length);
}
async function fullscreen() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await screen.value?.requestFullscreen();
  } catch { hint.value = "当前设备不支持全屏"; }
}
function key(event: KeyboardEvent) {
  if (event.altKey || event.metaKey || event.ctrlKey) return;
  if ([" ", "ArrowRight", "ArrowDown", "PageDown"].includes(event.key)) step(1);
  else if (["ArrowLeft", "ArrowUp", "PageUp"].includes(event.key)) step(-1);
  else if (event.key === "Home") cursor.value = 0;
  else if (event.key === "End") cursor.value = Math.max(0, props.order.length - 4);
  else if (event.key.toLowerCase() === "f") void fullscreen();
  else return;
  event.preventDefault();
  event.stopPropagation();
}
onMounted(() => window.addEventListener("keydown", key, true));
onBeforeUnmount(() => window.removeEventListener("keydown", key, true));
</script>

<template>
  <AppModal :open="true" size="medium" class="projection-shell" content-class="projection-panel" aria-label="四小节投影" @close="emit('close')">
    <div ref="screen" class="projection-screen">
      <header>
        <strong>{{ page.displayTitle }}</strong>
        <span v-if="ending">第 {{ ending }} 结尾</span>
        <span>{{ first.key || measure.key || page.key }}　{{ measure.meter || page.meter }} {{ page.tempo ? '♩ ' + page.tempo : '' }}</span>
        <button type="button" aria-label="退出投影" @click="emit('close')"><X /></button>
      </header>
      <div class="projection-music" @click="step(1)">
        <div :key="cursor" class="projection-rows" :class="motion">
          <template v-for="offset in rows" :key="offset">
            <svg v-if="!raw" viewBox="0 0 1920 440" role="img" :aria-label="'原谱第 ' + order[offset].measure + ' 小节起'" v-html="renderRow(page, order, offset, 2, verse)" />
            <svg v-else viewBox="0 0 1920 440">
              <svg v-for="(q, i) in order.slice(offset, offset + 2)" :key="i" :x="960 * i" width="950" height="440" :viewBox="crops[q.measure - 1]">
                <image :href="imageUrl" :width="page.width" :height="page.height" style="filter: invert(1)" @error="hint = '原图加载失败，请切回简谱'" />
              </svg>
            </svg>
          </template>
        </div>
      </div>
      <footer>
        <button type="button" aria-label="上一行" :disabled="!cursor" @click="step(-1)"><ChevronLeft /></button>
        <span aria-live="polite">{{ cursor + 1 }}–{{ Math.min(cursor + 4, order.length) }} / {{ order.length }}</span>
        <button type="button" aria-label="下一行" :disabled="cursor + 4 >= order.length" @click="step(1)"><ChevronRight /></button>
        <button v-if="crops.length && crops.length === page.melody.length" type="button" @click="raw = !raw">{{ raw ? '简谱' : '原图' }}</button>
        <button v-if="screen?.requestFullscreen" type="button" aria-label="切换全屏" @click="fullscreen"><Maximize :size="18" /></button>
        <span v-if="hint" role="status">{{ hint }}</span>
      </footer>
    </div>
  </AppModal>
</template>

<style scoped>
.projection-shell.modal-shell { padding: 0; background: #101e26; }
:deep(.projection-panel) { width: 100%; height: 100%; max-height: none; display: block; border-radius: 0; }
.projection-screen { background: #101e26; color: #fffdf8; width: 100%; height: 100%; display: grid; grid-template-rows: auto minmax(0, 1fr) auto; padding: var(--safe-top, 0px) max(6px, env(safe-area-inset-right)) var(--safe-bottom, 0px) max(6px, env(safe-area-inset-left)); }
header, footer { display: flex; align-items: center; gap: 10px; padding: 6px; }
header { color: #8edbca; font-size: clamp(14px, 2vw, 34px); }
header strong { flex: 1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: white; }
footer { justify-content: center; font-variant-numeric: tabular-nums; flex-wrap: wrap; }
button { border: 0; display: inline-flex; align-items: center; justify-content: center; color: inherit; background: #ffffff19; font: inherit; border-radius: 8px; min-height: 36px; min-width: 40px; cursor: pointer; }
button:disabled { opacity: .35; }
.projection-music { min-height: 0; overflow: hidden; display: grid; cursor: pointer; }
.projection-rows { min-height: 0; display: grid; grid-template-rows: repeat(2, minmax(0, 1fr)); }
.projection-rows > svg { width: 100%; height: 100%; }
@media (prefers-reduced-motion: no-preference) { .forward, .backward { animation: enter-row .22s ease-out; } .backward { --offset: -50%; } }
@keyframes enter-row { from { transform: translateY(var(--offset, 50%)); } }
@media (orientation: portrait) { .projection-rows { height: 48vw; align-self: center; } }
</style>
