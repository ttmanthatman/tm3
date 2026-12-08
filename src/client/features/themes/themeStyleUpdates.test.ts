import assert from "node:assert/strict";
import test from "node:test";
import { installThemeStyleUpdates, refreshThemeStyles } from "./themeStyleUpdates.js";

test("style replacement retains the last good CSS, ignores stale replies and cleans up lifecycle listeners", async t => {
  const doc = new EventTarget();
  const win = new EventTarget();
  const style = { id: "", textContent: "", dataset: {} as Record<string, string>, remove() { removed = true; } };
  let removed = false;
  let hidden = false;
  Object.defineProperties(doc, {
    createElement: { value: () => style },
    head: { value: { append: () => undefined } },
    hidden: { get: () => hidden }
  });
  const previous = ["document", "window"].map(key => Object.getOwnPropertyDescriptor(globalThis, key));
  Object.defineProperty(globalThis, "document", { value: doc, configurable: true });
  Object.defineProperty(globalThis, "window", { value: win, configurable: true });
  const requests: Array<{ resolve: (response: Response) => void; signal: AbortSignal }> = [];
  t.mock.method(globalThis, "fetch", (_url: string, init: RequestInit) => new Promise<Response>(resolve => {
    assert.equal(init.cache, "no-store");
    requests.push({ resolve, signal: init.signal! });
  }));
  t.mock.method(console, "warn", () => undefined);
  const stop = installThemeStyleUpdates("original");
  t.after(() => {
    stop();
    ["document", "window"].forEach((key, i) => {
      const descriptor = previous[i];
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    });
  });
  const good = (css: string) => new Response(css, { headers: { "Content-Type": "text/css", "X-Theme-Revision": css } });
  const latest = refreshThemeStyles();
  requests[1].resolve(good("latest"));
  await latest;
  assert.equal(style.textContent, "latest");
  requests[0].resolve(good("stale"));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(style.textContent, "latest");
  const failed = refreshThemeStyles();
  requests[2].resolve(new Response("failure", { status: 500 }));
  await failed;
  assert.equal(style.textContent, "latest");
  hidden = true;
  doc.dispatchEvent(new Event("visibilitychange"));
  await refreshThemeStyles();
  assert.equal(requests.length, 3);
  hidden = false;
  doc.dispatchEvent(new Event("visibilitychange"));
  requests[3].resolve(good("foreground"));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(style.textContent, "foreground");
  const pending = refreshThemeStyles();
  stop();
  requests[4].resolve(good("after-dispose"));
  await pending;
  assert.equal(style.textContent, "foreground");
  assert.ok(requests[4].signal.aborted);
  win.dispatchEvent(new Event("online"));
  await refreshThemeStyles();
  assert.equal(requests.length, 5);
  assert.ok(removed);
});
