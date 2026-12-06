import assert from "node:assert/strict";
import test from "node:test";
import { effectScope, nextTick, ref } from "vue";
import { installViewportEnvironment } from "../../testSupport/viewportEnvironment";
import { useBookPanelGeometry } from "./useBookPanelGeometry";

test("book settings respect canonical PWA height, allocated pane bounds and disposal", async () => {
  const environment = installViewportEnvironment();
  const scope = effectScope();
  let top = 0, bottom = 844, toolbarBottom = 56;
  try {
    const reader = ref<HTMLElement | null>(null), toolbar = ref<HTMLElement | null>(null);
    const style = scope.run(() => useBookPanelGeometry(reader, toolbar))!;
    reader.value = { getBoundingClientRect: () => ({ top, bottom }) } as unknown as HTMLElement;
    toolbar.value = { getBoundingClientRect: () => ({ bottom: toolbarBottom }) } as unknown as HTMLElement;
    await nextTick();
    assert.deepEqual(style.value, { "--book-panel-top": "64px", "--book-panel-height": "768px" });
    environment.viewport.height = 480;
    environment.focus(true);
    assert.equal(style.value["--book-panel-height"], "404px");
    environment.viewport.offsetTop = 36;
    environment.viewport.dispatchEvent(new Event("scroll"));
    assert.equal(style.value["--book-panel-height"], "440px");
    environment.focus(false);
    assert.equal(style.value["--book-panel-height"], "768px");
    top = 200; bottom = 600; toolbarBottom = 250;
    environment.window.dispatchEvent(new Event("pageshow"));
    assert.deepEqual(style.value, { "--book-panel-top": "58px", "--book-panel-height": "330px" });
    scope.stop();
    assert.equal(environment.observers.every(observer => observer.disconnected), true);
    bottom = 400;
    environment.viewport.dispatchEvent(new Event("resize"));
    environment.focus(true);
    assert.equal(style.value["--book-panel-height"], "330px");
  } finally { scope.stop(); environment.restore(); }
});
