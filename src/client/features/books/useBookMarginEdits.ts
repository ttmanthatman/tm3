import { onScopeDispose, reactive, shallowReactive } from "vue";
import { bookNoteHasContent, type BookNoteDTO } from "@shared/bookNotes";
import { bookNotesClient } from "./bookNotesClient";

type Edit = { text: string; error: string; busy: boolean; note: BookNoteDTO };

export function useBookMarginEdits(saved: (note: BookNoteDTO) => void, save = bookNotesClient.save) {
  const edits = shallowReactive(new Map<string, Edit>());
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  const writes = new Map<string, Promise<boolean>>();
  function cancelTimer(id: string) {
    clearTimeout(timers.get(id));
    timers.delete(id);
  }
  function change(note: BookNoteDTO, text: string) {
    const edit = edits.get(note.id) ?? reactive({ text, note, busy: false, error: "" });
    edit.text = text;
    edit.error = "";
    edits.set(note.id, edit);
    cancelTimer(note.id);
    timers.set(note.id, setTimeout(() => void flush(note.id), 750));
  }
  // Only one PUT per note at a time. Changes made during a write must reach
  // the server after it, even when the user has already focused another card.
  async function write(id: string, edit: Edit) {
    edit.busy = true;
    edit.error = "";
    try {
      while (edits.get(id) === edit && edit.text.trim() !== edit.note.text) {
        const { bookId, quote, chapter, fraction, locator, color, handwriting, draft } = edit.note;
        if (!color && !bookNoteHasContent({ text: edit.text, handwriting })) {
          edit.error = "笔记不能为空。删除请用完整编辑。";
          return false;
        }
        const { note } = await save(bookId, id, { text: edit.text, quote, chapter, fraction, locator, color, handwriting, draft });
        if (edits.get(id) !== edit) return false;
        edit.note = note;
        saved(note);
      }
      edits.delete(id);
      return true;
    } catch (error) {
      edit.error = error instanceof Error ? error.message : "保存失败，请重试";
      return false;
    } finally {
      cancelTimer(id);
      edit.busy = false;
    }
  }
  function flush(id: string): Promise<boolean> {
    cancelTimer(id);
    const edit = edits.get(id);
    if (!edit) return Promise.resolve(true);
    const writing = writes.get(id);
    if (writing) return writing;
    const task = write(id, edit).finally(() => writes.delete(id));
    writes.set(id, task);
    return task;
  }
  async function flushAll() {
    return (await Promise.all([...edits.keys()].map(flush))).every(Boolean);
  }
  function discard(id: string) {
    if (edits.get(id)?.busy) return;
    cancelTimer(id);
    edits.delete(id);
  }
  onScopeDispose(() => {
    for (const id of timers.keys()) cancelTimer(id);
    edits.clear();
  });
  return { edits, change, flush, flushAll, discard };
}
