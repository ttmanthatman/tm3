import type { PrismaClient } from "@prisma/client";
import { z } from "zod";
import { defaultTtsConfig, ttsConfig, ttsProvider, validTtsConfig, type TtsProfile, type TtsSettingsDTO } from "../../shared/tts.js";
import type { TtsProvider } from "../../shared/ttsVoices.js";
import type { AiSettingsStore } from "../aiSettings.js";
import { configuredMimoCloneVoices } from "./mimoReferences.js";

const keys = { mimo: "aiAudiobookMimoApiKeyEncrypted", doubao: "aiAudiobookDoubaoApiKeyEncrypted", qwen: "aiAudiobookQwenApiKeyEncrypted" } as const;
const envKeys = { mimo: "MIMO_API_KEY", doubao: "DOUBAO_TTS_API_KEY", qwen: "DASHSCOPE_API_KEY" } as const;
const credential = z.strictObject({ apiKey: z.string().max(2000), clearApiKey: z.boolean() }).refine(v => !(v.clearApiKey && v.apiKey.trim()), "不能同时清除和填写 Key");
export const ttsSettingsInput = ttsConfig.extend({ credentials: z.strictObject({ mimo: credential, doubao: credential, qwen: credential }) }).refine(validTtsConfig, "音色、设计模式或接口地址与所选服务不匹配");

export function createTtsSettingsStore(prisma: Pick<PrismaClient, "setting" | "$transaction">, crypto: Pick<AiSettingsStore, "encryptAiApiKey" | "decryptAiApiKey">) {
  async function load() {
    const rows = await prisma.setting.findMany({ where: { key: { in: ["aiAudiobookTtsSettings", ...Object.values(keys)] } } });
    const map = new Map(rows.map(row => [row.key, row.value]));
    let config = defaultTtsConfig();
    const raw = map.get("aiAudiobookTtsSettings");
    if (raw) config = ttsConfig.refine(validTtsConfig).parse(JSON.parse(raw));
    else config.enabled = process.env.AUDIOBOOK_SYNTHESIS_ENABLED === "1";
    const secrets = Object.fromEntries(ttsProvider.options.map(provider => [provider,
      map.has(keys[provider]) ? crypto.decryptAiApiKey(map.get(keys[provider])!) : process.env[envKeys[provider]] || ""
    ])) as Record<TtsProvider, string>;
    return { config, secrets };
  }
  async function dto(availableReferences?: string[]): Promise<TtsSettingsDTO> {
    const [{ config, secrets }, mimoCloneVoices] = await Promise.all([load(), availableReferences ?? configuredMimoCloneVoices()]);
    return { ...config, credentials: { mimo: !!secrets.mimo, doubao: !!secrets.doubao, qwen: !!secrets.qwen }, mimoCloneVoices };
  }
  async function profile(): Promise<TtsProfile> {
    const { config } = await load(); return { ...config.providers[config.provider], provider: config.provider, enabled: config.enabled };
  }
  async function apiKey(provider: TtsProvider = "mimo") { return (await load()).secrets[provider] || undefined; }
  async function save(input: z.infer<typeof ttsSettingsInput>) {
    const { credentials, ...config } = ttsSettingsInput.parse(input);
    const availableReferences = await configuredMimoCloneVoices();
    const entries = [{ key: "aiAudiobookTtsSettings", value: JSON.stringify(config) }];
    for (const provider of ttsProvider.options) {
      const key = credentials[provider];
      if (key.clearApiKey || key.apiKey.trim()) entries.push({ key: keys[provider], value: key.clearApiKey ? "" : crypto.encryptAiApiKey(key.apiKey.trim()) });
    }
    await prisma.$transaction(entries.map(({ key, value }) => prisma.setting.upsert({ where: { key }, create: { key, value }, update: { value } })));
    return dto(availableReferences);
  }
  return { dto, profile, apiKey, save };
}
export type TtsSettingsStore = ReturnType<typeof createTtsSettingsStore>;
