/// <reference types="node" />

import assert from "node:assert/strict";
import test from "node:test";
import {
  bookTapAction,
  bookFootnoteTargetId,
  bookScrollDirection,
  buildBookCSS,
  globalFraction,
  continuousScrollTopForFraction,
  globalFractionFromSectionOffset,
  isBookTouchDrag,
  nudgeFromSectionBoundaries,
  paginatedBookFraction,
  readerLayoutMetrics,
  readerStyleFromStored,
  resolveBookLink,
  sectionFractions,
  sectionAtFraction,
  DEFAULT_READER_STYLE
} from "./reader.js";

test("reader defaults to continuous scrolling", () => {
  assert.equal(DEFAULT_READER_STYLE.flow, "scrolled");
  assert.equal(DEFAULT_READER_STYLE.margin, 16);
});

test("reader migrates the old 48px default but preserves user-selected margins", () => {
  assert.equal(readerStyleFromStored(null).margin, 16);
  assert.equal(readerStyleFromStored({ margin: 48 }).margin, 16);
  assert.equal(readerStyleFromStored({ margin: 32 }).margin, 32);
});

test("paginated tap zones keep the whole right edge actionable", () => {
  assert.equal(bookTapAction("paginated", 0.12), "previous");
  assert.equal(bookTapAction("paginated", 0.5), "toggle-chrome");
  assert.equal(bookTapAction("paginated", 0.88), "next");
  assert.equal(bookTapAction("scrolled", 0.88), "toggle-chrome");
});

test("a touch scroll is not treated as a content tap", () => {
  assert.equal(isBookTouchDrag(3, 4), false);
  assert.equal(isBookTouchDrag(0, 12), false);
  assert.equal(isBookTouchDrag(0, 19), true);
  assert.equal(isBookTouchDrag(18, 7), true);
});

test("continuous reader derives chrome direction from its native scroll position", () => {
  assert.equal(bookScrollDirection(100, 100.5), null);
  assert.equal(bookScrollDirection(100, 120), "down");
  assert.equal(bookScrollDirection(120, 100), "up");
});

test("standard EPUB noteref links expose their current-document target", () => {
  const noteref = {
    getAttributeNS: (_namespace: string, name: string) => name === "type" ? "noteref" : null,
    getAttribute: () => null
  } as unknown as Element;
  const ordinaryLink = {
    getAttributeNS: () => null,
    getAttribute: () => null
  } as unknown as Element;
  assert.equal(bookFootnoteTargetId(noteref, "chapter.xhtml#fnfm01-1"), "fnfm01-1");
  assert.equal(bookFootnoteTargetId(noteref, "#note%202"), "note 2");
  assert.equal(bookFootnoteTargetId(ordinaryLink, "#fnfm01-1"), null);
  assert.equal(bookFootnoteTargetId(noteref, "chapter.xhtml"), null);
});

test("footnote handling wins over chapter navigation", async () => {
  const anchor = {} as Element;
  let footnoteCalls = 0;
  const footnotes = {
    handle(_book: unknown, event: { preventDefault(): void }) {
      footnoteCalls += 1;
      event.preventDefault();
      return Promise.resolve();
    }
  };
  const resolution = resolveBookLink({ sections: [], isExternal: () => false }, footnotes, anchor, "chapter.xhtml#note-1");
  assert.equal(resolution.kind, "footnote");
  assert.equal(footnoteCalls, 1);
  await resolution.task;
});

test("ordinary internal and external links keep their normal destinations", () => {
  let footnoteCalls = 0;
  const footnotes = { handle: () => { footnoteCalls += 1; return undefined; } };
  const internal = resolveBookLink({ sections: [], isExternal: () => false }, footnotes, {} as Element, "chapter-2.xhtml");
  const external = resolveBookLink({ sections: [], isExternal: () => true }, footnotes, {} as Element, "https://example.com");
  assert.equal(internal.kind, "navigate");
  assert.equal(external.kind, "external");
  assert.equal(footnoteCalls, 1);
});

test("continuous reader maps section offsets to stable whole-book progress", () => {
  const starts = [0, 0.2, 0.6, 1];
  assert.deepEqual(sectionAtFraction(starts, 0.5), { index: 1, fraction: 0.75 });
  assert.equal(globalFractionFromSectionOffset(starts, 1, 300, 400), 0.5);
  assert.equal(globalFractionFromSectionOffset(starts, 2, 400, 400), 0.9999);
});

test("continuous reader derives section boundaries from EPUB sizes", () => {
  assert.deepEqual(sectionFractions([{ size: 10, load: async () => null }, { size: 30, load: async () => null }]), [0, 0.25, 1]);
  assert.deepEqual(sectionFractions([
    { size: 10, load: async () => null },
    { size: 80, linear: "no", load: async () => null },
    { size: 30, load: async () => null }
  ]), [0, 0.25, 0.25, 1]);
});

test("globalFraction converts section fraction to whole-book fraction", () => {
  const starts = [0, 0.25, 0.5, 0.75, 1];
  assert.equal(globalFraction(starts, 0, 0), 0);
  assert.equal(globalFraction(starts, 1, 0.5), 0.375);
  assert.equal(globalFraction(starts, 3, 1), 0.9999);
  assert.equal(globalFraction(starts, 0, 1), 0.25);
});

test("globalFraction clamps extreme fraction values", () => {
  const starts = [0, 0.5, 1];
  assert.equal(globalFraction(starts, 1, 10), 0.9999);
  assert.equal(globalFraction(starts, 0, -1), 0);
});

test("nudgeFromSectionBoundaries pushes boundary values inside their section", () => {
  const starts = [0, 0.2428, 0.5, 0.7506, 1];
  const nudged = nudgeFromSectionBoundaries(starts, 0.7506);
  assert.ok(Math.abs(nudged - 0.7506) >= 1e-4 - 1e-9);
  assert.ok(nudged < 0.7506);
  // 非边界值原样返回
  assert.equal(nudgeFromSectionBoundaries(starts, 0.42), 0.42);
});

test("buildBookCSS reflects theme, font size and spacing", () => {
  assert.match(buildBookCSS(readerStyleFromStored({ theme: "bear" })), /#0b3640/);
  const dark = buildBookCSS({ theme: "dark", fontPct: 120, spacing: 1.8, margin: 48, flow: "paginated" });
  assert.match(dark, /#161617/);
  assert.match(dark, /font-size: 19\.2px !important/);
  assert.match(dark, /line-height: 1\.8/);
  const sepia = buildBookCSS({ theme: "sepia", fontPct: 100, spacing: 1.6, margin: 48, flow: "scrolled" });
  assert.match(sepia, /#f7f0e0/);
});

test("readerLayoutMetrics maps margin to foliate layout attributes", () => {
  // 桌面横屏双栏：正文栏宽 = (舞台宽 − 边距×2) / 2
  const desktop = readerLayoutMetrics({ ...DEFAULT_READER_STYLE, margin: 16, flow: "paginated" }, 1849, 1000);
  assert.equal(desktop.maxInlineSize, Math.round((1849 - 32) / 2));
  // gap 百分比反解后折成 px 应约等于边距：a/(1+a)×宽 ≈ 16
  const gapPx = (desktop.gapPct / 100) / (1 + desktop.gapPct / 100) * 1849;
  assert.ok(Math.abs(gapPx - 16) < 1);
  assert.equal(desktop.margin, 16);
  const withNotes = readerLayoutMetrics({ ...DEFAULT_READER_STYLE, margin: 16, flow: "paginated" }, 1100, 800, true);
  assert.equal(withNotes.maxInlineSize, 1100 - 32);

  // 竖屏/滚动：单栏，栏宽 = 舞台宽 − 边距×2
  const portrait = readerLayoutMetrics({ ...DEFAULT_READER_STYLE, margin: 48, flow: "paginated" }, 390, 844);
  assert.equal(portrait.maxInlineSize, 390 - 96);
  const scrolled = readerLayoutMetrics({ ...DEFAULT_READER_STYLE, margin: 48, flow: "scrolled" }, 1849, 1000);
  assert.equal(scrolled.maxInlineSize, 1849 - 96);

  // 舞台尺寸未知时回退 foliate 默认值
  const fallback = readerLayoutMetrics(DEFAULT_READER_STYLE, 0, 0);
  assert.deepEqual(fallback, { margin: 16, maxInlineSize: 720, gapPct: 7 });

  // 极小舞台：栏宽有下限，不会算出非法值
  const tiny = readerLayoutMetrics({ ...DEFAULT_READER_STYLE, margin: 96 }, 200, 100);
  assert.ok(tiny.maxInlineSize >= 120);
});


test("continuous invitations restore the recorded viewport center instead of drifting half a screen", () => {
  for (const viewport of [600, 900]) {
    const top = continuousScrollTopForFraction(1000, 2400, .4, viewport);
    assert.equal(globalFractionFromSectionOffset([0, 1], 0, top + viewport / 2 - 1000, 2400), .4);
  }
  assert.equal(continuousScrollTopForFraction(0, 2400, 0, 600), 0);
});

test("paginated positions round trip through Foliate's first-to-last page anchor", () => {
  for (const textPages of [1, 2, 3, 12]) {
    for (let page = 1; page <= textPages; page++) {
      const fraction = paginatedBookFraction([0, 1], 0, page, textPages + 2);
      assert.equal(Math.round(fraction * (textPages - 1)) + 1, page);
    }
  }
  assert.ok(Math.abs(paginatedBookFraction([0, .3, 1], 1, 2, 5) - .65) < 1e-12);
});

test("reader rejects invalid persisted style and bounds every layout control", () => {
  assert.deepEqual(readerStyleFromStored({ theme: "invalid", flow: "invalid", fontPct: NaN, spacing: Infinity, margin: -1 } as unknown as Partial<typeof DEFAULT_READER_STYLE>), { ...DEFAULT_READER_STYLE });
  assert.equal(readerStyleFromStored({ fontPct: 999, spacing: 0, margin: 999 }).fontPct, 200);
  assert.equal(readerStyleFromStored({ fontPct: 999, spacing: 0, margin: 999 }).spacing, 1.2);
  assert.equal(readerStyleFromStored({ fontPct: 999, spacing: 0, margin: 999 }).margin, 96);
  assert.equal(buildBookCSS(DEFAULT_READER_STYLE, true).includes("font-size"), false);
});
