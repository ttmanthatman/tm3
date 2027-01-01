<script setup lang="ts">
import { vBackdropClick } from "../../components/ui/backdropClick";
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from "vue";
import { Check, Cloud, Download, HardDrive, HardDriveDownload, Headphones, LoaderCircle, NotebookPen, Send, Trash2, Upload, Volume2, VolumeX } from "lucide-vue-next";
import type { BookDTO } from "@shared/types";
import type { BookDownloadState } from "../../books/cache";
import AppMenu from "../../components/AppMenu.vue";
import AppMenuItem from "../../components/AppMenuItem.vue";
import NotesTransfer from "../notes/NotesTransfer.vue";

const props = defineProps<{
  book: BookDTO; coverUrl: string; progress: number; state: BookDownloadState; percent: number; notesAccountId?: number; fileDownloadBusy?: boolean;
  synthesisEnabled: boolean | undefined; synthesisPaused: boolean; synthesisBusy: boolean;
  hasNarration: boolean; canUploadNarration: boolean; narrationBusy: boolean;
  selectionOpen: boolean; selected: boolean; selectionFull: boolean;
}>();
const emit = defineEmits<{ open: []; invite: []; cache: []; download: []; remove: []; notes: []; "notes-imported": []; select: []; synthesis: [enabled: boolean]; "play-narration": []; "upload-narration": [] }>();
const transfer = ref<InstanceType<typeof NotesTransfer> | null>(null);
const card = ref<HTMLButtonElement | null>(null), menu = ref<HTMLElement | null>(null);
const position = ref<{ left: number; top: number } | null>(null);
const synthesisLabel = computed(() => props.synthesisEnabled ? (props.synthesisPaused ? "合成已暂停" : "合成已开启") : "合成已关闭");
const selectionDisabled = computed(() => props.selectionOpen && (
  props.synthesisEnabled === undefined || props.synthesisBusy || (props.selectionFull && !props.selected)
));
let timer: ReturnType<typeof setTimeout> | undefined, origin = { x: 0, y: 0 }, suppressClick = false;
function cancel() { clearTimeout(timer); timer = undefined; }
async function show(x: number, y: number) {
  if (props.selectionOpen) return;
  cancel();
  position.value = { left: Math.max(8, Math.min(x, window.innerWidth - 232)), top: Math.max(8, y) };
  await nextTick();
  if (!menu.value || !position.value) return;
  position.value.top = Math.max(8, Math.min(y, window.innerHeight - menu.value.offsetHeight - 8));
  menu.value.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();
}
function begin(event: PointerEvent) {
  if (event.button !== 0 || props.selectionOpen) return;
  cancel(); suppressClick = false; origin = { x: event.clientX, y: event.clientY };
  timer = setTimeout(() => { suppressClick = true; void show(origin.x, origin.y); }, 520);
}
function move(event: PointerEvent) { if (Math.hypot(event.clientX - origin.x, event.clientY - origin.y) > 10) cancel(); }
function open(event: MouseEvent) {
  if (props.selectionOpen) emit("select");
  else if (!suppressClick || event.detail === 0) emit("open");
  suppressClick = false;
}
function close() { position.value = null; card.value?.focus(); }
function choose(action: "invite" | "cache" | "download" | "remove" | "notes") {
  close();
  if (action === "invite") emit("invite");
  else if (action === "cache") emit("cache");
  else if (action === "download") emit("download");
  else if (action === "remove") emit("remove");
  else emit("notes");
}
function keyboard(event: KeyboardEvent) {
  if (!position.value) return;
  if (event.key === "Escape" || event.key === "Tab") { if (event.key === "Escape") event.preventDefault(); close(); return; }
  if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
  event.preventDefault();
  const buttons = [...(menu.value?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? [])];
  const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
  const index = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1 : (current + (event.key === "ArrowDown" ? 1 : -1) + buttons.length) % buttons.length;
  buttons[index]?.focus();
}
onMounted(() => document.addEventListener("keydown", keyboard));
onBeforeUnmount(() => { cancel(); document.removeEventListener("keydown", keyboard); });
</script>

<template>
  <article class="book-shelf-item" :data-book-id="book.id">
    <button ref="card" class="book-card" type="button"
      :aria-label="`${selectionOpen ? '选择' : '阅读'}《${book.title}》`"
      :aria-describedby="synthesisEnabled !== undefined ? `book-synthesis-${book.id}` : undefined"
      :aria-haspopup="selectionOpen ? undefined : 'menu'" :aria-expanded="selectionOpen ? undefined : !!position"
      :aria-pressed="selectionOpen ? selected : undefined" :disabled="selectionDisabled"
      @click="open" @pointerdown="begin" @pointermove="move" @pointerup="cancel" @pointercancel="cancel" @pointerleave="cancel"
      @contextmenu.prevent="show($event.clientX, $event.clientY)"
      @keydown="event => { if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) { event.preventDefault(); const box = card!.getBoundingClientRect(); show(box.left, box.top + 32); } }">
      <span class="book-cover">
        <img v-if="book.coverName" :src="coverUrl" alt="" loading="lazy" draggable="false" />
        <span v-else class="book-cover-fallback">{{ book.title }}</span>
        <span v-if="progress > .005" class="book-progress"><i :style="{ width: `${Math.round(progress * 100)}%` }" /></span>
        <span v-if="selectionOpen && synthesisEnabled !== undefined" class="book-selection-indicator" aria-hidden="true"><Check v-if="selected" :size="17" /></span>
        <span v-if="!selectionOpen" class="book-download-badge" :class="{ error: state === 'error', ready: state === 'ready' }" :aria-label="state === 'ready' ? '已缓存到本机' : state === 'downloading' ? `缓存中 ${percent}%` : state === 'checking' ? '检查本机缓存' : state === 'error' ? '缓存失败，图书仍在云端' : '云端图书，尚未缓存'" :title="state === 'ready' ? '已缓存到本机，可离线阅读' : '云端图书，可长按缓存到本机'">
          <LoaderCircle v-if="state === 'checking'" class="book-spin" :size="18" />
          <span v-else-if="state === 'downloading'" class="book-download-percent">{{ percent }}%</span>
          <HardDrive v-else-if="state === 'ready'" :size="18" /><Cloud v-else :size="18" />
        </span>
      </span>
      <span class="book-card-title">{{ book.title }}</span><span class="book-card-author">{{ book.author || '佚名' }}</span>
      <span v-if="book.isPublished === false" class="book-synthesis-label">未上架</span>
      <span v-if="synthesisEnabled !== undefined" :id="`book-synthesis-${book.id}`" class="book-synthesis-label" :class="{ enabled: synthesisEnabled && !synthesisPaused }">{{ synthesisLabel }}</span>
    </button>
    <NotesTransfer v-if="notesAccountId" ref="transfer" domain="books" :account-id="notesAccountId"
      :book-id="book.id" external-controls @imported="emit('notes-imported')" />
    <Teleport to="body">
      <div v-if="position" class="book-shelf-menu-backdrop" v-backdrop-click="close" @contextmenu.prevent.self="close">
        <div ref="menu" class="book-shelf-menu" :style="{ left: `${position.left}px`, top: `${position.top}px` }">
          <AppMenu :label="`《${book.title}》操作`">
            <p class="book-menu-title">{{ book.title }}</p>
            <AppMenuItem v-if="synthesisEnabled !== undefined" :disabled="synthesisBusy" @click="close(); emit('synthesis', !synthesisEnabled)">
              <VolumeX v-if="synthesisEnabled" :size="18" /><Volume2 v-else :size="18" />{{ synthesisEnabled ? '关闭语音合成' : '开启语音合成' }}
            </AppMenuItem>
            <AppMenuItem v-if="hasNarration" @click="close(); emit('play-narration')"><Headphones :size="18" />听解说</AppMenuItem>
            <AppMenuItem v-if="canUploadNarration" :disabled="narrationBusy" @click="close(); emit('upload-narration')">
              <Upload :size="18" />{{ hasNarration ? "更换解说" : "上传解说" }}
            </AppMenuItem>
            <AppMenuItem v-if="book.isPublished !== false" :disabled="!notesAccountId" @click="choose('invite')"><Send :size="18" />邀请共读</AppMenuItem>
            <AppMenuItem :disabled="fileDownloadBusy" @click="choose('download')"><Download :size="18" />{{ fileDownloadBusy ? '下载中…' : '下载' }}</AppMenuItem>
            <AppMenuItem :disabled="state === 'ready' || state === 'downloading' || state === 'checking'" @click="choose('cache')"><HardDriveDownload :size="18" />{{ state === 'ready' ? '已缓存到本机' : state === 'downloading' ? `缓存中 ${percent}%` : '缓存到本机' }}</AppMenuItem>
            <AppMenuItem :disabled="state !== 'ready'" @click="choose('remove')"><Trash2 :size="18" />清除本机缓存</AppMenuItem>
            <AppMenuItem :disabled="!notesAccountId" @click="choose('notes')"><NotebookPen :size="18" />查看笔记</AppMenuItem>
            <AppMenuItem v-if="notesAccountId" @click="close(); transfer?.selectFile()"><Upload :size="18" />导入笔记</AppMenuItem>
            <AppMenuItem v-if="notesAccountId" @click="close(); transfer?.download()"><Download :size="18" />导出笔记</AppMenuItem>
          </AppMenu>
        </div>
      </div>
    </Teleport>
  </article>
</template>

<style scoped>
.book-shelf-item { min-width: 0; }
.book-card { width: 100%; border: 0; background: none; padding: 0; text-align: left; cursor: pointer; font: inherit; color: inherit; user-select: none; -webkit-touch-callout: none; }
.book-card:disabled { cursor: default; }
.book-card:disabled:not([aria-describedby]) { opacity: .55; }
.book-card:focus-visible { outline: 2px solid currentColor; outline-offset: 4px; border-radius: 7px; }
.book-cover { display: block; position: relative; aspect-ratio: 2 / 3; overflow: hidden; border-radius: 7px; background: color-mix(in srgb, var(--skin-bookshelf, var(--panel)) 86%, var(--skin-bookshelf-text, var(--text))); box-shadow: 0 2px 8px #0002; }
.book-cover img { width: 100%; height: 100%; object-fit: cover; display: block; }
.book-cover-fallback { display: grid; place-items: center; height: 100%; padding: 10px; font-size: 14px; color: var(--skin-bookshelf-text, var(--text)); text-align: center; }
.book-download-badge { position: absolute; right: 8px; bottom: 8px; display: grid; place-items: center; width: 32px; height: 32px; border-radius: 50%; background: #29251ed9; color: #fff; border: 1px solid #fff9; box-shadow: 0 2px 5px #0004; }
.book-download-badge.ready { background: #4c6239e6; }
.book-download-badge.error { background: #992d2de6; }
.book-download-percent { font-size: 10px; font-weight: 800; font-variant-numeric: tabular-nums; }
.book-selection-indicator { position: absolute; top: 8px; right: 8px; width: 25px; height: 25px; border: 2px solid #fff; border-radius: 50%; background: #29251ebf; color: #fff; display: grid; place-items: center; }
.book-card[aria-pressed="true"] .book-selection-indicator { background: #146448; }
.book-synthesis-label { display: inline-block; margin-top: 6px; padding: 2px 6px; border-radius: 4px; background: #ebe7df; color: #51483a; font-size: 11.5px; line-height: 1.45; }
.book-synthesis-label.enabled { background: #e4f5e9; color: #185b3b; }
.book-progress { position: absolute; left: 0; right: 0; bottom: 0; height: 4px; background: #ffffff73; }
.book-progress > i { display: block; height: 100%; background: var(--accent); }
.book-card-title { display: -webkit-box; margin-top: 8px; font-size: 13.5px; font-weight: 700; line-height: 1.3; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.book-card-author { display: block; margin-top: 2px; font-size: 11.5px; color: var(--skin-bookshelf-text, #97836a); }
.book-spin { animation: book-spin 1s linear infinite; } @keyframes book-spin { to { transform: rotate(360deg); } }
.book-shelf-menu-backdrop { position: fixed; inset: 0; z-index: 2100; }
.book-shelf-menu { position: absolute; width: 224px; max-width: calc(100vw - 16px); max-height: calc(100dvh - 16px); overflow-y: auto; }
.book-menu-title { margin: 4px 10px 6px; max-height: 42px; overflow: hidden; font-size: 13px; color: var(--muted); }
.book-shelf-menu :deep(.app-menu-item) { min-height: 44px; }
</style>
