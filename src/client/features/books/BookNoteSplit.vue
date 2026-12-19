<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from "vue";
import { BookOpenText, Check, ChevronLeft, ChevronRight, List, Minus, Plus, NotebookPen, SquarePen, X } from "lucide-vue-next";
import type { BookReadingGuide } from "@shared/bookReadingGuide";
import { BOOK_NOTE_TEXT_MAX, type BookNoteDTO } from "@shared/bookNotes";
import { getAppViewportHeight, readAppViewport, subscribeAppViewport } from "../../viewport";
import BookNoteContent from "./BookNoteContent.vue";
import { nearestPassage, placeNoteCards, visibleNoteAnchors, type NoteAnchor } from "./bookNoteSplit";
import type { useBookNoteHighlights } from "./useBookNoteHighlights";
import { useBookMarginEdits } from "./useBookMarginEdits";
import { createBookReadingGuideLayout, type GuideAnchor } from "./bookReadingGuideLayout";
import { fetchBookReadingGuide } from "./bookNotesClient";

const props = defineProps<{
  bookId: number;
  source: ReturnType<typeof useBookNoteHighlights>;
  stage: HTMLElement;
  topBar: HTMLElement;
  bottomBar: HTMLElement;
  chrome: boolean;
  active: boolean;
  width: number;
}>();
const emit = defineEmits<{ close: []; library: []; edit: [note: BookNoteDTO]; resize: [percent: number] }>();
const { documents, notes, layout, saved, loading, error } = props.source;
const { edits, change, flush, flushAll, discard } = useBookMarginEdits(saved);
const layer = ref<HTMLElement>();
const list = ref<HTMLElement>();
const focused = ref("");
// Preserve whitespace and the caret while the API trims saved text.
const typing = ref("");
function content(note: BookNoteDTO) {
  return focused.value === note.id ? typing.value : edits.get(note.id)?.text ?? note.text;
}
function begin(note: BookNoteDTO) {
  typing.value = edits.get(note.id)?.text ?? note.text;
  focused.value = note.id;
}
function input(note: BookNoteDTO, event: Event) {
  typing.value = (event.target as HTMLTextAreaElement).value;
  if (!(event as InputEvent).isComposing) change(note, typing.value);
}
const hovered = ref("");
const guideOpen = ref(false);
const guide = shallowRef<BookReadingGuide | null>(null);
const guideLoading = ref(false);
const guideError = ref(false);
const guideAnchors = shallowRef<GuideAnchor[]>([]);
let guideRequest = 0;
const guideLayout = computed(() => guide.value ? createBookReadingGuideLayout(guide.value) : null);
async function loadGuide() {
  const request = ++guideRequest;
  guideLoading.value = true;
  guideError.value = false;
  try {
    const result = await fetchBookReadingGuide(props.bookId);
    if (request === guideRequest) guide.value = result.guide;
  } catch {
    if (request === guideRequest) guideError.value = true;
  } finally {
    if (request === guideRequest) guideLoading.value = false;
  }
}
async function selectGuide(open: boolean) {
  if (guideOpen.value === open || (edits.size && !await finish())) return;
  guideOpen.value = open;
  hovered.value = manual.value = "";
  if (list.value) list.value.scrollTop = 0;
  if (open && !guide.value && !guideLoading.value && !guideError.value) void loadGuide();
  schedule();
}
const anchors = shallowRef<NoteAnchor[]>([]);
const inset = ref({ top: 0, bottom: 0 });
const stacked = ref(false);
const manual = ref("");
const readingLine = ref(0);
const passages = computed(() => guideOpen.value ? guideAnchors.value : anchors.value);
const selected = computed(() => {
  if (!guideOpen.value && focused.value) return focused.value;
  if (manual.value && passages.value.some(item => item.id === manual.value)) return manual.value;
  return nearestPassage(passages.value, readingLine.value);
});
function choose(id: string) {
  manual.value = id;
  if (!stacked.value) reveal(id);
}
function stepPassage(step: number) {
  const index = passages.value.findIndex(item => item.id === selected.value);
  const next = passages.value[(index + step + count.value) % count.value];
  if (next) choose(next.id);
}
function readSize(mode: string) {
  const value = Number(localStorage.getItem("book-margin-size-" + mode));
  return Number.isInteger(value) && value >= 14 && value <= 30 ? value : 16;
}
const sizes = ref({ notes: readSize("notes"), guide: readSize("guide") });
const mode = computed(() => guideOpen.value ? "guide" : "notes");
const size = computed(() => sizes.value[mode.value]);
function stepSize(step: number) {
  sizes.value[mode.value] = Math.min(30, Math.max(14, size.value + step));
  localStorage.setItem("book-margin-size-" + mode.value, String(size.value));
}
const listHeight = ref(0);
const listOffset = ref(0);
const scroll = ref(0);
const stageWidth = ref(0);
const minWidth = ref(24);
const lineEnd = ref(0);
const heights = ref(new Map<string, number>());
const byId = computed(() => new Map(notes.value.map(note => [note.id, note])));
const cards = computed(() => {
  const visible = new Map<string, NoteAnchor | null>();
  for (const anchor of anchors.value) {
    if (!stacked.value || anchor.id === selected.value) visible.set(anchor.id, anchor);
  }
  // A keyboard or a page turn may move the quote out of view mid-edit.
  for (const id of [focused.value, ...edits.keys()]) {
    if (id && !visible.has(id) && (!stacked.value || id === focused.value || edits.get(id)?.error)) visible.set(id, null);
  }
  const entries = [...visible].flatMap(([id, anchor]) => {
    const note = byId.value.get(id) ?? edits.get(id)?.note;
    return note ? [{ note, anchor, y: anchor ? anchor.y - listOffset.value : 0, height: heights.value.get(id) ?? 92 }] : [];
  });
  const tops = placeNoteCards(entries, listHeight.value);
  return entries.map((entry, i) => ({ ...entry, top: tops[i]! }));
});
const guideCards = computed(() => {
  const entries = guideAnchors.value.filter(anchor => !stacked.value || anchor.id === selected.value).map(anchor => ({
    anchor, y: anchor.y - listOffset.value, height: heights.value.get(anchor.id) ?? 68
  }));
  const tops = placeNoteCards(entries, listHeight.value);
  return entries.map(({ anchor }, index) => ({ anchor, top: tops[index]! }));
});
const count = computed(() => guideOpen.value ? guideAnchors.value.length : anchors.value.length);
const lines = computed(() => {
  if (stacked.value) return [];
  const visible = guideOpen.value
    ? guideCards.value.map(({ anchor, top }) => ({ anchor, top, color: "var(--guide-ink)" }))
    : cards.value.map(({ anchor, note, top }) => ({ anchor, top, color: note.color || "var(--accent)" }));
  return visible.flatMap(({ anchor, top, color }, index) => {
    const y = top + 20 - scroll.value;
    if (!anchor || y < 0 || y > listHeight.value) return [];
    const end = listOffset.value + y;
    let first = index;
    while (first > 0 && visible[first - 1]?.anchor?.y === anchor.y) first--;
    const lane = anchor.y + Math.min(6, (index - first) * 3);
    const bend = Math.max(anchor.x, stageWidth.value - 10);
    return [{ ...anchor, color, end,
      path: `M${anchor.x} ${anchor.y} L${Math.min(bend, anchor.x + 6)} ${lane} H${bend} C${bend + 16} ${lane} ${lineEnd.value - 20} ${end} ${lineEnd.value} ${end}` }];
  });
});
let frame = 0;
function measure() {
  frame = 0;
  if (!props.active || !layer.value || !list.value) return;
  const bounds = props.stage.getBoundingClientRect();
  const viewport = readAppViewport();
  const layerBox = layer.value.getBoundingClientRect();
  stacked.value = bounds.bottom < layerBox.bottom - 2;
  const clipped = layerBox.bottom - getAppViewportHeight(viewport);
  const top = Math.max(0, (viewport.visualOffsetTop ?? 0) - bounds.top,
    props.chrome ? props.topBar.offsetHeight - props.stage.offsetTop : 0);
  const bottom = Math.max(0, clipped, props.chrome ? props.stage.offsetTop + layerBox.height - props.bottomBar.offsetTop : 0);
  const railTop = stacked.value ? Math.max(top, Math.min(bounds.height, layerBox.height - bottom - 160)) : top;
  if (inset.value.top !== railTop || inset.value.bottom !== bottom) inset.value = { top: railTop, bottom };
  const crop = stacked.value ? bounds.height - railTop : bottom;
  readingLine.value = top + (bounds.height - crop - top) * .38;
  stageWidth.value = bounds.width;
  minWidth.value = Math.max(24, Math.min(44, Math.ceil(15500 / Math.max(1, layer.value.clientWidth))));
  const box = list.value.getBoundingClientRect();
  listOffset.value = box.top - bounds.top;
  listHeight.value = box.height;
  lineEnd.value = box.left - bounds.left + parseFloat(getComputedStyle(list.value).paddingLeft);
  scroll.value = list.value.scrollTop;
  if (guideOpen.value) guideAnchors.value = guideLayout.value?.(documents, bounds, top, crop) ?? [];
  else anchors.value = visibleNoteAnchors(documents, bounds, top, crop);
}
function schedule() {
  if (!frame && props.active && !document.hidden) frame = requestAnimationFrame(measure);
}
const observer = new ResizeObserver(entries => {
  for (const entry of entries) {
    const card = entry.target as HTMLElement;
    if (card.dataset.marginId) heights.value.set(card.dataset.marginId, card.offsetHeight);
  }
  schedule();
});
const elements = new Map<string, HTMLElement>();
function bind(id: string, el: unknown) {
  const previous = elements.get(id);
  if (previous === el) return;
  if (previous) observer.unobserve(previous);
  if (el instanceof HTMLElement) {
    elements.set(id, el);
    observer.observe(el);
  } else {
    elements.delete(id);
    heights.value.delete(id);
  }
}
function reveal(id: string) {
  const el = elements.get(id);
  if (!el || !list.value) return;
  const delta = el.offsetTop - list.value.scrollTop;
  if (delta < 0 || el.offsetHeight > list.value.clientHeight) list.value.scrollTop = el.offsetTop;
  else if (delta + el.offsetHeight > list.value.clientHeight) list.value.scrollTop += delta + el.offsetHeight - list.value.clientHeight;
}
async function focus(id: string) {
  const note = byId.value.get(id);
  if (!note) return;
  if (guideOpen.value) await selectGuide(false);
  manual.value = id;
  if (focused.value !== id) begin(note);
  await nextTick();
  elements.get(id)?.querySelector("textarea")?.focus({ preventScroll: true });
  reveal(id);
}
function blur(id: string) {
  if (focused.value === id) focused.value = "";
  if (!edits.get(id)?.error) void flush(id);
}
async function finish() {
  if (await flushAll()) return edits.size === 0;
  const failed = [...edits.keys()][0];
  if (failed) await focus(failed);
  return false;
}
async function editFull(id: string) {
  if (!await finish()) return;
  const note = byId.value.get(id);
  if (note) emit("edit", note);
}
defineExpose({ focus, finish, pending: computed(() => edits.size > 0) });

function resize(value: number) { emit("resize", Math.max(minWidth.value, Math.min(52, value))); }
function drag(event: PointerEvent) {
  if (!(event.currentTarget as HTMLElement).hasPointerCapture(event.pointerId)) return;
  const bounds = layer.value!.getBoundingClientRect();
  resize(Math.round((bounds.right - event.clientX) / bounds.width * 100));
}
function visibility() {
  if (document.hidden) {
    cancelAnimationFrame(frame); frame = 0;
    void flushAll();
  } else schedule();
}
function preventLoss(event: BeforeUnloadEvent) {
  if (edits.size) event.preventDefault();
}
watch([layout, guide, () => props.chrome, () => props.active], schedule, { flush: "post" });
watch(() => props.active, active => {
  if (active) return;
  cancelAnimationFrame(frame);
  frame = 0;
  void flushAll();
});
watch([listHeight, () => heights.value.get(focused.value)], () => reveal(focused.value), { flush: "post" });
function followScroll() {
  manual.value = "";
  schedule();
}
watch(selected, () => {
  if (stacked.value && list.value) list.value.scrollTop = 0;
});
const stopViewport = subscribeAppViewport(schedule);
onMounted(() => {
  for (const el of [props.stage, props.topBar, props.bottomBar, list.value!]) observer.observe(el);
  props.stage.addEventListener("scroll", followScroll, true);
  document.addEventListener("visibilitychange", visibility);
  window.addEventListener("beforeunload", preventLoss);
  schedule();
});
onBeforeUnmount(() => {
  guideRequest++;
  observer.disconnect();
  cancelAnimationFrame(frame);
  props.stage.removeEventListener("scroll", followScroll, true);
  document.removeEventListener("visibilitychange", visibility);
  window.removeEventListener("beforeunload", preventLoss);
  stopViewport();
});
</script>

<template>
  <div ref="layer" class="margin-layer" :class="{ stacked }" :style="{ '--margin-font': size + 'px' }" data-no-bible-swipe>
    <aside class="margin-rail" aria-label="随文笔记" :style="{ top: inset.top + 'px', bottom: inset.bottom + 'px' }">
      <div v-if="!stacked" class="margin-grip" role="separator" aria-label="调整笔记栏宽度" aria-orientation="vertical"
        :aria-valuenow="Math.max(minWidth, width)" :aria-valuemin="minWidth" :aria-valuemax="52" tabindex="0"
        @pointerdown="($event.currentTarget as HTMLElement).setPointerCapture($event.pointerId)" @pointermove="drag"
        @keydown.left.stop.prevent="resize(Math.max(minWidth, width) + 2)" @keydown.right.stop.prevent="resize(width - 2)"
        @keydown.home.stop.prevent="resize(minWidth)" @keydown.end.stop.prevent="resize(52)" @dblclick="resize(34)"></div>
      <header>
        <div class="margin-modes" role="group" aria-label="阅读笔记视图">
          <button type="button" :aria-pressed="!guideOpen" @click="selectGuide(false)">笔记</button>
          <button type="button" :aria-pressed="guideOpen" @click="selectGuide(true)">助读</button>
        </div>
        <div v-if="stacked && count > 1" class="passage-nav">
          <button type="button" aria-label="上一段" @click="stepPassage(-1)"><ChevronLeft :size="16" /></button>
          <button type="button" aria-label="下一段" @click="stepPassage(1)"><ChevronRight :size="16" /></button>
        </div>
        <span v-else class="count">{{ count }}</span>
        <div class="font-controls">
          <button type="button" :disabled="size <= 14" :aria-label="guideOpen ? '缩小助读字号' : '缩小笔记字号'" @click="stepSize(-2)"><Minus :size="15" /></button>
          <output>{{ size }}</output>
          <button type="button" :disabled="size >= 30" :aria-label="guideOpen ? '放大助读字号' : '放大笔记字号'" @click="stepSize(2)"><Plus :size="15" /></button>
        </div>
        <button v-if="!guideOpen" class="margin-library" type="button" title="全部笔记" aria-label="全部笔记" @click="emit('library')"><List :size="17" /></button>
        <button class="margin-close" type="button" title="关闭笔记分屏" aria-label="关闭笔记分屏" @click="emit('close')"><X :size="17" /></button>
      </header>
      <div ref="list" class="margin-list" @scroll="scroll = ($event.target as HTMLElement).scrollTop">
        <template v-if="guideOpen">
          <div v-if="!guideCards.length" class="empty">
            <BookOpenText :size="24" />
            <span v-if="guideLoading" role="status">正在读取助读…</span>
            <button v-else-if="guideError" type="button" @click="loadGuide">重试读取助读</button>
            <span v-else>{{ guide ? '这部分没有段落总结' : '这本书暂无助读' }}</span>
          </div>
          <article v-for="{ anchor, top } in guideCards" :key="anchor.id" :ref="el => bind(anchor.id, el)"
            class="guide-card" :data-margin-id="anchor.id" :style="{ top: top + 'px' }"
            @mouseenter="hovered = anchor.id" @mouseleave="hovered = ''">
            <p>{{ anchor.text }}</p>
          </article>
        </template>
        <template v-else>
        <div v-if="!cards.length" class="empty">
          <NotebookPen :size="24" />
          <span v-if="loading">正在读取笔记…</span>
          <button v-else-if="error" type="button" @click="source.reload()">重试读取笔记</button>
          <template v-else>
            <strong>{{ notes.length ? '这段还没有笔记' : '写下第一条笔记' }}</strong>
            <span>选中原文，点“做笔记”。</span>
            <button v-if="notes.length" type="button" @click="emit('library')">全部 {{ notes.length }} 条笔记</button>
          </template>
        </div>
        <article v-for="{ note, anchor, top } in cards" :key="note.id" :ref="el => bind(note.id, el)"
          :data-note="note.id" :data-margin-id="note.id" :style="{ top: top + 'px', '--ink': note.color || 'var(--accent)' }"
          @mouseenter="hovered = note.id" @mouseleave="hovered = ''" @click.self="focus(note.id)">
          <div class="caption" @click="focus(note.id)">
            <span :title="note.quote">{{ note.quote }}</span>
            <button type="button" title="完整编辑与手写" aria-label="完整编辑与手写" @click.stop="editFull(note.id)"><SquarePen :size="15" /></button>
          </div>
          <div class="writing" :data-text="content(note)">
            <textarea rows="1" :aria-label="'编辑笔记：' + note.quote.slice(0, 40)" :maxlength="BOOK_NOTE_TEXT_MAX"
              placeholder="点击写笔记…" :value="content(note)"
              @focus="begin(note)" @blur="blur(note.id)"
              @input="input(note, $event)" @compositionend="input(note, $event)"
              @keydown.esc.stop="($event.target as HTMLTextAreaElement).blur()"
              @keydown.ctrl.enter.prevent="($event.target as HTMLTextAreaElement).blur()"
              @keydown.meta.enter.prevent="($event.target as HTMLTextAreaElement).blur()"></textarea>
          </div>
          <BookNoteContent v-if="note.handwriting" :note="{ text: '', handwriting: note.handwriting }" :active="active" />
          <small v-if="edits.get(note.id)?.error" role="alert">
            {{ edits.get(note.id)?.error }}
            <button type="button" @click="flush(note.id)">重试</button>
            <button type="button" @click="discard(note.id)">撤销修改</button>
          </small>
          <small v-else-if="focused === note.id || edits.has(note.id) || note.draft" role="status">
            {{ !anchor ? '原文已移出视野 · ' : '' }}{{ note.draft ? '草稿 · ' : '' }}
            <template v-if="edits.has(note.id)">{{ edits.get(note.id)?.busy ? '保存中…' : '待保存' }}</template>
            <template v-else><Check :size="13" />已保存</template>
          </small>
        </article>
        </template>
      </div>
    </aside>
    <button v-for="(anchor, i) in passages" :key="anchor.id" type="button"
      class="passage" :data-passage="anchor.id" :aria-label="`显示第 ${i + 1} 段${guideOpen ? '助读' : '笔记'}`"
      :aria-pressed="stacked ? selected === anchor.id : (hovered || focused) === anchor.id"
      :style="{ top: anchor.top + 'px', height: (anchor.bottom - anchor.top) + 'px',
        left: (stacked ? stageWidth - 26 : (guideOpen ? Math.min(anchor.x, stageWidth - 16) - 8 : stageWidth - 20)) + 'px',
        color: guideOpen ? 'var(--guide-ink)' : byId.get(anchor.id)?.color || 'var(--accent)' }"
      @click.stop="choose(anchor.id)" @mouseenter="hovered = anchor.id" @mouseleave="hovered = ''"></button>
    <svg v-if="!stacked" aria-hidden="true" width="100%" height="100%">
      <g v-for="line in lines" :key="line.id" :data-link="line.id" :style="{ color: line.color || 'var(--accent)' }"
        :class="{ active: (hovered || focused) === line.id }">
        <path :d="line.path" fill="none" stroke="currentColor" />
        <circle :cx="line.x" :cy="line.y" r="2.5" fill="currentColor" />
        <circle :cx="lineEnd" :cy="line.end" r="3" fill="currentColor" />
      </g>
    </svg>
  </div>
</template>

<style scoped>
.margin-layer {
  --accent: #ac783c;
  --guide-ink: #417669;
  --paper: #fff;
  --wash: #f6f5f1;
  --rule: color-mix(in srgb, currentColor 13%, transparent);
  --muted: color-mix(in srgb, currentColor 68%, transparent);
  position: absolute;
  inset: var(--safe-top, 0px) var(--safe-right, 0px) var(--safe-bottom, 0px) var(--safe-left, 0px);
  pointer-events: none;
  z-index: 12;
}
[data-theme="bear"] .margin-layer { --paper: #12444d; --wash: #092e37; --accent: #dab579; --guide-ink: #85dbbf; }
[data-theme="sepia"] .margin-layer { --paper: #fffaf0; --wash: #eee5d3; }
[data-theme="dark"] .margin-layer { --paper: #2c2a28; --wash: #201e1d; --accent: #dbb277; --guide-ink: #8bc4af; }
.margin-rail {
  position: absolute; right: 0; width: var(--note-width);
  background: var(--wash); border-left: 1px solid var(--rule);
  display: flex; flex-direction: column; pointer-events: auto;
  container-type: inline-size;
}
.margin-grip {
  position: absolute; inset: 0 auto 0 -6px; width: 12px; z-index: 2;
  touch-action: none; cursor: col-resize; display: grid; place-items: center;
}
.margin-grip::before { content: ""; width: 4px; height: 36px; background: var(--muted); border-radius: 4px; opacity: .42; }
.margin-grip:focus-visible { outline: none; }
.margin-grip:focus-visible::before { outline: 2px solid var(--accent); outline-offset: 3px; }
.margin-grip:hover::before, .margin-grip:focus-visible::before { opacity: 1; background: var(--accent); }
header { display: flex; align-items: center; min-height: 44px; border-bottom: 1px solid var(--rule); padding: 0 6px 0 16px; font-size: 14px; }
.count { margin-left: 8px; color: var(--muted); font-variant-numeric: tabular-nums; }
button { border: 0; border-radius: 6px; padding: 0 6px; background: transparent; color: inherit; font: inherit; cursor: pointer; min-height: 32px; }
button:hover { background: var(--rule); }
header > button, .caption button { display: grid; place-items: center; width: 34px; flex-shrink: 0; }
.font-controls, .passage-nav { display: flex; align-items: center; }
.font-controls { margin-left: auto; font-variant-numeric: tabular-nums; }
.font-controls button, .passage-nav button { display: grid; place-items: center; width: 30px; }
button:disabled { opacity: .35; cursor: default; }
header { flex-wrap: wrap; flex-shrink: 0; }
.passage { position: absolute; width: 16px; padding: 0; min-height: 0; pointer-events: auto; display: grid; justify-items: center; }
.passage::before { content: ""; width: 2px; background: currentColor; border-radius: 3px; opacity: .7; }
.stacked .passage { width: 26px; justify-items: end; padding-right: 6px; }
.stacked .passage::before { opacity: .24; }
.passage[aria-pressed="true"]::before, .passage:hover::before { width: 4px; opacity: 1; }
.stacked .margin-rail { width: 100%; border: 0; border-top: 1px solid var(--rule); }
.stacked header { padding: 0 6px; }
.stacked article { position: static; margin: 10px 0; }
.stacked .margin-list { padding: 0 12px; }
.stacked .empty { margin: 14px auto; }
.stacked .writing::after, .stacked textarea { max-height: 16dvh; }
.margin-modes { display: flex; gap: 2px; white-space: nowrap; }
.margin-modes button { padding: 0 8px; }
.margin-modes button[aria-pressed="true"] { background: var(--rule); font-weight: 700; }
.guide-card { --ink: var(--guide-ink); padding-top: 9px; cursor: default; }
.guide-card p { margin: 0; line-height: 1.6; font-size: var(--margin-font); overflow-wrap: anywhere; }

.margin-list {
  flex: 1; position: relative; padding: 0 14px 0 20px; overflow: auto;
  overflow-anchor: none; overscroll-behavior: contain; scrollbar-width: thin;
}
.empty { display: grid; justify-items: center; text-align: center; gap: 6px; margin: 15vh auto 0; font-size: 13px; line-height: 1.7; }
.empty svg { margin-bottom: 6px; color: var(--accent); }
.empty span, .caption, small { color: var(--muted); }
.empty button, small button { text-decoration: underline; }
article {
  position: absolute; right: 14px; left: 20px;
  background: var(--paper); padding: 4px 12px 11px; cursor: text;
  border-radius: 10px; border: 1px solid var(--rule); border-left: 3px solid var(--ink);
  box-shadow: 0 2px 5px #34271606;
}
article:hover, article:focus-within { border-color: var(--ink); }
article:focus-within { box-shadow: 0 0 0 3px color-mix(in srgb, var(--ink) 14%, transparent); }
.caption { display: flex; align-items: center; gap: 6px; font-size: 12px; }
.caption span { flex: 1; white-space: nowrap; text-overflow: ellipsis; overflow: hidden; }
.caption button { margin-right: -8px; }
.writing { display: grid; min-width: 0; }
.writing::after { content: attr(data-text) " "; visibility: hidden; }
.writing::after, textarea {
  grid-area: 1 / 1; padding: 0; margin: 0; border: 0; width: 100%; min-width: 0;
  white-space: pre-wrap; overflow-wrap: anywhere; font: inherit; line-height: 1.65;
  font-size: var(--margin-font); max-height: min(32dvh, 300px);
}
textarea { color: inherit; resize: none; outline: none; background: none; }
textarea::placeholder { color: var(--muted); }
small { display: flex; align-items: center; flex-wrap: wrap; font-size: 12px; margin-top: 5px; gap: 3px; overflow-wrap: anywhere; }
small[role="alert"] { color: #b83629; }
[data-theme="bear"] small[role="alert"], [data-theme="dark"] small[role="alert"] { color: #ffa99f; }
.margin-layer > svg { position: absolute; inset: 0; pointer-events: none; }
g { opacity: .68; stroke-width: 1.25; }
g.active { opacity: 1; stroke-width: 2; }
@container (max-width: 288px) {
  header { padding: 0 2px 0 9px; font-size: 13px; }
  .count { display: none; }
  .margin-list { padding: 0 6px 0 10px; }
  article { left: 10px; right: 6px; padding: 2px 7px 8px; }
  .caption button { margin-right: -5px; width: 28px; }
  header > button { width: 28px; }
  .margin-modes button { padding-inline: 4px; }
  article.guide-card { padding-block: 6px; }
}
@container (max-width: 215px) { .font-controls { order: 2; width: 100%; justify-content: center; } }
</style>
