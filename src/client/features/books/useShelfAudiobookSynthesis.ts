import { computed, ref, watch } from "vue";
import { MAX_AUDIOBOOK_SYNTHESIS_SELECTION, type ShelfAudiobookSynthesis } from "@shared/audiobook";
import { api } from "../../api";

const endpoint = "/api/admin/books/audiobook-synthesis";

export function useShelfAudiobookSynthesis(visible: () => boolean) {
  const settings = ref<ShelfAudiobookSynthesis | null>(null);
  const selectionOpen = ref(false);
  const selectedIds = ref(new Set<number>());
  const synthesisBusy = ref(false);
  const loading = ref(false);
  const error = ref("");
  const notice = ref("");
  const books = computed(() => new Map(settings.value?.books.map(book => [book.id, book.enabled])));
  const globalStatus = computed(() => settings.value?.globalStatus);
  const selectionFull = computed(() => selectedIds.value.size >= MAX_AUDIOBOOK_SYNTHESIS_SELECTION);
  const reload = ref(0);

  function cancelSelection() {
    selectionOpen.value = false;
    selectedIds.value = new Set();
  }

  watch([visible, reload], async ([show], _, onCleanup) => {
    cancelSelection();
    settings.value = null;
    error.value = "";
    notice.value = "";
    loading.value = show;
    if (!show) return;

    const request = new AbortController();
    onCleanup(() => request.abort());
    try {
      const result = await api<ShelfAudiobookSynthesis>(endpoint, { signal: request.signal });
      if (!request.signal.aborted) settings.value = result;
    } catch (cause) {
      if (!request.signal.aborted) error.value = cause instanceof Error ? cause.message : "语音合成状态加载失败";
    } finally {
      if (!request.signal.aborted) loading.value = false;
    }
  }, { immediate: true });

  function toggleSelected(id: number) {
    if (synthesisBusy.value || !books.value.has(id)) return;
    if (selectedIds.value.delete(id) || selectionFull.value) return;
    selectedIds.value.add(id);
  }

  async function save(ids: number[], enabled: boolean) {
    if (synthesisBusy.value || !ids.length) return;
    synthesisBusy.value = true;
    error.value = "";
    notice.value = "";
    try {
      await api(endpoint, { method: "PATCH", body: JSON.stringify({ bookIds: ids, enabled }) });
      const updated = new Set(ids);
      if (settings.value) {
        settings.value.books = settings.value.books.map(book => updated.has(book.id) ? { ...book, enabled } : book);
        notice.value = `已为 ${ids.length} 本有声书${enabled ? "开启" : "关闭"}语音合成`;
        cancelSelection();
      }
    } catch (cause) {
      if (visible()) error.value = cause instanceof Error ? cause.message : "语音合成设置保存失败";
    } finally {
      synthesisBusy.value = false;
    }
  }

  return {
    books, globalStatus, selectionOpen, selectedIds, selectionFull, synthesisBusy, loading, error, notice,
    cancelSelection, toggleSelected, save, reload: () => { reload.value++; }
  };
}
