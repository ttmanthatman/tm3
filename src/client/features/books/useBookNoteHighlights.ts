import { onScopeDispose, ref, shallowRef } from "vue";
import type { BookNoteDTO } from "@shared/bookNotes";
import { bookNotesClient } from "./bookNotesClient";
import { bookNoteRangeFraction, renderBookNoteHighlights, type BookNoteArea, type BookNoteHighlights } from "./bookNoteHighlights";
import type { BookReadingContext } from "./bookReading";
import type { BookPublication } from "./bookLocator";

type Section = { index: number; href: string; marks: BookNoteHighlights | null; areas: BookNoteArea[] };

export function useBookNoteHighlights(options: {
  bookId: () => number | undefined;
  accountId: () => number | undefined;
  sectionFractions: () => number[];
  chapter: (index: number) => string;
  openNote: (note: BookNoteDTO) => void;
  publication?: () => BookPublication | null;
  sectionHref?: (index: number) => string;
  cfiRange?: (cfi: string, doc: Document) => Range | null;
}) {
  const error = ref("");
  const documents = new Map<Document, Section>();
  const layout = ref(0);
  const notes = shallowRef<BookNoteDTO[]>([]);
  const loading = ref(false);
  let sequence = 0;
  function saved(note: BookNoteDTO) {
    if (options.bookId() !== note.bookId) return;
    // An older list response must not replace a completed inline edit.
    if (loading.value) void reload();
    notes.value = notes.value.map(item => item.id === note.id ? note : item);
  }
  function render(doc: Document, entry: Section) {
    entry.marks?.destroy();
    entry.areas = []; layout.value++;
    const starts = options.sectionFractions();
    entry.marks = renderBookNoteHighlights(doc, notes.value, {
      publication: options.publication?.(), sectionHref: entry.href || undefined, cfiRange: cfi => options.cfiRange?.(cfi, doc) ?? null,
      startFraction: starts[entry.index] ?? 0,
      endFraction: starts[entry.index + 1] ?? 1,
      onLayout(areas) { entry.areas = areas; layout.value++; },
      onOpen(note) { options.openNote(notes.value.find(item => item.id === note.id) ?? note); }
    });
  }
  function bind(doc: Document, index: number) {
    for (const [previous, entry] of documents) {
      if (previous !== doc && !previous.defaultView?.frameElement?.isConnected) {
        entry.marks?.destroy(); documents.delete(previous);
      }
    }
    documents.get(doc)?.marks?.destroy();
    const entry: Section = { index, href: options.sectionHref?.(index) ?? "", marks: null, areas: [] };
    documents.set(doc, entry); render(doc, entry);
  }
  async function reload(bookId = options.bookId()) {
    if (!bookId || bookId !== options.bookId() || !options.accountId()) return;
    const request = ++sequence, accountId = options.accountId();
    error.value = ""; loading.value = true;
    try {
      const result = await bookNotesClient.list(bookId);
      if (request !== sequence || options.bookId() !== bookId || options.accountId() !== accountId) return;
      notes.value = result.notes;
      for (const [doc, entry] of documents) render(doc, entry);
    } catch (cause) {
      if (request === sequence) error.value = cause instanceof Error ? cause.message : "笔记高亮读取失败";
    } finally { if (request === sequence) loading.value = false; }
  }
  function unbind(doc: Document) { documents.get(doc)?.marks?.destroy(); documents.delete(doc); layout.value++; }
  function refresh() { for (const entry of documents.values()) entry.marks?.refresh(); }
  function reset() {
    sequence++;
    for (const entry of documents.values()) entry.marks?.destroy();
    documents.clear(); layout.value++; notes.value = []; loading.value = false; error.value = "";
  }
  function selectionContext(doc: Document, context: BookReadingContext): BookReadingContext {
    const entry = documents.get(doc), selected = doc.getSelection();
    if (!entry || !selected?.rangeCount || !doc.body) return context;
    const starts = options.sectionFractions();
    const start = starts[entry.index] ?? 0, end = starts[entry.index + 1] ?? 1;
    const range = selected.getRangeAt(0);
    if (!doc.body.contains(range.startContainer)) return context;
    const localFraction = bookNoteRangeFraction(doc, range);
    if (localFraction === null) return context;
    const fraction = Math.min(end - Number.EPSILON, start + (end - start) * localFraction);
    return { ...context, fraction, chapter: options.chapter(entry.index) || context.chapter };
  }
  onScopeDispose(reset);
  return { error, documents, notes, loading, layout, saved, bind, unbind, reload, refresh, reset, selectionContext };
}
