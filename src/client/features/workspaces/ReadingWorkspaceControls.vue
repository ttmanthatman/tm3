<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from "vue";
import { ChevronLeft, ChevronRight, GripVertical, LayoutGrid, Maximize2, Minimize2, X } from "lucide-vue-next";
import { READING_ARRANGEMENTS, READING_PANELS, type ReadingArrangement, type ReadingPanel } from "./useReadingWorkspaceLayout";
const props = defineProps<{
  panels: ReadingPanel[]; visiblePanels: ReadingPanel[]; selected: ReadingPanel | null; arrangement: ReadingArrangement;
  splitAvailable: boolean; resizable: boolean; width: number; height: number; column: number; row: number;
}>();
const emit = defineEmits<{
  fourPanels: []; open: [panel: ReadingPanel]; close: [panel: ReadingPanel]; focus: [panel: ReadingPanel];
  swap: [first: ReadingPanel, second: ReadingPanel]; fullscreen: [panel: ReadingPanel]; arrangement: [value: ReadingArrangement]; resize: [axis: "column" | "row", ratio: number];
}>();
const toolbarOpen = ref(false);
const toolbarReveal = ref<HTMLDivElement | null>(null);
const draggedPanel = ref<ReadingPanel | null>(null);
// The visible tabs follow the reading order. Hidden destinations stay within reach at the end.
const orderedTabs = computed(() => {
  const visible = props.visiblePanels.map(id => READING_PANELS.find(panel => panel.id === id)!);
  return [...visible, ...READING_PANELS.filter(panel => !props.visiblePanels.includes(panel.id))];
});
const canMove = (index: number) => props.visiblePanels.length > 1 && index < props.visiblePanels.length;

function startPanelDrag(panel: ReadingPanel, event: DragEvent) {
  if (!event.dataTransfer) return;
  event.dataTransfer.effectAllowed = "move";
  event.dataTransfer.setData("application/x-reading-panel", panel);
  draggedPanel.value = panel;
}
function allowPanelDrop(target: ReadingPanel, event: DragEvent) {
  if (!draggedPanel.value || draggedPanel.value === target || !props.visiblePanels.includes(target)) return;
  event.preventDefault();
  if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
}
async function dropPanel(target: ReadingPanel, event: DragEvent) {
  if (!draggedPanel.value) return;
  event.preventDefault();
  emit("swap", draggedPanel.value, target);
  // Reordering a focused button may fire focusout while Vue moves it.
  await nextTick();
  toolbarOpen.value = true;
  draggedPanel.value = null;
}
async function shiftPanel(panel: ReadingPanel, index: number, event: MouseEvent) {
  const target = props.visiblePanels[index];
  if (!target) return;
  const button = event.currentTarget as HTMLButtonElement;
  emit("swap", panel, target);
  await nextTick();
  toolbarOpen.value = true;
  await nextTick();
  const focusTarget = button.disabled ? button.parentElement?.querySelector<HTMLButtonElement>(".tab-name") : button;
  focusTarget?.focus({ preventScroll: true });
}
function hideOnBlur(event: FocusEvent) {
  if (!(event.relatedTarget instanceof Node) || !(event.currentTarget as HTMLElement).contains(event.relatedTarget)) toolbarOpen.value = false;
}
function dismissToolbar() {
  const reveal = toolbarReveal.value;
  const focused = reveal?.ownerDocument.activeElement;
  if (focused instanceof HTMLElement && reveal?.contains(focused)) focused.blur();
  toolbarOpen.value = false;
}
function activatePanel(panel: ReadingPanel, event: MouseEvent) {
  if (event.detail !== 0) dismissToolbar();
  if (props.panels.includes(panel)) emit("focus", panel);
  else emit("open", panel);
}
function closePanel(panel: ReadingPanel, event: MouseEvent) {
  if (event.detail === 0) {
    // The close button is removed with the panel. Keep keyboard focus in the toolbar.
    toolbarReveal.value?.focus();
  } else {
    dismissToolbar();
  }
  emit("close", panel);
}
const threeColumns = computed(() => props.arrangement === "grid" && props.visiblePanels.length === 3);
const dividerColumn = computed(() => threeColumns.value ? props.column * 2 / 3 : props.column);
const vertical = computed(() => props.resizable && props.arrangement !== "rows");
const horizontal = computed(() => props.resizable && (props.arrangement === "rows" || props.arrangement === "side-stack"
  || (props.arrangement === "grid" && props.visiblePanels.length === 4)));
let drag: { axis: "column" | "row"; pointerId: number; element: HTMLElement } | null = null;
function move(event: PointerEvent) {
  if (!drag || drag.pointerId !== event.pointerId) return;
  const bounds = drag.element.parentElement!.getBoundingClientRect();
  const ratio = drag.axis === "column" ? (event.clientX - bounds.left) / props.width : (event.clientY - bounds.top) / props.height;
  emit("resize", drag.axis, drag.axis === "column" && threeColumns.value ? ratio * 1.5 : ratio);
}
function stop() {
  if (drag?.element.hasPointerCapture(drag.pointerId)) drag.element.releasePointerCapture(drag.pointerId);
  drag = null;
}
function start(event: PointerEvent, axis: "column" | "row") {
  if (event.button !== 0) return;
  const element = event.currentTarget as HTMLElement;
  drag = { axis, pointerId: event.pointerId, element };
  element.setPointerCapture(event.pointerId);
}
function key(event: KeyboardEvent, axis: "column" | "row") {
  if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "Enter"].includes(event.key)) return;
  event.preventDefault();
  const current = axis === "column" ? props.column : props.row;
  const next = event.key === "Enter" ? .5 : event.key === "Home" ? .2 : event.key === "End" ? .8
    : current + (["ArrowLeft", "ArrowUp"].includes(event.key) ? -.02 : .02);
  emit("resize", axis, next);
}
function dismissOutside(event: PointerEvent) {
  if (toolbarOpen.value && event.target instanceof Node
    && !toolbarReveal.value?.contains(event.target)) dismissToolbar();
}
onMounted(() => document.addEventListener("pointerdown", dismissOutside, true));
onBeforeUnmount(() => {
  document.removeEventListener("pointerdown", dismissOutside, true);
  stop();
});
</script>
<template>
  <div ref="toolbarReveal" class="reading-toolbar-reveal" :class="{ open: toolbarOpen || draggedPanel }" tabindex="0" aria-label="显示阅读面板" :aria-expanded="toolbarOpen"
    @pointerenter="event => { if (event.pointerType === 'mouse') toolbarOpen = true; }"
    @pointerleave="event => { if (event.pointerType === 'mouse') toolbarOpen = false; }"
    @pointermove.self="event => { if (event.pointerType === 'mouse') toolbarOpen = true; }"
    @pointerdown.self="event => { if (event.pointerType !== 'mouse') { event.preventDefault(); toolbarOpen = !toolbarOpen; } }"
    @focusin="toolbarOpen = true" @focusout="hideOnBlur"
    @keydown.enter.self.prevent="toolbarOpen = !toolbarOpen" @keydown.esc.stop="toolbarOpen = false">
    <nav class="reading-toolbar" aria-label="阅读面板">
      <div class="reading-toolbar-row">
        <div class="reading-tabs" role="group" aria-label="调整窗格顺序">
          <div v-for="(panel, index) in orderedTabs" :key="panel.id" class="reading-tab"
            :class="{ selected: selected === panel.id, visible: index < visiblePanels.length, dragging: draggedPanel === panel.id }"
            @dragover="allowPanelDrop(panel.id, $event)" @drop="dropPanel(panel.id, $event)">
            <button v-if="canMove(index)" :disabled="index === 0" type="button" class="shift"
              :aria-label="`将${panel.label}移到前一位置`" @click="shiftPanel(panel.id, index - 1, $event)"><ChevronLeft :size="14" /></button>
            <button type="button" class="tab-name" :aria-pressed="index < visiblePanels.length" :aria-label="`打开${panel.label}面板`"
              :draggable="canMove(index)" :title="canMove(index) ? `拖动${panel.label}以交换位置` : `打开${panel.label}`"
              @dragstart="startPanelDrag(panel.id, $event)" @dragend="draggedPanel = null"
              @click="activatePanel(panel.id, $event)"><GripVertical v-if="canMove(index)" :size="13" />{{ panel.label }}</button>
            <button v-if="canMove(index)" :disabled="index === visiblePanels.length - 1" type="button" class="shift"
              :aria-label="`将${panel.label}移到后一位置`" @click="shiftPanel(panel.id, index + 1, $event)"><ChevronRight :size="14" /></button>
            <template v-if="panels.includes(panel.id)">
              <button v-if="splitAvailable && index < visiblePanels.length" type="button" :aria-label="`${selected === panel.id ? '恢复' : '全屏'}${panel.label}面板`"
                @click="emit('fullscreen', panel.id)"><Minimize2 v-if="selected === panel.id" :size="14" /><Maximize2 v-else :size="14" /></button>
              <button type="button" :aria-label="`关闭${panel.label}面板`" @click="closePanel(panel.id, $event)"><X :size="14" /></button>
            </template>
          </div>
        </div>
        <button v-if="splitAvailable && (panels.length < 4 || visiblePanels.length < panels.length)" class="four-panels-btn" type="button" @click="emit('fourPanels')">
          <LayoutGrid :size="14" /> 四分屏
        </button>
        <select v-if="splitAvailable" :value="arrangement" aria-label="面板排列方式" @change="emit('arrangement', ($event.target as HTMLSelectElement).value as ReadingArrangement)">
          <option v-for="item in READING_ARRANGEMENTS" :key="item.id" :value="item.id" :disabled="item.id === 'side-stack' && (visiblePanels.length > 1 ? visiblePanels.length : panels.length) !== 3">
            {{ item.id === 'grid' && panels.length === 4 ? '田字形' : item.label }}
          </option>
        </select>
      </div>
    </nav>
  </div>
  <div v-if="vertical" class="reading-divider vertical" role="separator" tabindex="0" aria-label="调整面板左右比例" aria-orientation="vertical" :aria-valuenow="Math.round(column * 100)" aria-valuemin="20" aria-valuemax="80"
    :style="{ left: `${width * dividerColumn}px`, top: '0px', height: `${height}px` }"
    @pointerdown="start($event, 'column')" @pointermove="move" @pointerup="stop" @pointercancel="stop" @lostpointercapture="stop" @keydown="key($event, 'column')" @dblclick="emit('resize', 'column', .5)"></div>
  <div v-if="horizontal" class="reading-divider horizontal" role="separator" tabindex="0" aria-label="调整面板上下比例" aria-orientation="horizontal" :aria-valuenow="Math.round(row * 100)" aria-valuemin="20" aria-valuemax="80"
    :style="{ top: `${height * row}px`, left: arrangement === 'side-stack' ? `${width * column}px` : '0px' }"
    @pointerdown="start($event, 'row')" @pointermove="move" @pointerup="stop" @pointercancel="stop" @lostpointercapture="stop" @keydown="key($event, 'row')" @dblclick="emit('resize', 'row', .5)"></div>
</template>
<style scoped>
.reading-toolbar-reveal { position: absolute; inset: 0 0 auto; height: 8px; z-index: 90; }
.reading-toolbar-reveal.open { height: auto; }
@media (pointer: coarse) {
  .reading-toolbar-reveal:not(.open) { height: calc(var(--safe-top, 0px) + 9px); }
  .reading-toolbar-reveal:not(.open)::before {
    content: "";
    position: absolute;
    top: var(--safe-top, 0px);
    left: 50%;
    transform: translateX(-50%);
    width: 68px;
    height: 16px;
    background: linear-gradient(#87715688, #87715688) center 3px / 34px 3px no-repeat;
  }
}
.reading-toolbar-reveal:focus-visible { outline: 2px solid #a87a45; outline-offset: -2px; }
.reading-toolbar { display: none; background: #faf7f0; border-bottom: 1px solid #d9d1c4; color: #6d573d; }
.reading-toolbar-reveal.open .reading-toolbar { display: block; }
.reading-toolbar-row, .reading-tabs, .reading-tab { display: flex; align-items: center; }
.reading-toolbar-row { gap: 8px; padding: var(--safe-top, 0px) 7px 0; min-height: calc(40px + var(--safe-top, 0px)); overflow-x: auto; }
.reading-tabs { gap: 5px; }
.reading-tab { flex: none; border-radius: 7px; }
.reading-tab.visible { background: #ece5d8; }
.reading-tab.selected { box-shadow: inset 0 0 0 1px #a87a45; }
.reading-tab button { height: 30px; padding: 0 5px; border: 0; border-radius: 6px; display: inline-flex; align-items: center; background: transparent; color: inherit; cursor: pointer; font: inherit; font-size: 13px; white-space: nowrap; }
.reading-tab .tab-name { gap: 2px; font-weight: 600; }
.tab-name[draggable=true] { cursor: grab; }
.tab-name svg { opacity: .6; }
.reading-tab .shift { padding: 0 2px; color: #877156; }
.reading-tab .shift:disabled { display: none; }
.reading-tab.dragging { opacity: .55; }
.reading-tab button:hover { background: #6d573d18; }
@media (max-width: 760px) {
  .reading-toolbar-row { padding-inline: 4px; }
  .reading-tabs { gap: 3px; flex: 1; justify-content: space-evenly; }
  .reading-tab button { padding-inline: 5px; min-height: 36px; }
  .reading-tab .shift { padding-inline: 5px; }
  .tab-name svg { display: none; }
  .reading-tab { border-radius: 6px; }
}
.four-panels-btn { display: inline-flex; align-items: center; gap: 4px; flex-shrink: 0; min-height: 28px; padding: 0 6px; border: 1px solid #d9d1c4; border-radius: 5px; background: #fffdf6; color: inherit; font: inherit; font-size: 12px; cursor: pointer; }
.reading-toolbar select { margin-left: auto; min-height: 28px; width: 92px; flex-shrink: 0; border: 1px solid #d9d1c4; border-radius: 5px; background: #fffdf6; color: inherit; font: inherit; font-size: 12px; }
.reading-divider { position: absolute; z-index: 6; touch-action: none; }
.reading-divider::after { content: ''; position: absolute; background: #b6ab97; }
.vertical { width: 7px; transform: translateX(-50%); cursor: col-resize; }
.vertical::after { top: 0; bottom: 0; left: 3px; width: 1px; }
.horizontal { left: 0; right: 0; height: 7px; transform: translateY(-50%); cursor: row-resize; }
.horizontal::after { left: 0; right: 0; top: 3px; height: 1px; }
.reading-divider:focus-visible { outline: 2px solid #a87a45; }
.reading-tab button:focus-visible { outline: 2px solid #a87a45; outline-offset: -2px; }
</style>
