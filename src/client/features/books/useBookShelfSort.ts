import { computed, ref, watch, type Ref } from "vue";
import type { BookDTO } from "@shared/types";

const sortModes = ["upload", "recent", "name"] as const;
type SortMode = typeof sortModes[number];
const titleOrder = new Intl.Collator("zh-Hans-CN", { numeric: true, sensitivity: "base" });

function readSetting(key: string): string | null {
  try { return localStorage.getItem(key); }
  catch { return null; }
}

function writeSetting(key: string, value: string) {
  try { localStorage.setItem(key, value); }
  catch { /* Sorting still works while the shelf is open. */ }
}

function readHistory(key: string): number[] | null {
  const stored = readSetting(key);
  if (stored === null) return null;
  try {
    const value: unknown = JSON.parse(stored);
    // The original resume setting stored just one book ID.
    const ids: unknown[] = Array.isArray(value) ? value : [value];
    return ids.filter((id): id is number => typeof id === "number" && Number.isSafeInteger(id) && id > 0);
  } catch { return null; }
}

export function useBookShelfSort(books: Ref<BookDTO[]>, accountId: () => number | undefined) {
  const account = computed(() => accountId() ?? "guest");
  const sortKey = computed(() => `book-shelf-sort.${account.value}`);
  const historyKey = computed(() => `book-last-read.${account.value}`);
  const sortMode = ref<SortMode>("upload");
  const history = ref<number[]>([]);

  watch(account, () => {
    const storedSort = readSetting(sortKey.value);
    sortMode.value = sortModes.find(mode => mode === storedSort) ?? "upload";
    history.value = readHistory(historyKey.value) ?? [];
  }, { immediate: true, flush: "sync" });

  const sort = computed({
    get: () => sortMode.value,
    set(mode: SortMode) {
      sortMode.value = mode;
      writeSetting(sortKey.value, mode);
    }
  });

  const sortedBooks = computed(() => {
    const ranks = new Map(history.value.map((id, index) => [id, index]));
    return [...books.value].sort((a, b) => {
      if (sort.value === "recent") {
        const rankOrder = (ranks.get(a.id) ?? history.value.length) - (ranks.get(b.id) ?? history.value.length);
        if (rankOrder) return rankOrder;
      }
      if (sort.value === "name") {
        const nameOrder = titleOrder.compare(a.title, b.title);
        if (nameOrder) return nameOrder;
      }
      return b.createdAt.localeCompare(a.createdAt) || b.id - a.id;
    });
  });

  function recordOpen(bookId: number) {
    const previous = readHistory(historyKey.value) ?? history.value;
    history.value = [bookId, ...previous.filter(id => id !== bookId)];
    writeSetting(historyKey.value, JSON.stringify(history.value));
  }

  return { sort, sortedBooks, recordOpen, lastOpenedBookId: computed(() => history.value[0]) };
}
