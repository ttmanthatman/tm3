import { spawn } from "node:child_process";
import { z } from "zod";
import { AUDIOBOOK_QWEN_MODEL, audiobookQwenVoiceSchema, type AudiobookVoice, type AudiobookWord } from "../../shared/audiobook.js";
import { AudiobookProviderError, MAX_CLIP_BYTES, looksLikeMp3 } from "./doubao.js";
import type { AudiobookSegment } from "./source.js";

export const qwenHostSchema = z.string().regex(/^(?:dashscope(?:-intl)?\.aliyuncs\.com|[a-z0-9-]+\.(?:cn-beijing|ap-southeast-1)\.maas\.aliyuncs\.com)$/);
const serviceHost = () => qwenHostSchema.parse(process.env.QWEN_TTS_API_HOST || "dashscope.aliyuncs.com");
export const qwenProfile = { model: AUDIOBOOK_QWEN_MODEL, voices: ["Kai", "Maia"], language: "Chinese",
  chunkCharacters: 600, emotion: "automatic", encoding: { format: "mp3", sampleRate: 24000, channels: 1, bitRate: 64000 } } as const;
export function settingsForQwen(_segment: AudiobookSegment, voice: AudiobookVoice) {
  return { model: AUDIOBOOK_QWEN_MODEL, input: { voice: audiobookQwenVoiceSchema.parse(voice), language_type: "Chinese" as const },
    chunkCharacters: 600 as const, encoding: qwenProfile.encoding } as const;
}
export type QwenUsage = { characters: number };
const fail = (message: string): never => { throw new AudiobookProviderError(message); };
export const qwenCharacters = (text: string) => Array.from(text).reduce((n, ch) => n + (/\p{Script=Han}/u.test(ch) ? 2 : 1), 0);

/** Internal requests retain every character; the original paragraph remains the cache/playback unit. */
export function qwenTextChunks(text: string) {
  const pieces = [...new Intl.Segmenter("zh", { granularity: "grapheme" }).segment(text)];
  const result: string[] = [];
  let start = 0;
  while (start < pieces.length) {
    let end = start, count = 0, sentence = start;
    while (end < pieces.length && count + qwenCharacters(pieces[end]!.segment) <= 600) {
      count += qwenCharacters(pieces[end]!.segment);
      if (/[。！？!?；;\n]/u.test(pieces[end]!.segment)) sentence = end + 1;
      end++;
    }
    if (end === start) fail("原文含有超过合成限制的组合字符");
    if (end < pieces.length && sentence > start) end = sentence;
    result.push(pieces.slice(start, end).map(p => p.segment).join(""));
    start = end;
  }
  return result;
}

async function bounded(response: Response, maximum: number) {
  if (!response.body) return fail("千问没有返回音频数据");
  const reader = response.body.getReader(), chunks: Buffer[] = [];
  let length = 0;
  try {
    while (true) {
      const next = await reader.read();
      if (next.done) break;
      length += next.value.length;
      if (length > maximum) fail("千问返回的数据超过上限");
      chunks.push(Buffer.from(next.value));
    }
  } finally { await reader.cancel(); }
  return Buffer.concat(chunks);
}

export function qwenPcm(wav: Buffer) {
  if (wav.length < 44 || wav.toString("ascii", 0, 4) !== "RIFF" || wav.toString("ascii", 8, 12) !== "WAVE") return fail("千问没有返回有效的 WAV 音频");
  const riffSize = wav.readUInt32LE(4);
  let validFormat = false;
  const data: Buffer[] = [];
  for (let at = 12; at + 8 <= wav.length;) {
    const kind = wav.toString("ascii", at, at + 4);
    const declaredSize = wav.readUInt32LE(at + 4);
    const from = at + 8;
    // DashScope can leave both lengths near INT32_MAX. Streamed WAV also uses UINT32_MAX for unknown data length.
    // Only consume bytes through EOF for a data chunk with a recognized placeholder and a valid PCM format.
    const signedSizePlaceholder = declaredSize >= 0x7fff_ff00 && declaredSize <= 0x7fff_ffff;
    const completeRiff = riffSize === wav.length - 8;
    const streamingRiff = riffSize === 0xffff_ffff || (riffSize >= 0x7fff_ff00 && riffSize <= 0x7fff_ffff);
    const sizeIsUnknown: boolean = kind === "data" && validFormat && (completeRiff || streamingRiff)
      && (declaredSize === 0xffff_ffff || signedSizePlaceholder);
    const size = sizeIsUnknown ? wav.length - from : declaredSize;
    if (from + size > wav.length) return fail("千问返回了不完整的音频");
    if (kind === "fmt ") {
      validFormat = size >= 16 && wav.readUInt16LE(from) === 1 && wav.readUInt16LE(from + 2) === 1
        && wav.readUInt32LE(from + 4) === 24000 && wav.readUInt16LE(from + 14) === 16;
    }
    if (kind === "data") data.push(wav.subarray(from, from + size));
    at = from + size + size % 2;
  }
  const pcm = Buffer.concat(data);
  if (!validFormat || !pcm.length || pcm.length % 2) return fail("千问音频编码与预期不符");
  return pcm;
}

async function encode(pcm: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const process = spawn("ffmpeg", ["-hide_banner", "-loglevel", "error", "-f", "s16le", "-ar", "24000", "-ac", "1", "-i", "pipe:0",
      "-codec:a", "libmp3lame", "-b:a", "64k", "-f", "mp3", "pipe:1"], { stdio: ["pipe", "pipe", "ignore"] });
    const chunks: Buffer[] = []; let size = 0;
    const timer = setTimeout(() => process.kill("SIGKILL"), 30_000);
    process.stdout.on("data", (chunk: Buffer) => { size += chunk.length; if (size > MAX_CLIP_BYTES) process.kill("SIGKILL"); else chunks.push(chunk); });
    process.stdin.on("error", () => { /* Exit status below reports a failed conversion. */ });
    process.on("error", () => { clearTimeout(timer); reject(new AudiobookProviderError("服务器无法转换千问音频")); });
    process.on("close", code => {
      clearTimeout(timer); const audio = Buffer.concat(chunks);
      if (code !== 0 || size > MAX_CLIP_BYTES || !looksLikeMp3(audio)) reject(new AudiobookProviderError("千问音频转换失败"));
      else resolve(audio);
    });
    process.stdin.end(pcm);
  });
}

const resultSchema = z.object({ output: z.object({ finish_reason: z.literal("stop").nullish(), audio: z.object({
  data: z.string().optional(), url: z.string().optional()
}) }), usage: z.object({ characters: z.number().int().nonnegative() }) });

export async function synthesizeQwen(segment: AudiobookSegment, voice: AudiobookVoice, apiKey: string | undefined, apiHost?: string): Promise<{ audio: Buffer; words: AudiobookWord[]; usage: QwenUsage }> {
  if (!apiKey) return fail("服务器尚未配置千问有声书凭证");
  if (!audiobookQwenVoiceSchema.safeParse(voice).success) return fail("千问仅使用已选定的 Kai 和 Maia 音色");
  const settings = settingsForQwen(segment, voice), pieces: Buffer[] = [];
  let characters = 0, bytes = 0;
  for (const text of qwenTextChunks(segment.text)) {
    const response = await fetch(`https://${apiHost ? qwenHostSchema.parse(apiHost) : serviceHost()}/api/v1/services/aigc/multimodal-generation/generation`, {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(120_000),
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: settings.model, input: { ...settings.input, text } })
    });
    if (!response.ok) { await response.body?.cancel(); return fail(`千问合成暂时不可用（HTTP ${response.status}），请联系管理员核对权限和额度`); }
    let raw: unknown;
    try { raw = JSON.parse((await bounded(response, 16 * 1024 * 1024)).toString("utf8")); }
    catch { return fail("千问没有返回有效的合成数据"); }
    const checked = resultSchema.safeParse(raw);
    if (!checked.success) return fail("千问没有返回完整音频");
    const { audio } = checked.data.output;
    let wav: Buffer;
    if (audio.data) {
      if (!/^[A-Za-z0-9+/]+={0,2}$/.test(audio.data)) return fail("千问音频格式无效");
      wav = Buffer.from(audio.data, "base64");
    } else {
      let url: URL;
      try { url = new URL(audio.url ?? ""); } catch { return fail("千问没有返回音频地址"); }
      if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.port
        || !/^dashscope-result(?:-[a-z0-9]+)?\.oss-(?:cn-beijing|ap-southeast-1)\.aliyuncs\.com$/.test(url.hostname)) return fail("千问返回了不受信任的音频地址");
      // DashScope can return an HTTP OSS link. Keep the signed path and query and fetch it over TLS.
      url.protocol = "https:";
      const download = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(60_000) });
      if (!download.ok) { await download.body?.cancel(); return fail("千问音频下载失败"); }
      wav = await bounded(download, 16 * 1024 * 1024);
    }
    const pcm = qwenPcm(wav); bytes += pcm.length;
    if (bytes > 32 * 1024 * 1024) return fail("千问段落音频超过上限");
    pieces.push(pcm); characters += checked.data.usage.characters;
  }
  if (!pieces.length) return fail("这一段没有可朗读的文字");
  return { audio: await encode(Buffer.concat(pieces)), words: [], usage: { characters } };
}
