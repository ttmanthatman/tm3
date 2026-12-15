import { createHash } from "node:crypto";
import { AUDIOBOOK_DEFAULT_VOICE, AUDIOBOOK_FEMALE_VOICE, AUDIOBOOK_LEGACY_DEFAULT_VOICE, AUDIOBOOK_LEGACY_FEMALE_VOICE, AUDIOBOOK_MIMO_MODEL, AUDIOBOOK_LEGACY_MODEL, AUDIOBOOK_QWEN_MODEL, type AudiobookVoice } from "../../shared/audiobook.js";
import { defaultTtsProfile, TTS_CLONE_MODEL, TTS_DESIGN_MODEL, TTS_MODELS, type TtsProfile } from "../../shared/tts.js";
import { mimoCloneVoice, TTS_VOICES } from "../../shared/ttsVoices.js";
import { settingsForAudiobook as legacySettings, textForAudiobook as legacyText, synthesizeAudiobook } from "./doubao.js";
import { settingsForQwen, synthesizeQwen } from "./qwen.js";
import { settingsForMimo, synthesizeMimo, mimoProfile } from "./mimo.js";
import type { AudiobookSegment } from "./source.js";

export const isLegacyVoice = (voice: AudiobookVoice) => TTS_VOICES.doubao.some(v => v.id === voice) || /^(?:ICL_|multi_)/.test(voice);
export const isMimoVoice = (voice: AudiobookVoice) => TTS_VOICES.mimo.some(v => v.id === voice);
export function modelForVoice(voice: AudiobookVoice) {
  if (isLegacyVoice(voice)) return AUDIOBOOK_LEGACY_MODEL;
  if (voice.startsWith("design:")) return TTS_DESIGN_MODEL;
  if (mimoCloneVoice(voice)) return TTS_CLONE_MODEL;
  return isMimoVoice(voice) ? AUDIOBOOK_MIMO_MODEL : AUDIOBOOK_QWEN_MODEL;
}
export const settingsForAudiobook = (segment: AudiobookSegment, voice: AudiobookVoice = segment.voice ?? AUDIOBOOK_DEFAULT_VOICE, model: string = modelForVoice(voice), prompt?: string) =>
  model === AUDIOBOOK_LEGACY_MODEL ? legacySettings(segment) : model === AUDIOBOOK_QWEN_MODEL ? settingsForQwen(segment, voice) : settingsForMimo(segment, voice, prompt);
export const textForAudiobook = (segment: AudiobookSegment, voice: AudiobookVoice = segment.voice ?? AUDIOBOOK_DEFAULT_VOICE, model: string = modelForVoice(voice)) =>
  model === AUDIOBOOK_LEGACY_MODEL ? legacyText(segment) : segment.text;
export const femaleSegment = (segment: AudiobookSegment) => segment.role === "female" || [AUDIOBOOK_FEMALE_VOICE, "Maia", AUDIOBOOK_LEGACY_FEMALE_VOICE].includes(segment.voice ?? "");

export function voiceForProfile(segment: AudiobookSegment, profile: TtsProfile) {
  const role = femaleSegment(segment) ? "female" : "male";
  const mode = profile[`${role}Mode`], prompt = profile[`${role}Prompt`];
  const voice = mode === "design" ? `design:${createHash("sha256").update(prompt).digest("hex")}` : profile[`${role}Voice`];
  const model = mode === "design" ? TTS_DESIGN_MODEL
    : profile.provider === "mimo" && mimoCloneVoice(voice) ? TTS_CLONE_MODEL : TTS_MODELS[profile.provider];
  return { voice, model, prompt: mode === "design" ? prompt : undefined };
}
export function profileFingerprint(profile: TtsProfile) {
  const base = profile.provider === "mimo" ? mimoProfile : { model: TTS_MODELS[profile.provider] };
  if (profile.provider === "mimo" && profile.maleMode === "preset" && profile.femaleMode === "preset" && profile.maleVoice === "白桦" && profile.femaleVoice === "茉莉") return base;
  const voices = [profile.maleVoice, profile.femaleVoice];
  const modes = [profile.maleMode, profile.femaleMode];
  const references = voices.map((voice, index) => profile.provider === "mimo" && modes[index] === "preset"
    ? mimoCloneVoice(voice)?.referenceDigest ?? null : null);
  return { ...base, voices, modes,
    prompts: [profile.maleMode === "design" ? profile.malePrompt : "", profile.femaleMode === "design" ? profile.femalePrompt : ""],
    ...(references.some(Boolean) ? { references } : {}) };
}
export async function synthesizeForProfile(segment: AudiobookSegment, voice: string, key: string | undefined, profile = defaultTtsProfile()) {
  if (profile.provider === "doubao") return synthesizeAudiobook(segment, voice, key);
  if (profile.provider === "qwen") return synthesizeQwen(segment, voice, key, profile.apiHost);
  const selected = voiceForProfile(segment, profile);
  return synthesizeMimo(segment, voice, key, settingsForMimo(segment, voice, selected.prompt));
}

export function exportVoices(segment: AudiobookSegment): AudiobookVoice[] {
  return femaleSegment(segment) ? [AUDIOBOOK_FEMALE_VOICE, "Maia", AUDIOBOOK_LEGACY_FEMALE_VOICE] : [AUDIOBOOK_DEFAULT_VOICE, "Kai", AUDIOBOOK_LEGACY_DEFAULT_VOICE];
}
