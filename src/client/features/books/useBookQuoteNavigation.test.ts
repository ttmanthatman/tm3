import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { effectScope } from "vue";
import type { BookLocation } from "./bookReading";
import { useBookQuoteNavigation } from "./useBookQuoteNavigation";

const sectionHrefs = ["OEBPS/ch1.xhtml", "OEBPS/ch2.xhtml"];
const sharedFraction = 0.20829220138203355;

function sharedLocation(section: number): BookLocation {
  return {
    bookId: 17,
    fraction: sharedFraction,
    locator: {
      version: 1, bookId: 17, publicationRevision: "a".repeat(64), textRevision: "epub-text-v1",
      sectionHref: sectionHrefs[section], start: 0, end: 4,
      quote: { exact: "测试文本", prefix: "", suffix: "", length: 4 }
    }
  };
}

function setup(t: TestContext, onNavigate = async (_fraction: number) => {}) {
  const scope = effectScope();
  t.after(() => scope.stop());
  const fractions: number[] = [];
  const ranges: Range[] = [];
  const navigation = scope.run(() => useBookQuoteNavigation({
    publication: () => ({ bookId: 17, publicationRevision: null, sessionId: "current-session" }),
    sectionIndex: href => sectionHrefs.indexOf(href),
    sectionHref: index => sectionHrefs[index],
    sectionFractions: () => [0, 0.4, 1],
    async navigateFraction(fraction) {
      fractions.push(fraction);
      await onNavigate(fraction);
    },
    async navigateRange(_doc, _index, range) { ranges.push(range); }
  }));
  assert.ok(navigation);
  for (const index of sectionHrefs.keys()) {
    // A mounted chapter is sufficient to test rejection before inspecting its text.
    navigation.bind({ defaultView: { frameElement: { isConnected: true } } } as unknown as Document, index);
  }
  return { navigation, fractions, ranges };
}

test("an unverified locator in the shared chapter preserves the shared fraction", async (t) => {
  const { navigation, fractions, ranges } = setup(t);
  await navigation.jump(sharedLocation(0));
  assert.deepEqual(fractions, [sharedFraction]);
  assert.equal(navigation.status.value, "revision-mismatch");
  assert.equal(navigation.currentLocation.value, null);
  assert.deepEqual(ranges, []);
});

test("an unverified locator in another chapter falls back to the shared fraction", async (t) => {
  const { navigation, fractions, ranges } = setup(t);
  await navigation.jump(sharedLocation(1));
  assert.deepEqual(fractions, [0.7, sharedFraction]);
  assert.equal(navigation.status.value, "revision-mismatch");
  assert.equal(navigation.currentLocation.value, null);
  assert.deepEqual(ranges, []);
});

test("a superseded chapter lookup cannot fall back over a newer navigation", async (t) => {
  let release!: () => void;
  const chapterLoading = new Promise<void>(resolve => { release = resolve; });
  const { navigation, fractions, ranges } = setup(t, async (fraction) => {
    if (fraction === 0.7) await chapterLoading;
  });
  const older = navigation.jump(sharedLocation(1));
  await navigation.jump({ bookId: 17, fraction: 0.3 });
  release();
  await older;
  assert.deepEqual(fractions, [0.7, 0.3]);
  assert.equal(navigation.status.value, "approximate");
  assert.deepEqual(ranges, []);
});

test("an incompatible commentary cannot highlight a paragraph or fall back to the cover", async (t) => {
  const { navigation, fractions, ranges } = setup(t);
  await navigation.jump({
    bookId: 17, fraction: 0,
    commentary: { revision: "b".repeat(64), section: 2, sectionHref: "OEBPS/f2.xhtml", paragraph: 3 }
  });
  assert.deepEqual(fractions, [0.7]);
  assert.equal(navigation.status.value, "revision-mismatch");
  assert.deepEqual(ranges, []);
});
