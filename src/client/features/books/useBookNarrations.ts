import { computed, ref, toValue, watch, type MaybeRefOrGetter } from "vue";
import type { BookNarrationEntry } from "@shared/bookNarration";
import { api } from "../../api";

export type BookNarrationCatalog = ReturnType<typeof useBookNarrations>;

export function useBookNarrations(accountId: MaybeRefOrGetter<number | undefined>) {
  const books = ref<BookNarrationEntry[]>([]);
  const byBookId = computed(() => new Map(books.value.map(book => [book.bookId, book])));
  const loading = ref(false);
  const error = ref("");
  let requestVersion = 0;
  let pending: Promise<void> | null = null;

  watch(() => toValue(accountId), () => {
    ++requestVersion;
    books.value = [];
    loading.value = false;
    error.value = "";
    pending = null;
  }, { flush: "sync" });

  function reload(force = false) {
    if (!toValue(accountId)) return Promise.resolve();
    if (pending && !force) return pending;
    const version = ++requestVersion;
    loading.value = true;
    pending = api<{ narrations: BookNarrationEntry[] }>("/api/book-narrations").then(result => {
      if (version !== requestVersion) return;
      books.value = result.narrations;
      error.value = "";
    }).catch(() => {
      if (version === requestVersion) error.value = "图书解说列表加载失败";
    }).finally(() => {
      if (version !== requestVersion) return;
      pending = null;
      loading.value = false;
    });
    return pending;
  }

  return { books, byBookId, loading, error, reload };
}
