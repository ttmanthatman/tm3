import assert from "node:assert/strict";
import test from "node:test";
import Fastify from "fastify";
import type { PrismaClient } from "@prisma/client";
import { createAiSettingsStore } from "../aiSettings.js";
import { createTtsSettingsStore } from "../audiobooks/ttsSettings.js";
import { digest } from "../audiobooks/source.js";
import { registerTtsSettingsRoutes } from "./ttsSettings.js";
import { defaultTtsConfig, type TtsSettingsDTO } from "../../shared/tts.js";
import { TTS_VOICES } from "../../shared/ttsVoices.js";

test("TTS admin settings keep provider credentials independent, encrypted and out of responses", async t => {
  const rows = new Map<string, string>(); let transactions = 0;
  const prisma = { setting: {
    findMany: async () => [...rows].map(([key, value]) => ({ key, value })),
    upsert: ({ where, create }: { where: { key: string }; create: { value: string } }) => ({ key: where.key, value: create.value })
  }, $transaction: async (entries: { key: string; value: string }[]) => { transactions++; for (const row of entries) rows.set(row.key, row.value); } } as unknown as PrismaClient;
  const crypto = createAiSettingsStore({ prisma, secret: "test-tts-settings-secret" });
  const store = createTtsSettingsStore(prisma, crypto);
  const app = Fastify(); t.after(() => app.close());
  registerTtsSettingsRoutes(app, { store, requireAdmin: async (request, reply) => { if (request.headers.authorization !== "test-admin") await reply.code(403).send({ message: "管理员权限" }); } });
  assert.equal((await app.inject({ method: "GET", url: "/api/admin/ai-settings/tts" })).statusCode, 403);
  const keys = () => ({ mimo: { apiKey: "", clearApiKey: false }, doubao: { apiKey: "", clearApiKey: false }, qwen: { apiKey: "", clearApiKey: false } });
  const value = { ...defaultTtsConfig(), credentials: keys() };
  value.credentials.mimo.apiKey = "fake-mimo-key"; value.credentials.doubao.apiKey = "fake-doubao-key";
  const save = (payload: unknown) => app.inject({ method: "POST", url: "/api/admin/ai-settings/tts", headers: { authorization: "test-admin", "content-type": "application/json" }, payload: JSON.stringify(payload) });
  const saved = await save(value); assert.equal(saved.statusCode, 200);
  assert.ok(!saved.body.includes("fake-mimo-key") && !saved.body.includes("fake-doubao-key") && !saved.body.includes("v1:"));
  assert.ok(rows.get("aiAudiobookMimoApiKeyEncrypted")?.startsWith("v1:")); assert.equal(transactions, 1);
  assert.equal(await store.apiKey("mimo"), "fake-mimo-key");
  const dto = saved.json<TtsSettingsDTO>(); assert.equal(dto.provider, "mimo"); assert.equal(dto.credentials.doubao, true);
  const switched = { enabled: dto.enabled, providers: dto.providers, credentials: keys(), provider: "doubao" }; assert.equal((await save(switched)).statusCode, 200);
  assert.equal(await store.apiKey("mimo"), "fake-mimo-key"); assert.equal((await store.profile()).provider, "doubao");
  switched.credentials.mimo.clearApiKey = true; assert.equal((await save(switched)).statusCode, 200);
  assert.equal(await store.apiKey("mimo"), undefined); assert.equal(await store.apiKey("doubao"), "fake-doubao-key");
  const bad = structuredClone(switched); bad.providers.mimo.maleVoice = "invented-voice";
  assert.equal((await save(bad)).statusCode, 400);
  const badHost = structuredClone(switched); badHost.providers.qwen.apiHost = "127.0.0.1";
  assert.equal((await save(badHost)).statusCode, 400);
  assert.ok(TTS_VOICES.mimo.length === 9 && TTS_VOICES.qwen.length === 48 && TTS_VOICES.doubao.length >= 69);
});

test("TTS preview requires an admin and a matching key, and leaves saved settings untouched", async t => {
  const requests: unknown[] = [];
  const store = {
    apiKey: async (provider?: string) => provider === "mimo" ? "saved-mimo-key" : undefined,
    save: async () => assert.fail("preview must not update settings"),
    dto: async () => assert.fail("preview must not replace the draft configuration")
  };
  const app = Fastify();
  t.after(() => app.close());
  registerTtsSettingsRoutes(app, {
    store,
    requireAdmin: async (request, reply) => {
      if (request.headers.authorization !== "test-admin") await reply.code(403).send({ message: "管理员权限" });
    },
    synthesize: async (segment, voice, key, profile) => {
      requests.push({ text: segment.text, voice, key, profile });
      return { audio: Buffer.from("ID3clip"), words: [] };
    }
  });
  const payload = { provider: "mimo", mode: "design", voice: "", prompt: "沉稳自然",
    apiHost: "", apiKey: "", text: " 清晨的阳光照在书页上。 " };
  const request = (body: unknown, admin = true) => app.inject({ method: "POST", url: "/api/admin/ai-settings/tts/preview",
    headers: { "content-type": "application/json", ...(admin ? { authorization: "test-admin" } : {}) }, payload: JSON.stringify(body) });

  assert.equal((await request(payload, false)).statusCode, 403);
  assert.equal((await request({ ...payload, text: "长".repeat(161) })).statusCode, 400);
  assert.equal((await request({ ...payload, provider: "qwen", mode: "preset", voice: "Kai", apiHost: "127.0.0.1" })).statusCode, 400);
  const noKey = await request({ ...payload, provider: "doubao", mode: "custom", voice: "ICL_test" });
  assert.equal(noKey.statusCode, 400);
  assert.match(noKey.body, /需要.*API Key/u);
  assert.deepEqual(requests, []);

  const result = await request(payload);
  assert.equal(result.statusCode, 200);
  assert.equal(result.headers["content-type"], "audio/mpeg");
  assert.equal(result.headers["cache-control"], "private, no-store");
  assert.equal(result.body, "ID3clip");
  assert.deepEqual(requests, [{
    text: payload.text.trim(), voice: `design:${digest(payload.prompt)}`, key: "saved-mimo-key",
    profile: { ...defaultTtsConfig().providers.mimo, provider: "mimo", enabled: true,
      maleVoice: "", maleMode: "design", malePrompt: payload.prompt }
  }]);
  const draftKey = await request({ ...payload, provider: "doubao", mode: "custom", voice: "ICL_test", apiKey: "draft-key" });
  assert.equal(draftKey.statusCode, 200);
  assert.equal(requests.length, 2);
  assert.deepEqual(requests[1], {
    text: payload.text.trim(), voice: "ICL_test", key: "draft-key",
    profile: { ...defaultTtsConfig().providers.doubao, provider: "doubao", enabled: true,
      maleVoice: "ICL_test", maleMode: "custom", malePrompt: payload.prompt }
  });
});
