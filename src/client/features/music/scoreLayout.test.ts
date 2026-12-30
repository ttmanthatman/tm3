import { test } from "node:test";
import assert from "node:assert/strict";
import type { ScoreEditionPage } from "@shared/scoreEdition";
import { parseOrder, renderRow, shiftRow } from "./scoreLayout.js";

const page: ScoreEditionPage = {
  id: 1, index: 0, width: 10, height: 10, kind: "", displayTitle: "", key: "", meter: "", tempo: "",
  credits: "", footer: "", status: "", flags: [], dirText: [], unitIssues: [], inferredBars: [], lyrics: [], grid: [],
  playOrder: [{ measure: 1, lyricLine: 1 }, { measure: 1, lyricLine: 2, fromAt: 4 }],
  melody: [{ events: [
    { at: 0, duration: 4, degree: 0, lyrics: ["跳过"] },
    { at: 4, duration: 4, degree: 0, lyrics: ["第一行", "<第二行>"] }
  ] }]
};

test("unchanged play order retains partial measures and stanza changes; escapes score text", () => {
  const order = parseOrder(page, "1，1");
  assert.deepEqual(order, page.playOrder);
  const svg = renderRow(page, order, 1, 2, 0);
  assert.match(svg, /&lt;第二行&gt;/);
  assert.doesNotMatch(svg, /跳过|第一行|<第二行>/);
  assert.match(renderRow(page, order, 1, 1, -1, true), /第一行/);
  assert.deepEqual(parseOrder(page, "1"), [{ measure: 1, lyricLine: 1 }]);
  for (const invalid of ["0", "1-2", "1,", "1-0", "1,".repeat(4000) + "1"]) assert.throws(() => parseOrder(page, invalid));
});

test("projection keeps four measures at the end and backs up to the previous row", () => {
  assert.equal(shiftRow(0, 1, 3), 0);
  assert.equal(shiftRow(0, 1, 7), 2);
  assert.equal(shiftRow(2, 1, 7), 3);
  assert.equal(shiftRow(3, -1, 7), 2);
});
