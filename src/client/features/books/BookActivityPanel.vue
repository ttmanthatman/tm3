<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { RefreshCw } from "lucide-vue-next";
import type { AdminBookDTO } from "@shared/types";
import type { BookReaderStats, ReadingSpan } from "@shared/bookActivity";
import { api } from "../../api";

const catalog = ref<AdminBookDTO[]>([]);
const selected = ref<number>();
const readers = ref<BookReaderStats[]>([]);
const refresh = ref(0);
const loading = ref(true);
const error = ref("");
const title = computed(() => catalog.value.find(book => book.id === selected.value)?.title);

watch([selected, refresh], async ([id], _, onCleanup) => {
  const controller = new AbortController();
  const { signal } = controller;
  onCleanup(() => controller.abort());
  readers.value = [];
  loading.value = true;
  error.value = "";
  try {
    if (!id) {
      const result = await api<{ books: AdminBookDTO[] }>("/api/admin/books", { signal });
      if (signal.aborted) return;
      catalog.value = result.books.filter(book => !book.deletedAt);
      selected.value = catalog.value[0]?.id;
    } else {
      const result = await api<{ readers: BookReaderStats[] }>(`/api/admin/books/${id}/activity`, { signal });
      if (!signal.aborted) readers.value = result.readers;
    }
  } catch (cause) {
    if (!signal.aborted) error.value = cause instanceof Error ? cause.message : "加载阅读情况失败";
  } finally {
    if (!signal.aborted) loading.value = false;
  }
}, { immediate: true });

function duration(seconds: number) {
  const h = Math.floor(seconds / 3600), m = Math.floor(seconds / 60) % 60;
  return [h && h + "小时", m && m + "分", seconds % 60 && seconds % 60 + "秒"].filter(Boolean).join("") || "暂无时长";
}
function percent(value: number) {
  return (value * 100).toFixed(2).replace(/\.?0+$/, "") + "%";
}
function coverage(spans: ReadingSpan[]) {
  return percent(spans.reduce((total, [a, b]) => total + b - a, 0));
}
</script>

<template>
  <section class="activity" aria-label="图书阅读情况">
    <div class="report">
      <div class="picker">
        <select v-model="selected" aria-label="选择图书" :disabled="!catalog.length">
          <option v-for="book in catalog" :key="book.id" :value="book.id">
            {{ book.title }}{{ book.author ? ' · ' + book.author : '' }}{{ book.isPublished ? '' : '（已下架）' }}
          </option>
        </select>
        <button type="button" aria-label="刷新阅读情况" :disabled="loading" @click="refresh++"><RefreshCw aria-hidden="true" :size="17" /></button>
      </div>
      <p v-if="loading" role="status">正在读取…</p>
      <p v-else-if="error" role="alert">{{ error }}</p>
      <p v-else-if="!selected">暂无图书</p>
      <template v-else>
        <h3>{{ title }}</h3>
        <div class="legend">
          <strong>{{ readers.length }} 位读者</strong>
          <span>已读</span><span>未记录</span>
        </div>
        <p v-if="!readers.length">这本书还没有阅读记录。</p>
        <article v-for="reader in readers" :key="reader.id">
          <div class="identity">
            <strong>{{ reader.displayName }} <small>@{{ reader.username }}</small></strong>
            <b>{{ duration(reader.seconds) }}</b>
          </div>
          <template v-if="reader.spans.length">
            <div class="track" role="img" :aria-label="'已读 ' + coverage(reader.spans)">
              <i v-for="[start, end] in reader.spans" :key="start"
                :style="{ left: start * 100 + '%', width: (end - start) * 100 + '%' }"></i>
            </div>
            <details>
              <summary>已读 {{ coverage(reader.spans) }} · {{ reader.spans.length }} 个区间</summary>
              <span v-for="[start, end] in reader.spans" :key="start">{{ percent(start) }} – {{ percent(end) }}</span>
            </details>
          </template>
          <small v-else>仅有历史位置，暂无已读区间</small>
          <small v-if="reader.lastPosition !== null">上次位置 {{ percent(reader.lastPosition) }}</small>
        </article>
        <p class="hint">按正文在前台显示的时间和范围估算。连续两分钟无操作暂停计时。历史进度仅显示上次位置。</p>
      </template>
    </div>
  </section>
</template>

<style scoped>
.activity { flex: 1; min-height: 0; overflow: auto; overscroll-behavior: contain; padding: 18px 14px calc(24px + var(--safe-bottom, 0px)); }
.report { max-width: 720px; margin: auto; overflow-wrap: anywhere; font-size: 14px; font-variant-numeric: tabular-nums; }
.picker, .identity, .legend { display: flex; align-items: center; gap: 10px; }
select, button { height: 44px; color: inherit; background: transparent; border: 1px solid var(--line); border-radius: 10px; cursor: pointer; font: inherit; }
select { flex: 1; min-width: 0; padding-inline: 10px; text-overflow: ellipsis; }
button { width: 44px; display: grid; place-items: center; }
h3 { font-size: 20px; margin: 22px 0 10px; }
.legend { margin-bottom: 14px; font-size: 13px; }
strong { flex: 1; min-width: 0; }
.legend span::before { content: ""; display: inline-block; width: 10px; height: 10px; margin-right: 5px; border-radius: 3px; background: #28796a; }
.legend span:last-child::before, .track { background: #cfcebf; }
article { background: #fffefb; color: #343a37; border-radius: 12px; padding: 16px; margin: 10px 0; border: 1px solid #31241418; }
small, details, .hint { font-size: 13px; font-weight: 400; line-height: 1.7; opacity: .82; }
article > small { display: block; }
.track { position: relative; height: 12px; border-radius: 5px; overflow: hidden; margin: 12px 0 8px; }
.track i { position: absolute; height: 100%; background: #28796a; min-width: 1px; }
summary { cursor: pointer; }
details span { display: inline-block; margin-right: 12px; }
</style>
