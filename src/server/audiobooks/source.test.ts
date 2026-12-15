import assert from "node:assert/strict";
import test from "node:test";
import { AUDIOBOOK_PREPROCESSOR, AUDIOBOOK_FEMALE_VOICE } from "../../shared/audiobook.js";
import { audiobookIdentity } from "./library.js";
import { digest, prepareAudiobook, type AudiobookPlan } from "./source.js";

test("inline notes are omitted without cutting narration and retain exact source spans", () => {
  const text = "你好[12]，世界。";
  const revision = digest("epub");
  const source = { revision, blocks: [{ section: "c.xhtml", block: 4, text }] };
  const plan: AudiobookPlan = { version: 1, revision, preprocessor: AUDIOBOOK_PREPROCESSOR, reviewed: true,
    omit: [{ section: "c.xhtml", block: 4, start: 2, text: "[12]" }] };
  const result = prepareAudiobook(source, plan);
  assert.equal(result.length, 1);
  assert.equal(result[0]!.text, "你好，世界。");
  assert.deepEqual(result[0]!.spans, [
    { start: 0, end: 2, textStart: 0, textEnd: 2 },
    { start: 6, end: 10, textStart: 2, textEnd: 6 }
  ]);
  assert.throws(() => prepareAudiobook(source, { ...plan, omit: [...plan.omit, ...plan.omit] }), /重叠/);
});

test("verse labels are excluded while character dialogue keeps its source, voice and emotion", () => {
  const text = "8 她说：给我孩子，不然我就死了。她十八岁。";
  const revision = digest("version2");
  const source = { revision, blocks: [{ section: "c.xhtml", block: 1, text }] };
  const quote = "给我孩子，不然我就死了。";
  const plan: AudiobookPlan = { version: 2, revision, preprocessor: AUDIOBOOK_PREPROCESSOR, reviewed: true,
    omit: [{ section: "c.xhtml", block: 1, start: 0, text: "8 " }],
    performance: [{ section: "c.xhtml", block: 1, start: text.indexOf(quote), text: quote, role: "female", emotion: "desperate" }] };
  const result = prepareAudiobook(source, plan);
  assert.deepEqual(result.map(segment => segment.text), ["她说：", quote, "她十八岁。"]);
  assert.equal(result[1]!.voice, AUDIOBOOK_FEMALE_VOICE);
  assert.equal(result[1]!.emotion, "desperate");
  assert.equal(result[1]!.start, text.indexOf(quote));
  assert.equal(result[0]!.voice, undefined);
  const identity = audiobookIdentity(revision, result[1]!);
  assert.notEqual(identity.key, audiobookIdentity(revision, { ...result[1]!, emotion: "sad" }).key);
  assert.notEqual(identity.key, audiobookIdentity(revision, { ...result[1]!, emotion: "neutral" }).key);
  assert.throws(() => prepareAudiobook(source, { ...plan, performance: [...plan.performance!, ...plan.performance!] }), /重叠/);
});
