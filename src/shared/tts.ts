import { z } from "zod";
import { mimoCloneVoice, TTS_VOICES, type TtsProvider } from "./ttsVoices.js";
export const ttsProvider = z.enum(["mimo", "doubao", "qwen"]);
export const TTS_MODELS = { mimo: "mimo-v2.5-tts", doubao: "doubao-seed-tts-3.0", qwen: "qwen3-tts-flash" } as const;
export const TTS_DESIGN_MODEL = "mimo-v2.5-tts-voicedesign";
export const TTS_CLONE_MODEL = "mimo-v2.5-tts-voiceclone";
export const TTS_PROMPTS = {
  male: "成年男性，标准普通话，中低音，温暖厚实、沉稳从容，吐字清楚，适合长时间有声书讲述。自然交流感，语速适中，避免播音腔、刻意压低声音和夸张表演。",
  female: "成年女性，标准普通话，中音区，温柔知性、清晰自然，适合有声书中的女性对白。情绪细腻但克制，避免幼态、撒娇、气泡音和夸张表演。"
};
export const TTS_PREVIEW_TEXT = "清晨的阳光穿过窗户，落在翻开的书页上。";
export const TTS_PREVIEW_MAX_LENGTH = 160;
const ttsVoiceMode = z.enum(["preset", "design", "custom"]);
const qwenApiHost = /^(?:dashscope(?:-intl)?\.aliyuncs\.com|[a-z0-9-]+\.(?:cn-beijing|ap-southeast-1)\.maas\.aliyuncs\.com)$/;

export function validTtsVoice(provider: TtsProvider, mode: z.infer<typeof ttsVoiceMode>, voice: string, prompt: string) {
  if (mode === "preset") return TTS_VOICES[provider].some(v => v.id === voice) || (provider === "mimo" && !!mimoCloneVoice(voice));
  if (mode === "design") return provider === "mimo" && !!prompt.trim();
  return provider === "doubao" && /^[A-Za-z0-9_-]{1,160}$/.test(voice);
}

export function validTtsHost(provider: TtsProvider, apiHost: string) {
  return provider === "qwen" ? qwenApiHost.test(apiHost) : apiHost === "";
}

export const ttsPreviewInput = z.strictObject({
  provider: ttsProvider,
  mode: ttsVoiceMode,
  voice: z.string().max(160),
  prompt: z.string().trim().max(2000),
  apiHost: z.string().trim().max(200),
  apiKey: z.string().trim().max(2000),
  text: z.string().trim().min(1).max(TTS_PREVIEW_MAX_LENGTH)
}).refine(value => validTtsVoice(value.provider, value.mode, value.voice, value.prompt) && validTtsHost(value.provider, value.apiHost));
export type TtsPreviewInput = z.input<typeof ttsPreviewInput>;

export const ttsProviderConfig = z.strictObject({
  maleVoice: z.string().min(1).max(160), femaleVoice: z.string().min(1).max(160),
  maleMode: ttsVoiceMode, femaleMode: ttsVoiceMode,
  malePrompt: z.string().max(2000), femalePrompt: z.string().max(2000),
  apiHost: z.string().max(200)
});
export type TtsProviderConfig = z.infer<typeof ttsProviderConfig>;
export const ttsConfig = z.strictObject({ enabled: z.boolean(), provider: ttsProvider,
  providers: z.strictObject({ mimo: ttsProviderConfig, doubao: ttsProviderConfig, qwen: ttsProviderConfig }) });
export type TtsConfig = z.infer<typeof ttsConfig>;
export type TtsProfile = TtsProviderConfig & { enabled: boolean; provider: TtsProvider };
export type TtsSettingsDTO = TtsConfig & { credentials: Record<TtsProvider, boolean>; mimoCloneVoices?: string[] };
export type TtsSettingsEdit = TtsConfig & { credentials: Record<TtsProvider, { apiKey: string; clearApiKey: boolean }> };
export const defaultTtsConfig = (): TtsConfig => {
  const common = { maleMode: "preset" as const, femaleMode: "preset" as const, malePrompt: TTS_PROMPTS.male, femalePrompt: TTS_PROMPTS.female, apiHost: "" };
  return { enabled: true, provider: "mimo", providers: {
    mimo: { ...common, maleVoice: "白桦", femaleVoice: "茉莉" },
    doubao: { ...common, maleVoice: "ICL_uranus_male_bvsc313_tob_v3", femaleVoice: "ICL_uranus_female_yue_tob_v3" },
    qwen: { ...common, maleVoice: "Kai", femaleVoice: "Maia", apiHost: "dashscope.aliyuncs.com" }
  } };
};
export const defaultTtsProfile = (): TtsProfile => {
  const value = defaultTtsConfig(); return { ...value.providers[value.provider], enabled: value.enabled, provider: value.provider };
};
export function validTtsConfig(value: TtsConfig) {
  return ttsProvider.options.every(provider => {
    const config = value.providers[provider];
    return validTtsHost(provider, config.apiHost) && (["male", "female"] as const).every(role =>
      validTtsVoice(provider, config[`${role}Mode`], config[`${role}Voice`], config[`${role}Prompt`]));
  });
}
