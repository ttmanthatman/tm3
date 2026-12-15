import assert from "node:assert/strict";
import test from "node:test";
import { createAudiobookGap, createAudiobookPrefetcher, normalizeAudiobookGap } from "./audiobookPlayback";

test("paragraph pause retains its remaining time and cannot start audio after cancellation", t => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const started: number[] = [];
  const gap = createAudiobookGap<number>(target => started.push(target), () => {});
  gap.start(2, 1000);
  t.mock.timers.tick(400);
  gap.pause();
  t.mock.timers.tick(5000);
  assert.deepEqual(started, []);
  gap.resume();
  t.mock.timers.tick(599);
  assert.deepEqual(started, []);
  t.mock.timers.tick(1);
  assert.deepEqual(started, [2]);
  gap.start(3, 1000);
  gap.clear();
  t.mock.timers.tick(2000);
  assert.deepEqual(started, [2]);
  gap.start(4, 0);
  assert.deepEqual(started, [2, 4]);
  assert.equal(normalizeAudiobookGap(1.26), 1.3);
  assert.equal(normalizeAudiobookGap(Number.NaN), 1);
});

test("short successors prepare concurrently, reuse downloaded results and never extend their own window", async () => {
  const position = (block: number) => ({ section: "chapter.xhtml", block, part: 0 });
  const requested: number[] = [];
  const finish = new Map<number, () => void>();
  const prefetch = createAudiobookPrefetcher(async (target, signal) => {
    requested.push(target.block);
    await new Promise<void>(resolve => { finish.set(target.block, resolve); signal.addEventListener("abort", () => resolve(), { once: true }); });
    signal.throwIfAborted();
    return target.block;
  });
  prefetch.retain([2, 3, 4, 5].map(position));
  assert.deepEqual(requested, [2, 3, 4]);
  const short = prefetch.take(position(2))!;
  finish.get(2)!();
  assert.deepEqual(await short.result, { ok: true, value: 2 });
  await new Promise<void>(resolve => setImmediate(resolve));
  assert.deepEqual(requested, [2, 3, 4, 5]);
  prefetch.retain([3, 4, 5].map(position));
  finish.get(3)!();
  assert.deepEqual(await prefetch.take(position(3))!.result, { ok: true, value: 3 });
  assert.deepEqual(requested, [2, 3, 4, 5]);
  const cancelled = prefetch.take(position(4))!;
  cancelled.controller.abort();
  assert.equal((await cancelled.result).ok, false);
  prefetch.clear();
  await new Promise<void>(resolve => setImmediate(resolve));
  assert.deepEqual(requested, [2, 3, 4, 5]);
});
