import assert from "node:assert/strict";
import test from "node:test";
import { synthesizeQwen, qwenTextChunks, qwenCharacters, qwenPcm } from "./qwen.js";
import { digest } from "./source.js";

function wav() {
  const b = Buffer.alloc(44 + 4800);
  b.write("RIFF"); b.writeUInt32LE(b.length - 8, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(24000, 24); b.writeUInt32LE(48000, 28);
  b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(4800, 40);
  return b;
}
function streamingWav(audio = wav(), riffSize = 0x7fff_ffbf, dataSize = 0x7fff_ff9b) {
  const stream = Buffer.from(audio);
  stream.writeUInt32LE(riffSize, 4);
  stream.writeUInt32LE(dataSize, 40);
  return stream;
}
const segment = (text: string) => ({ position: { section: "chapter.xhtml", block: 0, part: 0 }, text, start: 0, end: text.length, blockHash: digest(text) });

test("Qwen splits by weighted characters without changing text or graphemes", () => {
  const text = ("讲述福音怎样走进日子里。" + "你好👨‍👩‍👧‍👦e\u0301").repeat(100);
  const chunks = qwenTextChunks(text);
  assert.ok(chunks.length > 1); assert.equal(chunks.join(""), text);
  assert.ok(chunks.every(t => qwenCharacters(t) <= 600));
  assert.equal(qwenCharacters("中文。 A"), 7);
  assert.equal(qwenPcm(wav()).length, 4800);
  assert.throws(() => qwenPcm(wav().subarray(0, 50)), /不完整/);
});

test("Qwen uses the received PCM bytes for WAV streaming placeholders", () => {
  const audio = wav();
  audio.writeInt16LE(-1234, 44);
  audio.writeInt16LE(1234, audio.length - 2);

  assert.deepEqual(qwenPcm(streamingWav(audio)), qwenPcm(audio));
  assert.deepEqual(qwenPcm(streamingWav(audio, 0xffff_ffff, 0xffff_ffff)), qwenPcm(audio));
  assert.throws(() => qwenPcm(streamingWav(audio.subarray(0, -1))), /音频编码与预期不符/);
  assert.throws(() => qwenPcm(streamingWav(audio.subarray(0, 44))), /音频编码与预期不符/);
  assert.deepEqual(qwenPcm(streamingWav(audio, audio.length - 8)), qwenPcm(audio));
  assert.throws(() => qwenPcm(streamingWav(audio, audio.length)), /不完整/);
  assert.throws(() => qwenPcm(streamingWav(audio, 0x7fff_ffbf, 5000)), /不完整/);

  audio.writeUInt16LE(2, 22);
  assert.throws(() => qwenPcm(streamingWav(audio)), /不完整/);
});

test("Qwen sends Kai/Maia original text, combines long paragraphs and stores actual character usage", async t => {
  const bodies: { model: string; input: { voice: string; text: string; language_type: string } }[] = [];
  t.mock.method(globalThis, "fetch", async (_url: unknown, init: RequestInit = {}) => {
    const body = JSON.parse(init.body as string); bodies.push(body);
    return new Response(JSON.stringify({ output: { finish_reason: "stop", audio: { data: wav().toString("base64") } }, usage: { characters: qwenCharacters(body.input.text) } }));
  });
  const text = "忠实朗读原文。".repeat(80);
  for (const voice of ["Kai", "Maia"] as const) {
    bodies.length = 0;
    const result = await synthesizeQwen({ ...segment(text), emotion: "angry" }, voice, "test-key");
    assert.ok(result.audio.length > 100); assert.deepEqual(result.words, []);
    assert.equal(result.usage.characters, qwenCharacters(text));
    assert.equal(bodies.map(b => b.input.text).join(""), text);
    assert.ok(bodies.length > 1);
    assert.ok(bodies.every(b => b.model === "qwen3-tts-flash" && b.input.voice === voice && b.input.language_type === "Chinese"));
  }
});

test("Qwen checks media origin and never sends credentials to audio downloads or falls back", async t => {
  const signedPath = "/audio/segment.wav?Expires=1766113409&OSSAccessKeyId=example&Signature=a%2Bb%3D";
  const allowedHost = "dashscope-result-bj.oss-cn-beijing.aliyuncs.com";
  let mediaUrl = "";
  const fetcher = t.mock.method(globalThis, "fetch", async (url: URL | string, init: RequestInit = {}) => {
    if (init.method === "POST") return Response.json({ output: { audio: { url: mediaUrl } }, usage: { characters: 2 } });
    assert.equal(String(url), `https://${allowedHost}${signedPath}`);
    assert.equal(init.headers, undefined);
    assert.equal(init.redirect, "error");
    return new Response(streamingWav());
  });
  for (const url of ["http://127.0.0.1/secret", `http://${allowedHost}.example.org/`,
    `http://user@${allowedHost}/audio.wav`, `http://${allowedHost}:8080/audio.wav`]) {
    mediaUrl = url;
    const count = fetcher.mock.callCount();
    await assert.rejects(synthesizeQwen(segment("好"), "Kai", "test-key"), /不受信任/);
    assert.equal(fetcher.mock.callCount(), count + 1);
  }
  for (const protocol of ["http", "https"]) {
    mediaUrl = `${protocol}://${allowedHost}${signedPath}`;
    assert.equal((await synthesizeQwen(segment("好"), "Kai", "test-key")).usage.characters, 2);
  }
  fetcher.mock.mockImplementation(async () => new Response("secret echoed upstream", { status: 403 }));
  await assert.rejects(synthesizeQwen(segment("好"), "Kai", "test-key"), /HTTP 403/);
  const count = fetcher.mock.callCount();
  await assert.rejects(synthesizeQwen(segment("好"), "白桦", "test-key"), /Kai 和 Maia/);
  assert.equal(fetcher.mock.callCount(), count);
});
