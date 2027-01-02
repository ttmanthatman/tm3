import assert from "node:assert/strict";
import test from "node:test";
import { commentaryPreference, commentaryTarget } from "./commentary";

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

test("unknown or missing preferences restore Wiersbe and a saved choice selects its edition", () => {
  assert.equal(commentaryPreference(null).id, "wiersbe");
  assert.equal(commentaryPreference("obsolete").id, "wiersbe");
  assert.equal(commentaryPreference("newBible").id, "newBible");
  assert.equal(commentaryPreference("lifeApplication").scope, "仅新约");
});

test("new editions resolve actual spine paths, embedded headings and New Testament limits", async () => {
  const creation = { bookCode: "GEN", chapter: 1, verse: 4 };
  const light = await commentaryTarget(creation, "newBible");
  assert.equal(light?.sectionHref, "index_split_000.html");
  assert.equal(light?.paragraph, 459);
  assert.deepEqual(await commentaryTarget({ ...creation, verse: 5 }, "newBible"), light);
  assert.equal(await commentaryTarget(creation, "lifeApplication"), null);
  const burial = await commentaryTarget({ bookCode: "GEN", chapter: 50, verse: 3 }, "newBible");
  assert.equal(burial?.section, 3);
  assert.equal(burial?.paragraph, 34);
  const call = await commentaryTarget({ bookCode: "REV", chapter: 1, verse: 9 }, "newBible");
  assert.equal(call?.sectionHref, "index_split_049.html");
  assert.equal(call?.heading, 1);
  const john = { bookCode: "JHN", chapter: 3, verse: 16 };
  const life = await commentaryTarget(john, "lifeApplication");
  assert.equal(life?.sectionHref, "index_split_081.html");
  assert.equal(life?.paragraph, 21);
  assert.notEqual(life?.revision, (await commentaryTarget(john, "newBible"))?.revision);
  assert.notEqual(life?.revision, (await commentaryTarget(john))?.revision);
});

test("new commentary indexes have contiguous verse ranges with valid addresses throughout", async () => {
  for (const [edition, count, verseCount, sections] of [
    [(await import("./newBibleCommentaryIndex.json")).default, 66, 31104, 55],
    [(await import("./lifeApplicationIndex.json")).default, 27, 7959, 308]
  ] as const) {
    assert.match(edition.revision, /^[a-f0-9]{64}$/);
    assert.equal(Object.keys(edition.books).length, count);
    let verses = 0;
    let previousBookEnd = [0, 0];
    for (const [book, chapters] of Object.entries(edition.books)) {
      let bookEnd = [0, 0];
      let previousChapter = 0;
      for (const [chapter, ranges] of Object.entries<number[][]>(chapters)) {
        assert.equal(Number(chapter), ++previousChapter);
        let previous = 0;
        for (const [first, last, section, paragraph, heading] of ranges) {
          assert.equal(first, previous + 1, `${book} ${chapter}:${first}`);
          assert.ok(last >= first && section >= 2 && section <= sections && paragraph >= 0);
          assert.ok(heading === undefined || heading > 0);
          // A numeric outline in the next book must never be used for the last chapter.
          assert.ok(section > previousBookEnd[0] || (section === previousBookEnd[0] && paragraph > previousBookEnd[1]), book);
          if (section > bookEnd[0] || (section === bookEnd[0] && paragraph > bookEnd[1])) bookEnd = [section, paragraph];
          previous = last;
        }
        verses += previous;
      }
      previousBookEnd = bookEnd;
    }
    assert.equal(verses, verseCount);
  }
});
