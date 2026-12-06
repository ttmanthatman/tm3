import assert from "node:assert/strict";
import test from "node:test";
import { effectScope, nextTick, ref } from "vue";
import { readingPanelRects, useReadingWorkspaceLayout } from "./useReadingWorkspaceLayout";
import { installViewportEnvironment } from "../../testSupport/viewportEnvironment";

test("four panels tile the viewport without gaps and three panels fill the released area", () => {
  const panels = ["bible", "study", "book", "chat"] as const;
  for (const arrangement of ["grid", "columns", "rows"] as const) {
    const rects = readingPanelRects([...panels], arrangement, 1280, 862, .45, .6);
    assert.equal(Object.values(rects).reduce((sum, rect) => sum + rect.width * rect.height, 0), 1280 * 862);
    for (const rect of Object.values(rects)) {
      assert.ok(rect.left >= 0 && rect.top >= 0 && rect.left + rect.width <= 1280.01 && rect.top + rect.height <= 862.01);
    }
  }
  const rects = readingPanelRects(["bible", "study", "chat"], "grid", 1280, 862, .5, .5);
  assert.equal(rects.bible?.height, 862);
  assert.equal(rects.study!.left + rects.study!.width, rects.chat!.left);
  assert.equal(rects.study!.height, 862);
});

test("account scoped layouts restore open panels and sizing without restoring temporary fullscreen", async () => {
  const environment = installViewportEnvironment(900, 900, false);
  let scope = effectScope();
  const account = ref<number | undefined>(1);
  const create = () => scope.run(() => useReadingWorkspaceLayout({ accountId: () => account.value,
    bibleOpen: ref(true), bookOpen: ref(false), studyOpen: ref(false), splitAvailable: ref(true), viewportWidth: ref(1280) }))!;
  try {
    let layout = create();
    layout.studyOpen.value = true;
    layout.chatOpen.value = false;
    layout.arrangement.value = "rows";
    layout.resize("row", .65);
    layout.toggleFullscreen("study");
    await nextTick();
    scope.stop(); scope = effectScope();
    layout = create();
    assert.equal(layout.studyOpen.value, true);
    assert.equal(layout.chatOpen.value, false);
    assert.equal(layout.arrangement.value, "rows");
    assert.equal(layout.rowRatio.value, .65);
    assert.equal(layout.fullscreen.value, null);
    account.value = 2; await nextTick();
    assert.equal(layout.studyOpen.value, false);
    assert.equal(layout.chatOpen.value, true);
    assert.equal(layout.arrangement.value, "grid");
    layout.close("bible"); layout.close("chat");
    assert.equal(layout.chatOpen.value, true);
  } finally {
    scope.stop();
    environment.restore();
  }
});

test("restored phone workspaces share PWA geometry through keyboard, pan and page restoration", () => {
  const environment = installViewportEnvironment();
  environment.storage.set("team-chat-reading-layout:1", JSON.stringify({ version: 1, book: true, chat: true }));
  const scope = effectScope();
  try {
    const layout = scope.run(() => useReadingWorkspaceLayout({ accountId: () => 1, bibleOpen: ref(false),
      bookOpen: ref(false), studyOpen: ref(false), splitAvailable: ref(false), viewportWidth: ref(390) }))!;
    assert.equal(layout.height.value, 844);
    assert.equal(layout.rects.value.chat?.height, 844);
    environment.viewport.height = 480;
    environment.focus(true);
    assert.equal(layout.height.value, 480);
    environment.viewport.offsetTop = 36;
    environment.viewport.dispatchEvent(new Event("scroll"));
    assert.equal(layout.height.value, 516);
    environment.focus(false);
    assert.equal(layout.height.value, 844);
    environment.window.innerHeight = environment.document.documentElement.clientHeight = 900;
    environment.window.dispatchEvent(new Event("pageshow"));
    assert.equal(layout.height.value, 900);
    scope.stop();
    environment.viewport.height = 300;
    environment.focus(true);
    environment.viewport.dispatchEvent(new Event("resize"));
    environment.viewport.dispatchEvent(new Event("scroll"));
    environment.window.dispatchEvent(new Event("resize"));
    environment.window.dispatchEvent(new Event("pageshow"));
    assert.equal(layout.height.value, 900);
  } finally { scope.stop(); environment.restore(); }
});

test("directly closing the last Bible, book or study panel always restores chat", async () => {
  const environment = installViewportEnvironment();
  try {
    for (const panel of ["bible", "book", "study"] as const) {
      const scope = effectScope();
      try {
        const open = { bible: ref(false), book: ref(false), study: ref(false) };
        const layout = scope.run(() => useReadingWorkspaceLayout({ accountId: () => undefined, bibleOpen: open.bible,
          bookOpen: open.book, studyOpen: open.study, splitAvailable: ref(false), viewportWidth: ref(390) }))!;
        open[panel].value = true;
        layout.focus(panel);
        layout.close("chat");
        layout.toggleFullscreen(panel);
        await nextTick();
        open[panel].value = false;
        await nextTick();
        assert.deepEqual(layout.panels.value, ["chat"]);
        assert.equal(layout.visible("chat"), true);
        assert.equal(layout.fullscreen.value, null);
      } finally { scope.stop(); }
    }
  } finally { environment.restore(); }
});

test("a restored closed chat selects an open reader and explicit return reveals chat without closing it", () => {
  const environment = installViewportEnvironment();
  environment.storage.set("team-chat-reading-layout:1", JSON.stringify({ version: 1, book: true, chat: false }));
  const scope = effectScope();
  try {
    const layout = scope.run(() => useReadingWorkspaceLayout({ accountId: () => 1, bibleOpen: ref(false), bookOpen: ref(false),
      studyOpen: ref(false), splitAvailable: ref(false), viewportWidth: ref(390) }))!;
    assert.equal(layout.visible("book"), true);
    layout.toggleFullscreen("book");
    layout.revealChat();
    assert.equal(layout.visible("chat"), true);
    assert.equal(layout.isOpen("book"), true);
    assert.equal(layout.fullscreen.value, null);
  } finally { scope.stop(); environment.restore(); }
});
