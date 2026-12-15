import assert from "node:assert/strict";
import test from "node:test";
import { AUDIOBOOK_LEGACY_MODEL } from "../../shared/audiobook.js";
import { synthesizeAudiobook } from "./doubao.js";
import { digest } from "./source.js";

const voice = "ICL_uranus_female_yue_tob_v3";
const segment = { position: { section: "chapter.xhtml", block: 1, part: 0 },
  start: 14, end: 20, blockHash: digest("段落"), text: "你好，读者！" };

test("Doubao 3.0 combines JSONL audio and preserves exact source offsets for returned words", async t => {
  const payload = [
    { event: "ready" },
    { event: "alignment", words: [
      { word: "你好", startTime: 0.05, endTime: 0.41 },
      { word: "读者", startTime: 0.68, endTime: 1.19 },
      { word: "额外", startTime: 1.2, endTime: 1.3 }
    ] },
    { event: "audio", audio: Buffer.from("ID3A").toString("base64") },
    { event: "audio", audio: Buffer.from("BC").toString("base64") },
    { event: "final", is_final: true, reason: "TTS_STREAM_FINAL_REASON_CLOSED" }
  ].map(row => JSON.stringify(row)).join("\r\n");
  const bytes = new TextEncoder().encode(payload);
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (let i = 0; i < bytes.length; i += 7) controller.enqueue(bytes.slice(i, i + 7));
      controller.close();
    }
  });
  const request = t.mock.method(globalThis, "fetch", async () => new Response(stream));
  const result = await synthesizeAudiobook(segment, voice, "test-only");
  assert.equal(result.audio.toString(), "ID3ABC");
  assert.deepEqual(result.words, [
    { word: "你好", startTime: 0.05, endTime: 0.41, source: { start: 14, end: 16 } },
    { word: "读者", startTime: 0.68, endTime: 1.19, source: { start: 17, end: 19 } },
    { word: "额外", startTime: 1.2, endTime: 1.3 }
  ]);
  const [url, init] = request.mock.calls[0]!.arguments as unknown as [string, RequestInit];
  assert.equal(url, `https://voice.cn-beijing.volces.com/api/v3/text-to-speech/${voice}/streaming`);
  const body = JSON.parse(init.body as string);
  assert.equal(body.model_id, AUDIOBOOK_LEGACY_MODEL);
  assert.equal(body.enable_subtitle, true);
  assert.equal(body.text, segment.text);
});

test("a partial or rejected Doubao stream cannot become cached audio", async t => {
  const fetcher = t.mock.method(globalThis, "fetch", async () => new Response(
    '{"event":"audio","audio":"SUQzQQ=="}'
  ));
  await assert.rejects(synthesizeAudiobook(segment, voice, "test-only"), /没有返回完整音频/);
  fetcher.mock.mockImplementation(async () => new Response(null, { status: 401 }));
  await assert.rejects(synthesizeAudiobook(segment, voice, "test-only"), /未通过 API Key 认证/);
});

test("word timestamps after an omitted inline note map to the remaining original text", async t => {
  const text = "你好[12]，读者！";
  const spoken = { ...segment, start: 0, end: text.length, text: "你好，读者！",
    spans: [{ start: 0, end: 2, textStart: 0, textEnd: 2 }, { start: 6, end: 10, textStart: 2, textEnd: 6 }] };
  t.mock.method(globalThis, "fetch", async () => new Response([
    { event: "alignment", words: [{ word: "你好", startTime: 0, endTime: 0.3 }, { word: "读者", startTime: 0.4, endTime: 0.9 }] },
    { event: "audio", audio: Buffer.from("ID3A").toString("base64") },
    { event: "final", is_final: true, reason: "TTS_STREAM_FINAL_REASON_CLOSED" }
  ].map(value => JSON.stringify(value)).join("\n")));
  const result = await synthesizeAudiobook(spoken, voice, "test-only");
  assert.deepEqual(result.words.map(word => word.source), [{ start: 0, end: 2 }, { start: 7, end: 9 }]);
});

test("acted emotion is a supported non-spoken tag and keeps alignment on the original words", async t => {
  const request = t.mock.method(globalThis, "fetch", async () => new Response([
    { event: "alignment", words: [{ word: "你好", startTime: 0, endTime: 0.3 }] },
    { event: "audio", audio: Buffer.from("ID3A").toString("base64") },
    { event: "final", is_final: true, reason: "TTS_STREAM_FINAL_REASON_CLOSED" }
  ].map(value => JSON.stringify(value)).join("\n")));
  const result = await synthesizeAudiobook({ ...segment, emotion: "surprised" }, voice, "test-only");
  const [, init] = request.mock.calls[0]!.arguments as unknown as [string, RequestInit];
  const body = JSON.parse(init.body as string);
  assert.equal(body.text, "[surprised]" + segment.text);
  assert.equal(body.enable_inline_tag, true);
  assert.deepEqual(result.words[0]!.source, { start: 14, end: 16 });
});
