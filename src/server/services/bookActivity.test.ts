import assert from "node:assert/strict";
import test from "node:test";
import { accumulate } from "./bookActivity.js";
import type { BookActivityBatch } from "../../shared/bookActivity.js";

test("reading time deduplicates retries and overlapping devices without colouring skipped sections", () => {
  const first: BookActivityBatch = { id: "a", seconds: 12, spans: [[.6, .7], [.1, .2]] };
  const saved = accumulate({ seconds: 0, spans: [], recent: [], lastAt: 0 }, first, 20_000);
  assert.deepEqual(accumulate(saved, first, 30_000), saved);
  const next = accumulate(saved, { id: "b", seconds: 15, spans: [[.15, .3], [.7, .8]] }, 25_000);
  assert.equal(next.seconds, 17);
  assert.deepEqual(next.spans, [[.1, .3], [.6, .8]]);
});
