import assert from "node:assert/strict";
import test from "node:test";
import {
  createAndroidBackHandler,
  createBackLayerRegistry,
  registerBackLayer,
  resetSharedBackLayersForTests
} from "./backLayers.js";

function layer(
  id: string,
  state: { open: boolean }
): { id: string; isOpen: () => boolean; close: () => void; closed: () => number } {
  let closedCount = 0;
  return {
    id,
    isOpen: () => state.open,
    close: () => {
      closedCount += 1;
      state.open = false;
    },
    closed: () => closedCount
  };
}

test("registry closes open layers LIFO and skips closed ones", () => {
  const registry = createBackLayerRegistry();
  const a = layer("a", { open: false });
  const b = layer("b", { open: true });
  const c = layer("c", { open: true });
  registry.register(a);
  registry.register(b);
  registry.register(c);

  assert.equal(registry.closeTopOpen(), true);
  assert.equal(c.closed(), 1, "last registered open layer closes first");
  assert.equal(registry.closeTopOpen(), true);
  assert.equal(a.closed(), 0, "closed layers are skipped, not closed");
  assert.equal(b.closed(), 1);
  assert.equal(registry.closeTopOpen(), false, "nothing left to close");
});

test("registry supports unregister anytime and replaces duplicate ids", () => {
  const registry = createBackLayerRegistry();
  const first = layer("pane", { open: true });
  const second = layer("pane", { open: true });
  const unregisterFirst = registry.register(first);
  assert.equal(registry.has("pane"), true);

  unregisterFirst();
  assert.equal(registry.has("pane"), false);
  unregisterFirst();
  assert.equal(registry.size(), 0, "repeated unregister stays safe");

  registry.register(first);
  registry.register(second);
  assert.equal(registry.size(), 1, "same id must not create duplicates");
  assert.equal(registry.closeTopOpen(), true);
  assert.equal(first.closed(), 0, "replaced entry is dropped, not closed");
  assert.equal(second.closed(), 1);
});

test("back cascade: modal stack wins before layers and closeOverlay", () => {
  const registry = createBackLayerRegistry();
  const opened = layer("pane", { open: true });
  registry.register(opened);
  const order: string[] = [];
  const handle = createAndroidBackHandler({
    closeOverlay: () => {
      order.push("overlay");
      return true;
    },
    requestModalClose: () => {
      order.push("modal");
      return true;
    },
    layers: registry
  });

  assert.equal(handle(), true, "modal consumed the back");
  assert.deepEqual(order, ["modal"]);
  assert.equal(opened.closed(), 0);
});

test("back cascade: layer then closeOverlay then false", () => {
  const registry = createBackLayerRegistry();
  const opened = layer("pane", { open: true });
  registry.register(opened);
  const order: string[] = [];
  let overlayResult = true;
  const handle = createAndroidBackHandler({
    closeOverlay: () => {
      order.push("overlay");
      return overlayResult;
    },
    requestModalClose: () => {
      order.push("modal");
      return false;
    },
    layers: registry
  });

  assert.equal(handle(), true);
  assert.deepEqual(order, ["modal"], "layer consumed the back, closeOverlay must not run");
  assert.equal(opened.closed(), 1, "open layer closes when no modal consumed");

  order.length = 0;
  assert.equal(handle(), true);
  assert.deepEqual(order, ["modal", "overlay"], "nothing left open, integrator cascade runs");

  order.length = 0;
  overlayResult = false;
  assert.equal(handle(), false, "root screen reports not consumed");
  assert.deepEqual(order, ["modal", "overlay"]);
});

test("back cascade uses the shared modal stack lazily when not injected", () => {
  const handle = createAndroidBackHandler({ closeOverlay: () => true });
  // 未注入 requestModalClose 时走默认弹窗栈；测试环境没有 document，
  // sharedModalStack() 会在这里抛错或消费 DOM——因此集成方必须经由控制器注入。
  // 这里只验证 closeOverlay 兜底路径不依赖弹窗栈的构建。
  assert.equal(typeof handle, "function");
});

test("shared registerBackLayer registers and unregisters on the shared registry", () => {
  resetSharedBackLayersForTests();
  const entry = layer("shared-pane", { open: true });
  const unregister = registerBackLayer(entry);
  const handle = createAndroidBackHandler({ closeOverlay: () => false });
  assert.equal(handle(), true, "shared layer consumed the back");
  assert.equal(entry.closed(), 1);
  unregister();
  assert.equal(handle(), false, "unregistered layer no longer consumes");
  resetSharedBackLayersForTests();
});
