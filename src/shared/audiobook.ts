import { z } from "zod";
import { TTS_VOICES } from "./ttsVoices.js";

export const AUDIOBOOK_MODEL = "mimo-v2.5-tts";
export const AUDIOBOOK_QWEN_MODEL = "qwen3-tts-flash";
export const AUDIOBOOK_MIMO_MODEL = "mimo-v2.5-tts";
export const AUDIOBOOK_LEGACY_MODEL = "doubao-seed-tts-3.0";
export const AUDIOBOOK_PREPROCESSOR = "ZCode GLM-5.3-Flash";
export const AUDIOBOOK_VOICES = {
  Kai: "凯",
  Maia: "四月",
  白桦: "白桦",
  茉莉: "茉莉",
  ICL_uranus_male_bvsc313_tob_v3: "浑厚钦文 3.0",
  ICL_uranus_female_yue_tob_v3: "从容美玉 3.0"
} as const;
export const AUDIOBOOK_DEFAULT_VOICE = "白桦";
export const AUDIOBOOK_FEMALE_VOICE = "茉莉";
export const AUDIOBOOK_LEGACY_DEFAULT_VOICE = "ICL_uranus_male_bvsc313_tob_v3";
export const AUDIOBOOK_LEGACY_FEMALE_VOICE = "ICL_uranus_female_yue_tob_v3";
export const AUDIOBOOK_PREFETCH_CHARACTERS = 150;
export const audiobookEmotionSchema = z.enum(["neutral", "happy", "excited", "sad", "angry", "nervous", "fearful", "surprised", "sarcastic", "desperate", "shouting", "whispering"]);
export type AudiobookEmotion = z.infer<typeof audiobookEmotionSchema>;
export const audiobookQwenVoiceSchema = z.string().refine(v => TTS_VOICES.qwen.some(voice => voice.id === v), "未知千问音色");
export const audiobookMimoVoiceSchema = z.enum(["mimo_default", "冰糖", "茉莉", "苏打", "白桦", "Mia", "Chloe", "Milo", "Dean"]);
export const audiobookVoiceSchema = z.string().min(1).max(160).regex(/^[\p{L}\p{N}_ :.-]+$/u);
export type AudiobookVoice = string;
export const audiobookDigest = z.string().regex(/^[a-f0-9]{64}$/);
export const audiobookPosition = z.strictObject({
  section: z.string().min(1).max(1000),
  block: z.number().int().min(0).max(100000),
  part: z.number().int().min(0).max(100000)
});
export type AudiobookPosition = z.infer<typeof audiobookPosition>;

export const audiobookWordSchema = z.strictObject({
  word: z.string().min(1).max(500),
  startTime: z.number().min(0).max(3600),
  endTime: z.number().min(0).max(3600),
  source: z.strictObject({ start: z.number().int().nonnegative(), end: z.number().int().positive() }).optional()
}).refine(word => word.endTime >= word.startTime && (!word.source || word.source.end > word.source.start));
export type AudiobookWord = z.infer<typeof audiobookWordSchema>;
export type AudiobookClip = {
  key: string;
  original: AudiobookPosition & { start: number; end: number; blockHash: string };
  words: AudiobookWord[];
  timing?: "paragraph";
  next: AudiobookPosition | null;
  lookahead?: { position: AudiobookPosition; characters: number }[];
  planDigest: string;
};

export type AudiobookAvailability = {
  planDigest: string;
  blocks: { block: number; blockHash: string; cachedParts: number; totalParts: number }[];
};

const blocks = new Set("p h1 h2 h3 h4 h5 h6 li dt dd div blockquote section article pre figcaption td th".split(" "));
const excluded = new Set("script style noscript textarea select button input rt rp nav svg math".split(" "));
const noteTypes = new Set(["noteref", "footnote", "footnotes", "endnote", "endnotes", "rearnote", "rearnotes", "backlink", "biblioref"]);
const normalized = (text: string) => text.replace(/\s+/gu, " ").trim();
export const audiobookPositionKey = ({ section, block, part }: AudiobookPosition) => JSON.stringify([section, block, part]);

export function audiobookNoteReference(attr: (name: string) => string | undefined) {
  const types = `${attr("epub:type") ?? ""} ${attr("role") ?? ""} ${attr("class") ?? ""}`;
  if (/(?:^|\s)(?:doc-)?(?:noteref|footnote-ref|endnote-ref)(?:\s|$)/i.test(types)) return true;
  const href = attr("href") ?? "";
  return /^(?![a-z][a-z\d+.-]*:|\/\/)[^#]*#(?:footnote|endnote|fn)[-_]?\d/i.test(href);
}

function audiobookNote(tag: string, attr: (name: string) => string | undefined) {
  const types = `${attr("epub:type") ?? ""} ${attr("role") ?? ""}`.split(/\s+/u);
  if (types.some(type => noteTypes.has(type.replace(/^doc-/, "")))) return true;
  if (tag === "a" && audiobookNoteReference(attr)) return true;
  return /(?:^|\s)(?:footnote|endnote|footnotes|endnotes)(?:\s|$)/i.test(attr("class") ?? "");
}

interface Markup<Node> {
  tag(node: Node): string;
  text(node: Node): string;
  attr(node: Node, name: string): string | undefined;
  children(node: Node): Iterable<Node>;
}

/** Identical paragraph numbering and UTF-16 text in the EPUB and the live reader. */
export function audiobookBlocks<Node>(body: Node, markup: Markup<Node>) {
  const result: { node: Node; text: string }[] = [];
  let pieces: string[] = [];
  function flush(owner: Node) {
    const text = normalized(pieces.join(""));
    if (text) result.push({ node: owner, text });
    pieces = [];
  }
  function visit(node: Node, owner: Node) {
    const tag = markup.tag(node);
    if (!tag) {
      pieces.push(markup.text(node));
      return;
    }
    const attr = (name: string) => markup.attr(node, name);
    if (excluded.has(tag) || attr("hidden") !== undefined || attr("aria-hidden") === "true"
      || attr("data-book-decoration") !== undefined || attr("data-book-note-overlay") !== undefined
      || audiobookNote(tag, attr)) return;
    if (tag === "br") {
      pieces.push(" ");
      return;
    }
    const boundary = blocks.has(tag);
    if (boundary) flush(owner);
    for (const child of markup.children(node)) visit(child, boundary ? node : owner);
    if (boundary) flush(node);
  }
  for (const child of markup.children(body)) visit(child, body);
  flush(body);
  return result;
}

export type AudiobookAdminStatus = {
  ready: boolean; title: string; revision: string | null; synthesisEnabled: boolean;
  segments: number; characters: number; sections: number; cachedClips: number; voices: string[];
};
export const MAX_AUDIOBOOK_SYNTHESIS_SELECTION = 500;
export type AudiobookSynthesisStatus = "enabled" | "disabled" | "missing-key";
export type ShelfAudiobookSynthesis = {
  globalStatus: AudiobookSynthesisStatus;
  books: { id: number; enabled: boolean }[];
};
export type AudiobookImportPreview = {
  token: string; title: string; revision: string; replacing: boolean;
  segments: number; characters: number; sections: number; clips: number; voices: string[];
};
