<script setup lang="ts">
import { registerBackLayer } from "../android/navigation/backLayers";
import { computed, nextTick, ref, useId, watch } from "vue";
import { Heart, Smile, X } from "lucide-vue-next";
import ChatStickerPanel from "./ChatStickerPanel.vue";
import { wechatEmojis, type WechatEmoji } from "./wechatEmoji";

const props = defineProps<{ contextKey: string; composerPanel: "voice" | "more" | null; disabled: boolean; stickersAvailable: boolean }>();
const emit = defineEmits<{ choose: [emoji: WechatEmoji]; sticker: [file: File]; open: [] }>();
const pickerOpen = ref(false);
const query = ref("");
const showStickers = ref(false);
const root = ref<HTMLElement | null>(null);
const trigger = ref<HTMLButtonElement | null>(null);
const searchInput = ref<HTMLInputElement | null>(null);
const stickerGroupButton = ref<HTMLButtonElement | null>(null);
const panelId = useId();
const filteredEmojis = computed(() => {
  const search = query.value.trim().toLocaleLowerCase();
  return wechatEmojis.filter((emoji) => emoji.name.toLocaleLowerCase().includes(search));
});

function close(restoreFocus = false) {
  pickerOpen.value = false;
  if (restoreFocus) trigger.value?.focus();
}

async function toggle() {
  if (pickerOpen.value) return close();
  emit("open");
  query.value = "";
  pickerOpen.value = true;
  await nextTick();
  (showStickers.value ? stickerGroupButton.value : searchInput.value)?.focus({ preventScroll: true });
}

function choose(emoji: WechatEmoji) {
  close();
  emit("choose", emoji);
}

function sendSticker(file: File) {
  close(true);
  emit("sticker", file);
}

watch(() => props.contextKey, () => close());
watch(() => props.stickersAvailable, available => { if (!available) showStickers.value = false; });
watch(() => [props.composerPanel, props.disabled], () => {
  if (props.composerPanel || props.disabled) close();
});
watch(pickerOpen, (open, _previous, onCleanup) => {
  if (!open) return;
  onCleanup(registerBackLayer({ id: "emoji-picker", isOpen: () => pickerOpen.value, close: () => close(true) }));
  const outside = (event: PointerEvent) => {
    if (event.target instanceof Node && !root.value?.contains(event.target)) close();
  };
  const escape = (event: KeyboardEvent) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    close(true);
  };
  document.addEventListener("pointerdown", outside);
  document.addEventListener("keydown", escape, true);
  onCleanup(() => {
    document.removeEventListener("pointerdown", outside);
    document.removeEventListener("keydown", escape, true);
  });
}, { flush: "post" });
</script>

<template>
  <div ref="root" class="emoji-picker">
    <button
      ref="trigger"
      type="button"
      class="icon-btn composer-edge-btn"
      :class="{ active: pickerOpen }"
      :disabled="disabled"
      aria-label="表情"
      :aria-expanded="pickerOpen"
      :aria-controls="pickerOpen ? panelId : undefined"
      aria-haspopup="dialog"
      @click="toggle"
    ><Smile :size="22" /></button>
    <section v-if="pickerOpen" :id="panelId" class="emoji-picker-panel" role="dialog" aria-label="表情选择">
      <ChatStickerPanel v-if="showStickers" @send="sendSticker" />
      <input v-else ref="searchInput" v-model="query" class="emoji-picker-search"
        type="search" placeholder="搜索表情" aria-label="搜索表情" />
      <div v-if="!showStickers" class="emoji-picker-grid">
        <button
          v-for="emoji in filteredEmojis"
          :key="emoji.token"
          type="button"
          :aria-label="emoji.name"
          :title="emoji.name"
          @click="choose(emoji)"
        ><img :src="emoji.src" alt="" width="32" height="32" loading="lazy" draggable="false" /></button>
        <p v-if="!filteredEmojis.length" role="status">没有找到表情</p>
      </div>
      <div class="emoji-picker-toolbar">
        <div class="emoji-picker-groups" role="group" aria-label="表情分组">
          <button type="button" aria-label="默认表情" title="默认表情" :aria-pressed="!showStickers" @click="showStickers = false">
            <Smile :size="20" aria-hidden="true" />
          </button>
          <button v-if="stickersAvailable" ref="stickerGroupButton" type="button" aria-label="自定义表情" title="自定义表情"
            :aria-pressed="showStickers" @click="showStickers = true">
            <Heart :size="20" aria-hidden="true" />
          </button>
        </div>
        <button type="button" aria-label="关闭表情" @click="close(true)"><X :size="18" aria-hidden="true" /></button>
      </div>
    </section>
  </div>
</template>

<style scoped>
.emoji-picker { flex: 0 0 auto; display: flex; align-items: center; }
.emoji-picker-panel {
  position: absolute;
  bottom: calc(100% + 8px);
  right: 0;
  width: min(360px, 100%);
  max-height: min(320px, 45dvh);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  padding: 10px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--panel);
  color: var(--text);
  box-shadow: 0 8px 28px #0002;
  z-index: 6;
}
.emoji-picker-toolbar {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: space-between;
  margin-top: 6px;
  padding-top: 6px;
  border-top: 1px solid var(--line);
}
.emoji-picker-groups { display: flex; gap: 4px; }
.emoji-picker-toolbar button {
  box-sizing: border-box;
  display: inline-grid;
  width: 36px;
  height: 36px;
  place-items: center;
  padding: 0;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: inherit;
  line-height: 0;
}
.emoji-picker-toolbar svg { display: block; }
.emoji-picker-toolbar button:hover,
.emoji-picker-toolbar button[aria-pressed="true"] { background: color-mix(in srgb, var(--accent) 15%, var(--panel)); }
.emoji-picker-toolbar button:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
.emoji-picker-search { flex: 0 0 auto; min-width: 0; width: 100%; margin-bottom: 6px; padding: 7px 9px; font-size: 14px; }
.emoji-picker-grid {
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(40px, 1fr));
  gap: 4px;
}
.emoji-picker-grid button { display: grid; place-items: center; min-height: 44px; padding: 4px; border: 0; border-radius: 6px; background: transparent; }
.emoji-picker-grid button:hover { background: color-mix(in srgb, var(--accent) 12%, var(--panel)); }
.emoji-picker-grid button:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
.emoji-picker-grid p { grid-column: 1 / -1; text-align: center; color: var(--muted); }
</style>
