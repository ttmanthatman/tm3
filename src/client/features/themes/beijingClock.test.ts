import assert from "node:assert/strict";
import test from "node:test";
import { beijingClockTime, createBeijingClock } from "./beijingClock.js";

test("Beijing clock crosses UTC dates and includes minute/second hand fractions", () => {
  assert.deepEqual(beijingClockTime(Date.parse("2026-11-30T16:00:00Z")), { hour: 0, minute: 0, second: 0, label: "00:00:00" });
  assert.deepEqual(beijingClockTime(Date.parse("2026-11-30T19:15:30Z")), { hour: 97.75, minute: 93, second: 180, label: "03:15:30" });
  assert.equal(beijingClockTime(Date.parse("2026-06-30T04:00:00Z")).label, "12:00:00");
});

test("clock resynchronizes on resume and disposes its aligned timer", () => {
  let now = Date.parse("2026-11-30T16:00:00Z") + 240;
  const samples: string[] = [];
  let callback: (() => void) | undefined;
  let delay = 0;
  const handle = {} as ReturnType<typeof setTimeout>;
  const clock = createBeijingClock(time => samples.push(time.label), {
    now: () => now,
    set: (next, ms) => { callback = next; delay = ms; return handle; },
    clear: () => { callback = undefined; }
  });
  assert.equal(callback, undefined);
  clock.setActive(true);
  assert.equal(samples.at(-1), "00:00:00");
  assert.equal(delay, 760);
  now += 760;
  callback!();
  assert.equal(samples.at(-1), "00:00:01");
  clock.setActive(false);
  assert.equal(callback, undefined);
  now += 75_000;
  clock.setActive(true);
  assert.equal(samples.at(-1), "00:01:16");
  clock.dispose();
  assert.equal(callback, undefined);
});
