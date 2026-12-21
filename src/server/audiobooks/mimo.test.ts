import assert from "node:assert/strict";
import test from "node:test";
import { AUDIOBOOK_LEGACY_DEFAULT_VOICE } from "../../shared/audiobook.js";
import { MIMO_CLONE_VOICES } from "../../shared/ttsVoices.js";
import { mimoNarrationInstruction, settingsForMimo, synthesizeMimo } from "./mimo.js";
import { digest } from "./source.js";

const segment = { position: { section: "chapter.xhtml", block: 3, part: 0 }, start: 0, end: 6, text: "你好，读者！", blockHash: digest("你好，读者！") };
const response = (finish = "stop") => new Response(JSON.stringify({ choices: [{ finish_reason: finish,
  message: { audio: { data: Buffer.from("ID3 test audio").toString("base64"), transcript: null } } }],
  usage: { prompt_tokens: 20, completion_tokens: 30, total_tokens: 50 } }));

test("MiMo sends only the narration instruction for default narration and neutral dialogue", async t => {
  const fetcher = t.mock.method(globalThis, "fetch", async (_url: string, _init: RequestInit) => response());
  await synthesizeMimo(segment, "白桦", "test-key");
  await synthesizeMimo({ ...segment, role: "female", emotion: "neutral" }, "茉莉", "test-key");

  const expectedMessages = [
    { role: "user", content: mimoNarrationInstruction },
    { role: "assistant", content: segment.text }
  ];
  for (const [index, voice] of ["白桦", "茉莉"].entries()) {
    const request = fetcher.mock.calls[index]?.arguments[1];
    assert.ok(request);
    const body = JSON.parse(String(request.body));
    assert.deepEqual(body.messages, expectedMessages);
    assert.deepEqual(body.audio, { format: "mp3", voice });
  }
});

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

test("MiMo clone presets reuse their fixed reference for new text and retain paragraph mapping", async t => {
  const requests: { model: string; audio: { format: string; voice: string }; messages: { content: string }[]; referenceDigest?: string }[] = [];
  const fetcher = t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
    requests.push(JSON.parse(String(init.body)));
    return response();
  });
  for (const voice of MIMO_CLONE_VOICES) {
    const reference = Buffer.from(`test ${voice.id}`);
    const results = [];
    const settings = settingsForMimo(segment, voice.id);
    assert.ok("referenceDigest" in settings);
    assert.equal(settings.referenceDigest, voice.referenceDigest);
    for (const text of ["测试第一段。", "测试下一段。"]) {
      results.push(await synthesizeMimo({ ...segment, text }, voice.id, "test-key", undefined, async preset => {
        assert.equal(preset.id, voice.id);
        return reference;
      }));
      const body = requests.at(-1)!;
      assert.equal(body.model, "mimo-v2.5-tts-voiceclone");
      assert.deepEqual(body.audio, { format: "mp3", voice: `data:audio/wav;base64,${reference.toString("base64")}` });
      assert.equal(body.messages[0]!.content, mimoNarrationInstruction);
      assert.equal(body.messages[1]!.content, text);
      assert.equal(body.referenceDigest, undefined);
    }
    for (const clip of results) assert.deepEqual(clip.words, []);

    const count = fetcher.mock.callCount();
    await assert.rejects(synthesizeMimo(segment, voice.id, "test-key", undefined, async () => null), /尚未配置/);
    assert.equal(fetcher.mock.callCount(), count);
  }
});
