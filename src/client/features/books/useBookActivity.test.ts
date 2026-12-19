import assert from "node:assert/strict";
import test from "node:test";
import { paginatedSpan } from "./useBookActivity";

test("each paginated view covers only its part of the chapter and skips both blank edges", () => {
  const sections = [0, .5, 1];
  assert.deepEqual(paginatedSpan(sections, 0, 0, 4), []);
  assert.deepEqual(paginatedSpan(sections, 0, 1, 4), [[0, .25]]);
  assert.deepEqual(paginatedSpan(sections, 1, 2, 4), [[.75, 1]]);
  assert.deepEqual(paginatedSpan(sections, 1, 3, 4), []);
  assert.deepEqual(paginatedSpan(sections, 1, 1, 3), [[.5, 1]]);
});
