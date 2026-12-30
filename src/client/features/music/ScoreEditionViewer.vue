<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from "vue";
import type { MusicScoreLibraryEntryDTO } from "@shared/types";
import type { ScoreEdition, ScoreStep } from "@shared/scoreEdition";
import { api, authHeaders } from "../../api";
import AppModal from "../../components/ui/AppModal.vue";
import { fetchBlobWithProgress, saveBlob } from "../files/transfer";
import { defaultOrder, parseOrder, renderRow } from "./scoreLayout";
import ScoreProjection from "./ScoreProjection.vue";

const props = defineProps<{ score: MusicScoreLibraryEntryDTO }>();
const emit = defineEmits<{ close: []; original: [index: number] }>();
const base = "/api/music/scores/" + props.score.id + "/edition/";
const lifetime = new AbortController();
const edition = shallowRef<ScoreEdition>();
const error = ref("");
const downloadBusy = ref(false);
const downloadError = ref("");
const columns = ref(window.innerWidth < 600 ? 2 : 3);
const verse = ref(0);
const pageIndex = ref(0);
const page = computed(() => edition.value?.pages[pageIndex.value]);
const lines = computed(() => Math.max(1, ...(edition.value?.pages ?? []).flatMap(p =>
  p.melody.flatMap(m => m.events.map(n => n.lyrics?.length ?? 0)))));
const custom = ref<Record<number, ScoreStep[]>>({});
const input = ref("");
const routeError = ref("");
const start = ref<number | null>(null);
const sheets = computed(() => edition.value?.pages.map(p => {
  const order = custom.value[p.id] ?? defaultOrder(p);
  const rows = Array.from({ length: Math.ceil(order.length / columns.value) }, (_, i) => {
    const offset = i * columns.value;
    return { offset, svg: renderRow(p, order, offset, columns.value, verse.value, true) };
  });
  return { p, order, rows };
}) ?? []);
function selectPage(index: number) {
  pageIndex.value = index;
  routeError.value = "";
  input.value = page.value ? custom.value[page.value.id]?.map(q => q.measure).join(",") ?? "" : "";
}
function applyOrder(reset = false) {
  const p = page.value;
  if (!p) return;
  try {
    const order = parseOrder(p, reset ? "" : input.value);
    if (order === p.playOrder || reset || !input.value.trim()) delete custom.value[p.id];
    else custom.value[p.id] = order;
    selectPage(pageIndex.value);
  } catch (e) { routeError.value = (e as Error).message; }
}
async function load() {
  error.value = "";
  try { edition.value = await api<ScoreEdition>(base + "view", { signal: lifetime.signal }); }
  catch (e) { if (!lifetime.signal.aborted) error.value = (e as Error).message; }
}
async function download(format: "master" | "musicxml" | "mid") {
  downloadBusy.value = true;
  downloadError.value = "";
  try {
    const blob = await fetchBlobWithProgress(base + format, { headers: authHeaders(), signal: lifetime.signal });
    saveBlob(blob, props.score.id + "." + (format === "master" ? "score.json" : format));
  } catch {
    if (!lifetime.signal.aborted) downloadError.value = "下载未完成，请重试";
  } finally { downloadBusy.value = false; }
}
function printScore() { window.print(); }
onMounted(load);
onBeforeUnmount(() => lifetime.abort());
</script>

<template>
  <AppModal :open="true" size="medium" class="edition-shell" content-class="edition-panel" :title="'歌谱整理稿 · #' + score.id" @close="emit('close')">
    <div v-if="error" class="edition-controls" role="alert">{{ error }} <button type="button" @click="load">重试</button></div>
    <div v-else-if="!page || !edition" class="edition-controls" role="status">正在加载整理稿…</div>
    <template v-else>
      <div class="edition-controls">
        <select v-if="edition.pages.length > 1" aria-label="投影页码" :value="pageIndex" @change="selectPage(Number(($event.target as HTMLSelectElement).value))">
          <option v-for="p in edition.pages" :key="p.id" :value="p.index">第 {{ p.index + 1 }} 页</option>
        </select>
        <button v-if="page.melody.length" type="button" class="project" @click="start = 0">四小节投影</button>
        <button type="button" @click="emit('original', pageIndex)">看原谱</button>
        <label v-if="page.melody.length">每行
          <select v-model.number="columns" aria-label="每行小节数"><option v-for="n in 6" :key="n" :value="n">{{ n }} 小节</option></select>
        </label>
        <select v-if="lines > 1" v-model.number="verse" aria-label="歌词行">
          <option :value="0">随反复换词</option><option :value="-1">多行对照</option>
          <option v-for="n in lines" :key="n" :value="n">第 {{ n }} 行词</option>
        </select>
        <button type="button" @click="printScore">整曲打印</button>
      </div>
      <main class="edition-body">
        <article v-for="sheet in sheets" :key="sheet.p.id" v-show="sheet.p.index === pageIndex" class="edition-sheet">
          <h2>{{ sheet.p.displayTitle }}</h2>
          <p>{{ [sheet.p.key, sheet.p.meter, sheet.p.tempo && '速度 ' + sheet.p.tempo, sheet.p.credits].filter(Boolean).join('　') }}</p>
          <template v-if="sheet.order.length">
            <p class="edition-guide">{{ sheet.p.melody.length }} 小节 · {{ custom[sheet.p.id] ? '临时顺序' : sheet.p.playOrder?.length ? '已预排反复' : '按原谱顺序' }} · 演唱 {{ sheet.order.length }} 小节</p>
            <button v-for="row in sheet.rows" :key="row.offset" type="button" class="edition-row" :aria-label="'从演唱第 ' + (row.offset + 1) + ' 小节投影'" @click="start = row.offset">
              <svg viewBox="0 0 1920 440" :style="{ width: Math.min(1, (sheet.order.length - row.offset) / columns) * 100 + '%' }" v-html="row.svg" />
            </button>
          </template>
          <template v-else><p v-for="(line, i) in sheet.p.lyrics.flat()" :key="i">{{ line }}</p></template>
          <p v-if="sheet.p.footer">{{ sheet.p.footer }}</p>
        </article>
        <details v-if="page.melody.length" class="edition-notes">
          <summary>调整本页演唱顺序</summary>
          <p>点任一谱行可从该行投影。空格或方向键翻行，F 全屏，Esc 退出。</p>
          <p>预排顺序　{{ defaultOrder(page).map(q => q.measure).join(' · ') }}</p>
          <p>自定顺序按整小节和第一行词演唱，可另选歌词行。只影响本次预览和打印。</p>
          <input v-model="input" type="text" aria-label="演唱顺序" placeholder="例如 1-8,1-4,9-16" @keydown.enter.prevent="applyOrder()" />
          <button type="button" @click="applyOrder()">应用</button>
          <button type="button" @click="applyOrder(true)">恢复预排</button>
          <p v-if="routeError" role="alert">{{ routeError }}</p>
        </details>
        <details class="edition-notes">
          <summary>{{ page.kind }} · 校订说明{{ page.inferredBars.length ? '（连线待核）' : '' }}</summary>
          <p v-if="page.inferredBars.length">连线待核小节　{{ page.inferredBars.join('、') }}</p>
          <p v-if="page.unitIssues.length">拍长差异小节　{{ page.unitIssues.join('、') }}</p>
          <p v-for="(note, i) in [...page.flags, ...page.dirText, ...edition.notes]" :key="i">{{ note }}</p>
        </details>
        <div class="edition-controls">
          <span>下载整曲</span>
          <button type="button" :disabled="downloadBusy" @click="download('master')">JSON 母版</button>
          <template v-if="sheets.some(s => s.order.length)">
            <button type="button" :disabled="downloadBusy" @click="download('musicxml')">MusicXML</button>
            <button type="button" :disabled="downloadBusy" @click="download('mid')">MIDI</button>
          </template>
          <span v-if="downloadError" role="alert">{{ downloadError }}</span>
        </div>
      </main>
    </template>
  </AppModal>
  <ScoreProjection v-if="page && start !== null" :score-id="score.id" :page="page" :order="sheets[pageIndex].order" :verse="verse" :start="start" @close="start = null" />
</template>

<style scoped>
:deep(.edition-panel) { width: min(1050px,100%); height: 100%; max-height: 100%; grid-template-rows: auto auto minmax(0,1fr); background: #f5f4ef; color: #233844; }
.edition-controls { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; padding: 10px 12px; font-size: 14px; }
.edition-controls label { display: flex; gap: 6px; align-items: center; }
.edition-controls button, .edition-notes button, select, input { background: white; color: #204e50; border: 1px solid #c2d4d0; padding: 7px; border-radius: 7px; cursor: pointer; font: inherit; max-width: 100%; }
button.project { background: #16665b; color: white; border-color: #16665b; }
.edition-body { min-height: 0; overflow: auto; overscroll-behavior: contain; overflow-wrap: anywhere; }
.edition-sheet { padding: 12px 0; background: white; }
.edition-sheet h2, .edition-sheet p { margin: 6px 12px; text-align: center; }
.edition-sheet p { font-size: 14px; }
.edition-guide { color: #567570; }
.edition-row { display: block; width: 100%; padding: 0; border: 0; background: transparent; text-align: left; cursor: pointer; break-inside: avoid; }
.edition-row:hover { background: #eef6f4; }
.edition-row svg { display: block; }
.edition-notes { padding: 14px; font-size: 14px; border-bottom: 1px solid #0001; }
summary { cursor: pointer; }
@media (max-height: 480px) { .edition-controls { padding: 4px; gap: 4px; } }
</style>
<style>
@media print {
  body:has(.edition-shell) > :not(.edition-shell), .edition-shell .modal-head, .edition-shell .edition-controls, .edition-shell .edition-notes, .edition-shell .edition-guide { display: none !important; }
  html:has(.edition-shell), body:has(.edition-shell), .edition-shell.modal-shell, .edition-shell .edition-panel, .edition-body, .edition-sheet {
    display: block !important; position: static !important; width: 100% !important; height: auto !important; max-height: none !important; overflow: visible !important; padding: 0 !important; background: white !important;
  }
}
</style>
