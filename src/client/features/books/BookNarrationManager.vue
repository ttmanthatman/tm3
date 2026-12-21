<script setup lang="ts">
import { computed, ref } from "vue";
import { Headphones, Search, Trash2, Upload } from "lucide-vue-next";
import type { BookDTO } from "@shared/types";
import type { BookNarrationEntry } from "@shared/bookNarration";
import { api } from "../../api";
import AppModal from "../../components/ui/AppModal.vue";
import BookShareCover from "./BookShareCover.vue";

const props = defineProps<{ books: BookDTO[]; narrations: Map<number, BookNarrationEntry>; uploadBusy: boolean }>();
const emit = defineEmits<{ upload: [book: BookDTO]; play: [book: BookDTO]; refresh: [] }>();
const query = ref("");
const filter = ref<"all" | "ready" | "missing">("all");
const selected = ref(new Set<number>());
const confirmOpen = ref(false);
const busy = ref(false);
const error = ref("");
const matching = computed(() => {
  const search = query.value.trim().toLowerCase();
  return props.books.filter(book => {
    const hasNarration = props.narrations.has(book.id);
    return (filter.value === "all" || (filter.value === "ready") === hasNarration) &&
      (!search || book.title.toLowerCase().includes(search) || book.author.toLowerCase().includes(search));
  });
});
const selectable = computed(() => matching.value.filter(book => props.narrations.has(book.id)));
const selectedIds = computed(() => [...selected.value].filter(id => props.narrations.has(id)));
const selectedAll = computed(() => !!selectable.value.length && selectable.value.every(book => selected.value.has(book.id)));

function selectDisplayed(checked: boolean) {
  for (const book of selectable.value) {
    if (checked) selected.value.add(book.id);
    else selected.value.delete(book.id);
  }
}

async function removeSelected() {
  busy.value = true;
  error.value = "";
  try {
    const ids = selectedIds.value;
    for (let offset = 0; offset < ids.length; offset += 100) {
      await api("/api/admin/book-narrations/remove", {
        method: "POST", body: JSON.stringify({ bookIds: ids.slice(offset, offset + 100) })
      });
    }
    selected.value.clear();
    confirmOpen.value = false;
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "移除解说失败";
  } finally {
    emit("refresh");
    busy.value = false;
  }
}
</script>

<template>
  <section class="narration-manager" aria-label="图书解说管理">
    <div class="narration-toolbar">
      <label class="narration-search"><Search :size="16" /><input v-model="query" aria-label="搜索解说图书" placeholder="搜索书名或作者" /></label>
      <select v-model="filter" class="book-btn" aria-label="筛选解说状态">
        <option value="all">全部图书</option>
        <option value="ready">已有解说</option>
        <option value="missing">未上传解说</option>
      </select>
    </div>
    <div class="narration-selection">
      <label><input type="checkbox" :checked="selectedAll" :disabled="!selectable.length || busy || uploadBusy"
        @change="selectDisplayed(($event.target as HTMLInputElement).checked)" /> 选择当前列表</label>
      <button class="book-btn" type="button" :disabled="!selectedIds.length || busy || uploadBusy" @click="confirmOpen = true">
        <Trash2 :size="16" /> 移除所选解说<span v-if="selectedIds.length">（{{ selectedIds.length }}）</span>
      </button>
    </div>
    <p v-if="!matching.length" class="narration-empty">没有符合条件的图书</p>
    <ul v-else class="narration-list">
      <li v-for="book in matching" :key="book.id" class="narration-row">
        <input v-model="selected" type="checkbox" :value="book.id" :aria-label="`选择《${book.title}》解说`"
          :disabled="!narrations.has(book.id) || busy || uploadBusy" />
        <BookShareCover :book-id="book.id" :title="book.title" />
        <div class="narration-meta">
          <strong>{{ book.title }}</strong>
          <small>{{ narrations.has(book.id) ? "已有解说" : "未上传解说" }}{{ book.isPublished === false ? " · 未上架" : "" }}</small>
        </div>
        <div class="narration-actions">
          <button v-if="narrations.has(book.id)" class="book-btn" type="button" :aria-label="`听《${book.title}》解说`" @click="emit('play', book)">
            <Headphones :size="16" /> 试听
          </button>
          <button class="book-btn" type="button" :disabled="uploadBusy || busy" @click="emit('upload', book)">
            <Upload :size="16" /> {{ narrations.has(book.id) ? "更换" : "上传" }}
          </button>
        </div>
      </li>
    </ul>

    <AppModal :open="confirmOpen" title="移除图书解说" :busy="busy" @close="confirmOpen = false">
      <p>移除所选的 {{ selectedIds.length }} 段解说后，原来的分享卡片将无法播放。</p>
      <p v-if="error" role="alert">{{ error }}</p>
      <div class="narration-actions">
        <button class="book-btn" type="button" :disabled="busy" @click="confirmOpen = false">取消</button>
        <button class="book-btn" type="button" :disabled="busy || !selectedIds.length" @click="removeSelected">{{ busy ? "正在移除…" : "确认移除" }}</button>
      </div>
    </AppModal>
  </section>
</template>

<style scoped>
.narration-manager {
  flex: 1;
  min-height: 0;
  width: min(100%, 56rem);
  box-sizing: border-box;
  margin: 0 auto;
  padding: .8rem .8rem calc(.8rem + var(--safe-bottom, 0px));
  overflow-y: auto;
  overscroll-behavior: contain;
}
.narration-toolbar, .narration-selection, .narration-actions { display: flex; flex-wrap: wrap; align-items: center; gap: .45rem; }
.narration-toolbar { margin-bottom: .6rem; }
.narration-selection { justify-content: space-between; }
.narration-selection label { display: flex; align-items: center; gap: .25rem; }
.narration-search { display: flex; flex: 1 1 10rem; align-items: center; gap: .45rem; border: 1px solid var(--line); border-radius: .55rem; padding: .5rem; }
.narration-search input { color: inherit; font: inherit; min-width: 0; width: 100%; border: 0; background: none; }
.narration-list { list-style: none; margin: .65rem 0 0; padding: 0; }
.narration-row { display: grid; grid-template-columns: auto 2.15rem minmax(0, 1fr) auto; align-items: center; gap: .55rem; padding: .55rem 0; border-top: 1px solid var(--line); }
.narration-meta { display: grid; min-width: 0; gap: .25rem; overflow-wrap: anywhere; }
.narration-meta small, .narration-empty { opacity: .75; }
.narration-actions .book-btn, .narration-selection .book-btn { display: inline-flex; align-items: center; gap: .25rem; color: inherit; font-size: .85rem; }
.book-btn { min-height: 2.25rem; border: 1px solid var(--line); border-radius: .55rem; background: transparent; color: inherit; padding: .3rem .55rem; font: inherit; }
button.book-btn:not(:disabled) { cursor: pointer; }
button.book-btn:disabled { opacity: .5; }
@media (max-width: 480px) {
  .narration-row { grid-template-columns: auto 2.15rem minmax(0, 1fr); }
  .narration-row .narration-actions { grid-column: 3; }
}
</style>
