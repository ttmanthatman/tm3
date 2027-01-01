import assert from "node:assert/strict";
import test from "node:test";
import { commentaryTarget } from "./wiersbeCommentary";

test("commentary follows the exposition across verse boundaries and editions", async () => {
  const matthew = (verse: number) => commentaryTarget({ bookCode: "MAT", chapter: 1, verse });
  const genealogy = await matthew(3);
  assert.ok(genealogy);
  assert.deepEqual(await matthew(17), genealogy);
  const birth = await matthew(18);
  assert.ok(birth);
  assert.equal(birth.revision, genealogy.revision);
  assert.notEqual(birth.paragraph, genealogy.paragraph);
  const creation = await commentaryTarget({ bookCode: "GEN", chapter: 1, verse: 4 });
  assert.ok(creation);
  assert.notEqual(creation.revision, genealogy.revision);
  assert.ok(await commentaryTarget({ bookCode: "3JN", chapter: 1, verse: 15 }));
  assert.equal(await commentaryTarget({ bookCode: "SNG", chapter: 1, verse: 1 }), null);
});

test("commentary ranges are positive, ordered, and never overlap within a chapter", async () => {
  const books = new Set<string>();
  for (const edition of (await import("./wiersbeIndex.json")).default) {
    assert.match(edition.revision, /^[a-f0-9]{64}$/);
    const booksByCode: Partial<Record<string, Record<number, number[][]>>> = edition.books;
    for (const [code, chapters] of Object.entries(booksByCode)) {
      assert.ok(chapters);
      assert.ok(!books.has(code));
      books.add(code);
      for (const [chapter, ranges] of Object.entries(chapters)) {
        let previous = 0;
        for (const [first, last, section, paragraph] of ranges) {
          assert.ok(first > previous && last >= first && section >= 1 && paragraph >= 0, `${code} ${chapter}:${first}`);
          previous = last;
        }
      }
    }
  }
});
