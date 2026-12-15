import { Readable } from "node:stream";
import { TTS_CLONE_MODEL, TTS_DESIGN_MODEL } from "../../shared/tts.js";
import { z } from "zod";
import { AUDIOBOOK_MIMO_MODEL, audiobookMimoVoiceSchema, type AudiobookEmotion, type AudiobookVoice, type AudiobookWord } from "../../shared/audiobook.js";
import { AudiobookProviderError, MAX_CLIP_BYTES, looksLikeMp3 } from "./doubao.js";
import { mimoCloneVoice } from "../../shared/ttsVoices.js";
import { loadMimoReference } from "./mimoReferences.js";
import type { AudiobookSegment } from "./source.js";

export const mimoEmotionInstructions: Record<AudiobookEmotion, string> = {
  neutral: "普通讲述，平稳自然，不过度表演。",
  happy: "这段台词表现高兴。", excited: "这段台词表现兴奋。", sad: "这段台词表现悲伤。",
  angry: "这段台词表现愤怒。", nervous: "这段台词表现紧张。", fearful: "这段台词表现害怕。",
  surprised: "这段台词表现惊讶。", sarcastic: "这段台词表现讽刺。", desperate: "这段台词表现绝望。",
  shouting: "这段台词提高声音呼喊。", whispering: "这段台词用低声耳语表达。"
};
export const mimoNarrationInstruction = "用普通话朗读有声书，吐字清晰，语速自然。忠实朗读下一条消息中的原文，不增加或改写文字，不朗读本条指令。";
export const mimoProfile = { model: AUDIOBOOK_MIMO_MODEL, voices: ["白桦", "茉莉"], format: "mp3", stream: false,
  instruction: mimoNarrationInstruction, emotions: mimoEmotionInstructions };

export function settingsForMimo(segment: AudiobookSegment, voice: AudiobookVoice, designPrompt?: string) {
  const instruction = (designPrompt ? designPrompt + "\n" : "") + mimoNarrationInstruction + mimoEmotionInstructions[segment.emotion ?? "neutral"];
  if (designPrompt) return { model: TTS_DESIGN_MODEL, stream: false, audio: { format: "mp3" }, instruction } as const;
  const clone = mimoCloneVoice(voice);
  if (clone) return { model: TTS_CLONE_MODEL, stream: false, audio: { format: "mp3" }, instruction, referenceDigest: clone.referenceDigest } as const;
  return { model: AUDIOBOOK_MIMO_MODEL, stream: false, audio: { format: "mp3", voice: audiobookMimoVoiceSchema.parse(voice) }, instruction } as const;
}

export type AudiobookUsage = { promptTokens: number; completionTokens: number; totalTokens: number };
const responseSchema = z.object({
  choices: z.array(z.object({ finish_reason: z.literal("stop"), message: z.object({
    audio: z.object({ data: z.string().min(4).max(Math.ceil(MAX_CLIP_BYTES / 3) * 4).regex(/^[A-Za-z0-9+/]+={0,2}$/) })
  }) })).length(1),
  usage: z.object({ prompt_tokens: z.number().int().nonnegative(), completion_tokens: z.number().int().nonnegative(), total_tokens: z.number().int().nonnegative() }).nullish()
});

export async function synthesizeMimo(segment: AudiobookSegment, voice: AudiobookVoice, apiKey: string | undefined,
  customSettings?: ReturnType<typeof settingsForMimo>, readReference = loadMimoReference
): Promise<{ audio: Buffer; words: AudiobookWord[]; usage?: AudiobookUsage }> {
  if (!apiKey) throw new AudiobookProviderError("服务器尚未配置 MiMo 有声书凭证");
  const clone = mimoCloneVoice(voice);
  if (!customSettings && !clone && !audiobookMimoVoiceSchema.safeParse(voice).success) throw new AudiobookProviderError("MiMo 音色不在官方预置列表中");
  const { instruction, referenceDigest, ...settings } = customSettings ?? settingsForMimo(segment, voice);
  let output: { format: "mp3"; voice?: string } = settings.audio;
  if (settings.model === TTS_CLONE_MODEL) {
    if (!clone || referenceDigest !== clone.referenceDigest) throw new AudiobookProviderError("MiMo 复刻音色配置无效");
    const reference = await readReference(clone);
    if (!reference) throw new AudiobookProviderError("服务器尚未配置此 MiMo 复刻音色的参考音频");
    output = { format: "mp3", voice: `data:audio/wav;base64,${reference.toString("base64")}` };
  }
  const response = await fetch("https://api.xiaomimimo.com/v1/chat/completions", {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(120_000),
    headers: { "api-key": apiKey, "Content-Type": "application/json" },
    body: JSON.stringify({ ...settings, audio: output, messages: [{ role: "user", content: instruction }, { role: "assistant", content: segment.text }] })
  });
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    if (response.status === 401) throw new AudiobookProviderError("MiMo 未通过 API Key 认证，请联系管理员");
    if (response.status === 403) throw new AudiobookProviderError("MiMo 未授予本次合成权限，请联系管理员");
    throw new AudiobookProviderError(`MiMo 合成暂时不可用（HTTP ${response.status}）`);
  }
  const body = Readable.from(response.body);
  const chunks: Buffer[] = [];
  let bytes = 0;
  try {
    for await (const chunk of body) {
      const buffer = Buffer.from(chunk);
      bytes += buffer.length;
      if (bytes > 8 * 1024 * 1024) throw new AudiobookProviderError("MiMo 返回的合成数据超过上限");
      chunks.push(buffer);
    }
  } finally { body.destroy(); }
  let payload: unknown;
  try { payload = JSON.parse(Buffer.concat(chunks).toString("utf8")); }
  catch { throw new AudiobookProviderError("MiMo 没有返回有效的合成数据"); }
  const checked = responseSchema.safeParse(payload);
  if (!checked.success) throw new AudiobookProviderError("MiMo 没有返回完整音频");
  const audio = Buffer.from(checked.data.choices[0]!.message.audio.data, "base64");
  if (audio.length > MAX_CLIP_BYTES || !looksLikeMp3(audio)) throw new AudiobookProviderError("MiMo 没有返回有效的 MP3 音频");
  const usage = checked.data.usage;
  // MiMo does not return word alignment. Preserve paragraph positions without fabricated timestamps.
  return { audio, words: [], ...(usage ? { usage: { promptTokens: usage.prompt_tokens, completionTokens: usage.completion_tokens, totalTokens: usage.total_tokens } } : {}) };
}
