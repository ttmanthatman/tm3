import { expect, test, type Page } from "@playwright/test";
import { createServer, type ServerResponse } from "node:http";
import { readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";

// HAR body snapshots may re-fetch a 206 URL without Range, changing the traffic under test.
test.use({ trace: { mode: "retain-on-failure", snapshots: false, screenshots: true } });

const media = Buffer.alloc(1024 * 1024);
for (let i = 0; i < media.length; i++) media[i] = i % 251;
const sliceSize = 64 * 1024;

async function mediaOrigin() {
  const pending = new Set<ServerResponse>();
  const totals = { ranges: 0, full: 0, bytes: 0, validated: 0 };
  const server = createServer((req, res) => {
    const path = req.url?.split("?")[0];
    if (path === "/sw.js") {
      res.setHeader("Content-Type", "text/javascript");
      res.end(readFileSync("public/sw.js"));
    } else if (path === "/api/music/tracks/1/stream") {
      res.setHeader("Cache-Control", "no-store"); // Isolate Service Worker caching from the browser HTTP cache.
      const range = /^bytes=(\d+)-(\d*)$/.exec(String(req.headers.range));
      if (range) {
        totals.ranges++;
        const start = Number(range[1]), end = range[2] ? Number(range[2]) : media.length - 1;
        res.writeHead(206, { "Content-Range": `bytes ${start}-${end}/${media.length}`, "Content-Length": end - start + 1, ETag: '"test-media"' });
        res.end(media.subarray(start, end + 1), () => { totals.bytes += end - start + 1; });
      } else if (req.headers["if-none-match"] === '"test-media"') {
        totals.validated++;
        res.writeHead(304).end();
      } else {
        totals.full++;
        res.writeHead(200, { "Content-Length": media.length, ETag: '"test-media"' });
        res.flushHeaders();
        pending.add(res);
        res.once("close", () => pending.delete(res));
      }
    } else {
      res.setHeader("Content-Type", "text/html");
      res.end("<!doctype html><title>Media cache test</title>");
    }
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  return {
    url: "http://127.0.0.1:" + (server.address() as AddressInfo).port,
    totals, pending,
    interrupt() {
      for (const response of pending) response.destroy();
    },
    release() {
      for (const res of pending) {
        if (res.writableEnded) continue;
        res.end(media, () => { totals.bytes += media.length; });
      }
    },
    async close() {
      if (!server.listening) return;
      server.closeAllConnections();
      await new Promise<void>(resolve => server.close(() => resolve()));
    }
  };
}

function token(sessionId: string) {
  return "fixture." + Buffer.from(JSON.stringify({ sessionId })).toString("base64url") + ".fixture";
}
async function install(page: Page, url: string) {
  await page.goto(url);
  await page.evaluate(async () => {
    await navigator.serviceWorker.register("/sw.js");
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise<void>(resolve => navigator.serviceWorker.addEventListener("controllerchange", () => resolve(), { once: true }));
    }
  });
}
async function slice(page: Page, start: number, session = "reader") {
  return page.evaluate(async ({ start, size, token }) => {
    const res = await fetch("/api/music/tracks/1/stream?token=" + token, {
      headers: { Range: `bytes=${start}-${start + size - 1}` }
    });
    const body = new Uint8Array(await res.arrayBuffer());
    return { status: res.status, length: body.length, correct: body.every((v, i) => v === (i + start) % 251) };
  }, { start, size: sliceSize, token: token(session) });
}
function hasFile(page: Page, session: string) {
  return page.evaluate(async session => !!(await caches.match("/api/music/tracks/1/stream", {
    cacheName: "team-chat-content-" + session
  })), session);
}

test("an open-ended first play populates the offline cache in one transfer", async ({ page }) => {
  const origin = await mediaOrigin();
  try {
    await install(page, origin.url);
    const first = await page.evaluate(async token => {
      const response = await fetch("/api/music/tracks/1/stream?token=" + token, {
        headers: { Range: "bytes=0-" }
      });
      return [response.status, (await response.arrayBuffer()).byteLength];
    }, token("listener"));
    expect(first).toEqual([206, media.length]);
    await expect.poll(() => hasFile(page, "listener")).toBe(true);
    expect(origin.totals).toEqual({ ranges: 1, full: 0, bytes: media.length, validated: 0 });
    expect(await hasFile(page, "other")).toBe(false);
    await origin.close();
    expect(await slice(page, sliceSize, "listener")).toEqual({ status: 206, length: sliceSize, correct: true });
  } finally { await origin.close(); }
});

test("a WebKit probe and explicit full span download one file and revalidate without a body", async ({ page }) => {
  const origin = await mediaOrigin();
  try {
    await install(page, origin.url);
    const play = (end: number) => page.evaluate(async ({ token, end }) => {
      const response = await fetch("/api/music/tracks/1/stream?token=" + token, {
        headers: { Range: `bytes=0-${end}` }
      });
      return [response.status, (await response.arrayBuffer()).byteLength];
    }, { token: token("listener"), end });
    expect(await play(1)).toEqual([206, 2]);
    expect(await play(media.length - 1)).toEqual([206, media.length]);
    await expect.poll(() => hasFile(page, "listener")).toBe(true);
    // Scripted no-cors fetch strips Range, so exercise native revalidation separately.
    const cachedLength = await page.evaluate(async token => {
      const response = await fetch("/api/music/tracks/1/stream?token=" + token, { mode: "no-cors" });
      return (await response.arrayBuffer()).byteLength;
    }, token("listener"));
    expect(cachedLength).toBe(media.length);
    await expect.poll(() => origin.totals.validated).toBe(1);
    expect(origin.totals).toEqual({ ranges: 2, full: 0, bytes: media.length + 2, validated: 1 });
  } finally { await origin.close(); }
});

test("four cold ranges stream immediately and share one complete media download", async ({ page }, info) => {
  const origin = await mediaOrigin();
  try {
    await install(page, origin.url);
    const responses = await Promise.all([0, 1, 2, 3].map(i => slice(page, i * sliceSize)));
    for (const response of responses) expect(response).toEqual({ status: 206, length: sliceSize, correct: true });
    await expect.poll(() => origin.pending.size).toBeGreaterThan(0);
    origin.release();
    await expect.poll(() => hasFile(page, "reader")).toBe(true);
    const sample = { ...origin.totals };
    console.log("Cold media HTTP", sample);
    await info.attach("media-http", { body: JSON.stringify(sample), contentType: "application/json" });
    expect(sample).toEqual({ ranges: 4, full: 1, bytes: media.length + sliceSize * 4, validated: 0 });
    expect(await slice(page, sliceSize * 5)).toEqual({ status: 206, length: sliceSize, correct: true });
    await expect.poll(() => origin.totals.validated).toBe(1);
    expect(origin.totals.ranges).toBe(4);
    // No origin connection is possible. Only the installed worker can serve this slice.
    await origin.close();
    expect(await slice(page, sliceSize * 6)).toEqual({ status: 206, length: sliceSize, correct: true });
  } finally { await origin.close(); }
});

test("a failed media fill retries, and logout only cancels its own session", async ({ page }) => {
  const origin = await mediaOrigin();
  try {
    await install(page, origin.url);
    await slice(page, 0);
    await expect.poll(() => origin.pending.size).toBe(1);
    origin.interrupt();
    await expect.poll(() => origin.pending.size).toBe(0);
    expect(await hasFile(page, "reader")).toBe(false);
    // Use the preloader message as well as a foreground range for the retry.
    await page.evaluate(token => navigator.serviceWorker.controller!.postMessage({
      type: "CACHE_RESOURCE", url: "/api/music/tracks/1/stream?token=" + token
    }), token("reader"));
    await expect.poll(() => origin.pending.size).toBe(1);
    await Promise.all([slice(page, sliceSize), slice(page, 0, "other")]);
    await expect.poll(() => origin.pending.size).toBe(2);
    await page.evaluate(token => navigator.serviceWorker.controller!.postMessage({
      type: "CLEAR_PRIVATE_CACHE", token
    }), token("reader"));
    await expect.poll(() => origin.pending.size).toBe(1);
    origin.release();
    await expect.poll(() => hasFile(page, "other")).toBe(true);
    expect(await hasFile(page, "reader")).toBe(false);
    expect(origin.totals.full).toBe(3);
  } finally { await origin.close(); }
});
