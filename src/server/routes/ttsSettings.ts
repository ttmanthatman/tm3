import type { FastifyInstance, preHandlerHookHandler } from "fastify";
import { defaultTtsConfig, ttsPreviewInput } from "../../shared/tts.js";
import { AudiobookProviderError } from "../audiobooks/doubao.js";
import { synthesizeForProfile, voiceForProfile } from "../audiobooks/provider.js";
import { digest, type AudiobookSegment } from "../audiobooks/source.js";
import { ttsSettingsInput, type TtsSettingsStore } from "../audiobooks/ttsSettings.js";

export function registerTtsSettingsRoutes(app: FastifyInstance, deps: { requireAdmin: preHandlerHookHandler; store: Pick<TtsSettingsStore, "dto" | "save" | "apiKey">; synthesize?: typeof synthesizeForProfile }) {
  const options = { preHandler: deps.requireAdmin };

  app.get("/api/admin/ai-settings/tts", options, async () => deps.store.dto());

  app.post("/api/admin/ai-settings/tts", options, async (request, reply) => {
    const checked = ttsSettingsInput.safeParse(request.body);
    if (!checked.success) return reply.code(400).send({ message: "请检查音色、设计提示词、Key 和接口地址；必须与对应服务匹配" });
    try { return await deps.store.save(checked.data); }
    catch { return reply.code(503).send({ message: "语音合成设置暂时无法保存，请稍后重试" }); }
  });

  app.post("/api/admin/ai-settings/tts/preview", {
    ...options, bodyLimit: 20_000, config: { rateLimit: { max: 12, timeWindow: "1 minute" } }
  }, async (request, reply) => {
    const checked = ttsPreviewInput.safeParse(request.body);
    if (!checked.success) return reply.code(400).send({ message: "请检查试听文字、音色和接口设置" });
    const { provider, mode, voice, prompt, apiHost, apiKey, text } = checked.data;

    try {
      const key = apiKey || await deps.store.apiKey(provider);
      if (!key) return reply.code(400).send({ message: "合成试听需要此服务的 API Key" });
      const profile = { ...defaultTtsConfig().providers[provider], provider, enabled: true,
        maleMode: mode, maleVoice: voice, malePrompt: prompt, apiHost };
      const segment: AudiobookSegment = {
        position: { section: "preview", block: 0, part: 0 }, start: 0, end: text.length, text, blockHash: digest(text)
      };
      const selected = voiceForProfile(segment, profile);
      const { audio } = await (deps.synthesize ?? synthesizeForProfile)(segment, selected.voice, key, profile);
      return reply.header("Cache-Control", "private, no-store").type("audio/mpeg").send(audio);
    } catch (cause) {
      const message = cause instanceof AudiobookProviderError ? cause.message : "合成试听失败，请检查服务配置后重试";
      return reply.code(502).send({ message });
    }
  });
}
