import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import { createInterface } from "node:readline";
import { z } from "zod";
import { AUDIOBOOK_LEGACY_MODEL, audiobookWordSchema, type AudiobookVoice, type AudiobookWord } from "../../shared/audiobook.js";
import type { AudiobookSegment } from "./source.js";

export const MAX_CLIP_BYTES = 5 * 1024 * 1024;
export const doubaoSettings = {
  model_id: AUDIOBOOK_LEGACY_MODEL,
  output_format: { format: "mp3", sample_rate: 24000, bit_rate: 64000 },
  enable_inline_tag: false,
  text_normalization: true,
  enable_subtitle: true
} as const;

export function settingsForAudiobook(segment: AudiobookSegment) {
  return segment.emotion && segment.emotion !== "neutral" ? { ...doubaoSettings, enable_inline_tag: true } : doubaoSettings;
}

export function textForAudiobook(segment: AudiobookSegment) {
  return segment.emotion && segment.emotion !== "neutral"
    ? `[${segment.emotion}]${segment.text.replace(/\[/gu, "［").replace(/\]/gu, "］")}` : segment.text;
}

export class AudiobookProviderError extends Error {}

const eventSchema = z.object({ event: z.string() });
const audioSchema = z.object({ audio: z.string().min(4).max(MAX_CLIP_BYTES * 2).regex(/^[A-Za-z0-9+/]+={0,2}$/) });
const alignmentSchema = z.object({ words: z.array(z.object({
  word: z.string(), startTime: z.number(), endTime: z.number()
})).max(10000) });

export function looksLikeMp3(data: Buffer) {
  return data.length >= 4 && (data.subarray(0, 3).toString("ascii") === "ID3" || (data[0] === 0xff && (data[1]! & 0xe0) === 0xe0));
}

export async function synthesizeAudiobook(segment: AudiobookSegment, voice: AudiobookVoice, apiKey: string | undefined) {
  if (!apiKey) throw new AudiobookProviderError("服务器尚未启用豆包有声书合成");
  const response = await fetch(`https://voice.cn-beijing.volces.com/api/v3/text-to-speech/${encodeURIComponent(voice)}/streaming`, {
    method: "POST",
    headers: { "X-Api-Key": apiKey, "Content-Type": "application/json", "X-Request-Id": randomUUID() },
    body: JSON.stringify({ ...settingsForAudiobook(segment), text: textForAudiobook(segment) }),
    signal: AbortSignal.timeout(60_000),
    redirect: "error"
  });
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    if (response.status === 401) throw new AudiobookProviderError("豆包未通过 API Key 认证，请联系管理员");
    if (response.status === 403) throw new AudiobookProviderError("豆包未授予本次合成权限，请管理员核对项目和音色");
    throw new AudiobookProviderError(`豆包合成暂时不可用（HTTP ${response.status}）`);
  }

  const chunks: Buffer[] = [];
  const words: AudiobookWord[] = [];
  let bytes = 0;
  let sourceCursor = 0;
  let final = false;
  let lastTime = 0;
  const body = Readable.from(response.body);
  const lines = createInterface({ input: body, crlfDelay: Infinity });
  try {
    for await (const line of lines) {
      if (!line.trim()) continue;
      if (line.length > MAX_CLIP_BYTES * 2) throw new AudiobookProviderError("豆包返回的合成数据超过上限");
      const payload: unknown = JSON.parse(line);
      const { event } = eventSchema.parse(payload);
      if (event === "error") throw new AudiobookProviderError("豆包未能完成这一段合成");
      if (event === "final") {
        final = z.object({ is_final: z.literal(true), reason: z.literal("TTS_STREAM_FINAL_REASON_CLOSED") }).safeParse(payload).success;
        break;
      }
      if (event === "audio") {
        const chunk = Buffer.from(audioSchema.parse(payload).audio, "base64");
        bytes += chunk.length;
        if (bytes > MAX_CLIP_BYTES) throw new AudiobookProviderError("豆包返回的音频超过上限");
        chunks.push(chunk);
      }
      if (event === "alignment") {
        const alignment = alignmentSchema.safeParse(payload);
        for (const word of alignment.data?.words ?? []) {
          const checked = audiobookWordSchema.safeParse(word);
          if (!checked.success || word.startTime < lastTime || words.length >= 10000) continue;
          lastTime = word.startTime;
          const offset = segment.text.indexOf(word.word, sourceCursor);
          const matched = offset >= 0 && /^[\p{P}\p{S}\s]*$/u.test(segment.text.slice(sourceCursor, offset));
          if (matched) {
            sourceCursor = offset + word.word.length;
            const span = segment.spans?.find(entry => entry.textStart <= offset && entry.textEnd >= sourceCursor);
            const source = segment.spans
              ? span && { start: span.start + offset - span.textStart, end: span.start + sourceCursor - span.textStart }
              : { start: segment.start + offset, end: segment.start + sourceCursor };
            words.push({ ...checked.data, ...(source ? { source } : {}) });
          } else {
            words.push(checked.data);
          }
        }
      }
    }
  } finally {
    lines.close();
    body.destroy();
  }
  const audio = Buffer.concat(chunks);
  if (!final || !looksLikeMp3(audio)) throw new AudiobookProviderError("豆包没有返回完整音频");
  return { audio, words };
}
