import assert from "node:assert/strict";
import test from "node:test";
import { createBackLayerRegistry } from "./backLayers.js";
import {
  createAndroidNavigationController,
  type AndroidNavigationOptions
} from "./navigationController.js";

const SHELL_UA =
  "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/125.0.0.0 Mobile Safari/537.36 ChangLiao/1.2";
const WEB_UA =
  "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/125.0.0.0 Mobile Safari/537.36";

function fakeDoc() {
  const listeners = new Map<string, Array<(event: TouchEvent) => void>>();
  return {
    addEventListener: (type: string, handler: (event: TouchEvent) => void) => {
      const rows = listeners.get(type) ?? [];
      rows.push(handler);
      listeners.set(type, rows);
    },
    removeEventListener: (type: string, handler: (event: TouchEvent) => void) => {
      listeners.set(
        type,
        (listeners.get(type) ?? []).filter((row) => row !== handler)
      );
    },
    documentElement: { clientWidth: 390 },
    querySelector: () => null,
    listenerCount: (type: string) => (listeners.get(type) ?? []).length,
    dispatch(type: string, event: TouchEvent) {
      for (const handler of listeners.get(type) ?? []) handler(event);
    }
  };
}

function fakeWin(userAgent: string): Window {
  return {
    navigator: { userAgent },
    innerWidth: 390,
    matchMedia: (query: string) => ({ matches: query === "(max-width: 760px)", media: query })
  } as unknown as Window;
}

function fakePane(): HTMLElement {
  return {
    getBoundingClientRect: () => ({ width: 300 })
  } as unknown as HTMLElement;
}

function touchEvent(x: number, y = 0, timeStamp = 0, touchCount = 1): TouchEvent {
  const point = { clientX: x, clientY: y };
  const single = [point];
  const multi = [point, point];
  return {
    touches: touchCount === 1 ? single : multi,
    changedTouches: single,
    target: null,
    timeStamp,
    preventDefault: () => {}
  } as unknown as TouchEvent;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

interface Harness {
  doc: ReturnType<typeof fakeDoc>;
  win: Window;
  pane: HTMLElement;
  open: { value: boolean };
  enabled: { value: boolean };
  setOpens: boolean[];
  overlayCloses: number;
  bibleCancels: number;
  modalConsumes: { value: boolean };
  layer: { open: { value: boolean }; closes: number };
  controller: ReturnType<typeof createAndroidNavigationController>;
}

function harness(userAgent = SHELL_UA, overrides: Partial<AndroidNavigationOptions> = {}): Harness {
  const doc = fakeDoc();
  const state: Harness = {
    doc,
    win: fakeWin(userAgent),
    pane: fakePane(),
    open: { value: false },
    enabled: { value: true },
    setOpens: [],
    overlayCloses: 0,
    bibleCancels: 0,
    modalConsumes: { value: false },
    layer: { open: { value: false }, closes: 0 },
    controller: null as unknown as Harness["controller"]
  };
  state.controller = createAndroidNavigationController({
    isOpen: () => state.open.value,
    setOpen: (open) => state.setOpens.push(open),
    closeOverlay: () => {
      state.overlayCloses += 1;
      return false;
    },
    cancelBibleSwipe: () => {
      state.bibleCancels += 1;
    },
    enabled: () => state.enabled.value,
    paneEl: () => state.pane,
    requestModalClose: () => state.modalConsumes.value,
    layers: {
      register: () => () => {},
      closeTopOpen: () => {
        if (!state.layer.open.value) return false;
        state.layer.open.value = false;
        state.layer.closes += 1;
        return true;
      },
      size: () => (state.layer.open.value ? 1 : 0),
      has: () => state.layer.open.value,
      clear: () => {}
    },
    doc: doc as unknown as Document,
    win: state.win,
    ...overrides
  });
  return state;
}

function dragTo(h: Harness, endX: number, endT = 200) {
  h.doc.dispatch("touchstart", touchEvent(5, 100, 0));
  h.doc.dispatch("touchmove", touchEvent(40, 100, 40));
  h.doc.dispatch("touchmove", touchEvent(endX, 100, endT));
  h.doc.dispatch("touchend", touchEvent(endX, 100, endT + 10));
}

test("install is idempotent and wires changLiaoBack in the ChangLiao shell", () => {
  const h = harness();
  h.controller.install();
  h.controller.install();
  const shellWin = h.win as Window & { changLiaoBack?: () => boolean };
  assert.equal(typeof shellWin.changLiaoBack, "function");
  assert.equal(h.doc.listenerCount("touchmove"), 1, "install must not duplicate gesture listeners");

  shellWin.changLiaoBack?.();
  assert.equal(h.overlayCloses, 1, "back falls through to the integrator cascade");

  h.controller.cleanup();
  assert.equal(shellWin.changLiaoBack, undefined, "cleanup deletes changLiaoBack");
  assert.equal(h.doc.listenerCount("touchmove"), 0, "cleanup removes gesture listeners");
  h.controller.cleanup();
});

test("web UA installs nothing", () => {
  const h = harness(WEB_UA);
  h.controller.install();
  const shellWin = h.win as Window & { changLiaoBack?: () => boolean };
  assert.equal(shellWin.changLiaoBack, undefined, "web must not get changLiaoBack");
  assert.equal(h.doc.listenerCount("touchmove"), 0, "web must not attach the gesture engine");
  h.controller.cleanup();
});

test("back cascade order: modal, layer, integrator overlay, false", () => {
  const h = harness();
  h.controller.install();
  const shellWin = h.win as Window & { changLiaoBack?: () => boolean };

  h.modalConsumes.value = true;
  assert.equal(shellWin.changLiaoBack?.(), true);
  assert.equal(h.layer.closes, 0);
  assert.equal(h.overlayCloses, 0, "modal wins, nothing else runs");
  h.modalConsumes.value = false;

  h.layer.open.value = true;
  assert.equal(shellWin.changLiaoBack?.(), true);
  assert.equal(h.layer.closes, 1, "registered layer closes second");
  assert.equal(h.overlayCloses, 0, "layer consumed, cascade stops");
  h.layer.open.value = false;

  assert.equal(shellWin.changLiaoBack?.(), false, "root screen reports not consumed");
  assert.equal(h.overlayCloses, 1, "integrator cascade runs last");
  h.controller.cleanup();
});

test("drag produces clamped drawerStyle/scrimStyle and settles open past 0.5", async () => {
  const h = harness();
  h.controller.install();

  h.doc.dispatch("touchstart", touchEvent(5, 100, 0));
  h.doc.dispatch("touchmove", touchEvent(35, 100, 40));
  assert.equal(h.controller.dragging.value, true, "claimed drag flags the dragging state");
  assert.equal(h.controller.progress.value, 0.1);
  assert.deepEqual(h.controller.drawerStyle.value, {
    transform: "translateX(-90.0000%)",
    transition: "none"
  });
  assert.deepEqual(h.controller.scrimStyle.value, { opacity: "0.1000", transition: "none" });

  h.doc.dispatch("touchmove", touchEvent(600, 100, 80));
  assert.equal(h.controller.progress.value, 1, "progress clamps at 1");
  assert.deepEqual(h.controller.drawerStyle.value, {
    transform: "translateX(0.0000%)",
    transition: "none"
  });

  h.doc.dispatch("touchmove", touchEvent(170, 100, 150));
  assert.equal(h.controller.progress.value, 0.55);
  h.doc.dispatch("touchend", touchEvent(170, 100, 160));
  assert.deepEqual(h.setOpens, [true], "progress 0.55 settles open");
  assert.equal(h.controller.dragging.value, false);
  assert.notEqual(h.controller.progress.value, null, "inline style holds until the next frame");
  await sleep(80);
  assert.equal(
    h.controller.progress.value,
    null,
    "inline style released so CSS class transition snaps"
  );
  assert.equal(h.controller.drawerStyle.value, undefined);
  assert.equal(h.controller.scrimStyle.value, undefined);
  assert.equal(h.bibleCancels, 1);
  h.controller.cleanup();
});

test("settling below 0.5 closes and abort path never toggles the drawer", async () => {
  const closed = harness();
  closed.controller.install();
  dragTo(closed, 140);
  assert.deepEqual(closed.setOpens, [false], "progress 0.45 settles closed");
  await sleep(80);
  closed.controller.cleanup();

  const aborted = harness();
  aborted.controller.install();
  aborted.doc.dispatch("touchstart", touchEvent(0, 0, 0));
  aborted.doc.dispatch("touchmove", touchEvent(50, 0, 30));
  aborted.doc.dispatch("touchstart", touchEvent(50, 0, 40, 2));
  await sleep(80);
  assert.deepEqual(aborted.setOpens, [], "multi-touch abort must not call setOpen");
  assert.equal(aborted.controller.dragging.value, false);
  assert.equal(aborted.controller.progress.value, null, "abort releases inline styles");
  aborted.controller.cleanup();
});

test("install registers the channel drawer itself as a back layer, cleanup unregisters", () => {
  const h = harness();
  const registry = createBackLayerRegistry();
  const controller = createAndroidNavigationController({
    isOpen: () => h.open.value,
    setOpen: (open) => h.setOpens.push(open),
    closeOverlay: () => false,
    cancelBibleSwipe: () => {},
    layers: registry,
    requestModalClose: () => false,
    doc: h.doc as unknown as Document,
    win: h.win
  });
  assert.equal(registry.has("android-channel-drawer"), false, "install time registration only");
  controller.install();
  assert.equal(registry.has("android-channel-drawer"), true);

  h.open.value = true;
  assert.equal(controller.handleBack(), true, "open drawer consumes the back");
  assert.deepEqual(h.setOpens, [false], "drawer closes before the integrator cascade runs");

  controller.cleanup();
  assert.equal(
    registry.has("android-channel-drawer"),
    false,
    "cleanup unregisters the drawer layer"
  );
  assert.equal(
    controller.handleBack(),
    false,
    "without the layer the root screen reports not consumed"
  );
});

test("disabled conditions and non-mobile layout keep the gesture off", () => {
  const disabled = harness();
  disabled.controller.install();
  disabled.enabled.value = false;
  dragTo(disabled, 200);
  assert.deepEqual(disabled.setOpens, []);
  assert.equal(disabled.controller.progress.value, null);
  disabled.controller.cleanup();

  const desktop = harness(SHELL_UA, {
    win: {
      navigator: { userAgent: SHELL_UA },
      innerWidth: 1280,
      matchMedia: (query: string) => ({ matches: false, media: query })
    } as unknown as Window
  });
  desktop.controller.install();
  assert.equal(desktop.controller.isMobileLayout(), false);
  dragTo(desktop, 200);
  assert.deepEqual(desktop.setOpens, []);
  desktop.controller.cleanup();
});

test("drawer already open: only close-on-pane is available, styles follow the push back", () => {
  const h = harness();
  h.open.value = true;
  h.controller.install();
  dragTo(h, 200);
  assert.deepEqual(h.setOpens, [], "edge-open gesture is off while the drawer is open");
  h.controller.cleanup();
});

test("controller exposes the shared registerBackLayer passthrough", () => {
  const h = harness();
  assert.equal(typeof h.controller.registerBackLayer, "function");
  const unregister = h.controller.registerBackLayer({
    id: "probe",
    isOpen: () => true,
    close: () => {}
  });
  assert.equal(typeof unregister, "function");
  unregister();
});
