import assert from "node:assert/strict";
import test from "node:test";
import { effectScope } from "vue";
import type { BookNoteDTO, BookNoteInput } from "@shared/bookNotes";
import { nearestPassage, placeNoteCards } from "./bookNoteSplit";
import { useBookMarginEdits } from "./useBookMarginEdits";

const note: BookNoteDTO = {
  id: "a", bookId: 1, bookTitle: "书名", chapter: "第一章", fraction: .2, quote: "原文", text: "旧笔记",
  draft: true, color: "#34a853", createdAt: "2026-10-15T00:00:00Z", updatedAt: "2026-10-15T00:00:00Z"
};

test("margin cards track their anchors, pack upward near the bottom and overflow in reading order", () => {
  const items = [{ y: 150, height: 80 }, { y: 150, height: 95 }, { y: 165, height: 45 }];
  assert.deepEqual(placeNoteCards(items, 600), [130, 220, 325]);
  assert.deepEqual(placeNoteCards(items, 300), [50, 140, 245]);
  assert.deepEqual(placeNoteCards(items, 150), [10, 100, 205]);
  assert.deepEqual(placeNoteCards([{ y: 0, height: 80 }], 600), [10]);
});

test("typing while a save is pending drains in order and retains the original note metadata", async () => {
  const scope = effectScope();
  const writes: BookNoteInput[] = [], results: BookNoteDTO[] = [];
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  const editor = scope.run(() => useBookMarginEdits(item => results.push(item), async (bookId, id, input) => {
    assert.equal(bookId, note.bookId);
    assert.equal(id, note.id);
    writes.push(input);
    await pending;
    return { note: { ...note, ...input, text: input.text.trim() } };
  }))!;
  editor.change(note, "第一版");
  const save = editor.flush(note.id);
  editor.change(note, "第二版");
  editor.change(note, "最后一版\n");
  const closing = editor.flushAll();
  assert.equal(writes.length, 1);
  release();
  assert.equal(await save, true);
  assert.equal(await closing, true);
  assert.deepEqual(results.map(item => item.text), ["第一版", "最后一版"]);
  assert.equal(results[1].color, note.color);
  assert.equal(results[1].draft, true);
  assert.equal(results[1].fraction, note.fraction);
  assert.equal(editor.edits.size, 0);
  scope.stop();
});

test("failed writes stay editable, blank plain notes require explicit removal, empty highlights survive", async () => {
  const scope = effectScope();
  const results: string[] = [];
  let calls = 0;
  const editor = scope.run(() => useBookMarginEdits(item => results.push(item.text), async (_bookId, id, input) => {
    if (!calls++) throw new Error("网络中断");
    return { note: { ...note, ...input, id } };
  }))!;
  editor.change(note, "新内容");
  assert.equal(await editor.flushAll(), false);
  assert.equal(editor.edits.get(note.id)?.text, "新内容");
  assert.equal(await editor.flushAll(), true);
  editor.change({ ...note, id: "b", color: undefined }, " ");
  assert.equal(await editor.flushAll(), false);
  editor.discard("b");
  editor.change(note, "");
  assert.equal(await editor.flushAll(), true);
  assert.deepEqual(results, ["新内容", ""]);
  scope.stop();
});

test("stacked reading follows the closest visible passage across gaps", () => {
  const anchors = [{ id: "a", top: 5, bottom: 52, x: 1, y: 30 }, { id: "b", top: 70, bottom: 180, x: 1, y: 125 }];
  assert.equal(nearestPassage(anchors, 35), "a");
  assert.equal(nearestPassage(anchors, 64), "b");
  assert.equal(nearestPassage([], 64), "");
});
