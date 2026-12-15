import assert from "node:assert/strict";
import test from "node:test";
import { AUDIOBOOK_LEGACY_DEFAULT_VOICE } from "../../shared/audiobook.js";
import { synthesizeMimo } from "./mimo.js";
import { digest } from "./source.js";

const segment = { position: { section: "chapter.xhtml", block: 3, part: 0 }, start: 0, end: 6, text: "你好，读者！", blockHash: digest("你好，读者！") };
const response = (finish = "stop") => new Response(JSON.stringify({ choices: [{ finish_reason: finish,
  message: { audio: { data: Buffer.from("ID3 test audio").toString("base64"), transcript: null } } }],
  usage: { prompt_tokens: 20, completion_tokens: 30, total_tokens: 50 } }));

test("MiMo uses the selected preset, independent emotion instructions and paragraph-only mapping", async t => {
  const fetcher = t.mock.method(globalThis, "fetch", async () => response());
  for (const voice of ["白桦", "茉莉"] as const) {
    const result = await synthesizeMimo({ ...segment, emotion: "angry" }, voice, "test-key");
    assert.deepEqual(result.words, []);
    assert.equal(result.usage?.totalTokens, 50);
    const [url, init] = fetcher.mock.calls.at(-1)!.arguments as unknown as [string, RequestInit];
    assert.equal(url, "https://api.xiaomimimo.com/v1/chat/completions");
    assert.equal(init.redirect, "error");
    assert.equal((init.headers as Record<string, string>)["api-key"], "test-key");
    const body = JSON.parse(init.body as string);
    assert.equal(body.model, "mimo-v2.5-tts");
    assert.deepEqual(body.audio, { format: "mp3", voice });
    assert.equal(body.stream, false);
    assert.equal(body.messages[1].content, segment.text);
    assert.match(body.messages[0].content, /愤怒/);
  }
});

test("MiMo errors never fall back to Doubao, expose provider responses or cache partial output", async t => {
  const fetcher = t.mock.method(globalThis, "fetch", async () => new Response("secret echoed by upstream", { status: 403 }));
  await assert.rejects(synthesizeMimo(segment, "白桦", "test-key"), /MiMo 未授予/);
  assert.equal(fetcher.mock.callCount(), 1);
  await assert.rejects(synthesizeMimo(segment, AUDIOBOOK_LEGACY_DEFAULT_VOICE, "test-key"), /预置列表/);
  assert.equal(fetcher.mock.callCount(), 1);
  fetcher.mock.mockImplementation(async () => response("length"));
  await assert.rejects(synthesizeMimo(segment, "白桦", "test-key"), /没有返回完整音频/);
});
