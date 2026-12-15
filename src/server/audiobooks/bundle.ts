import { openAsBlob, promises as fs } from "node:fs";
import path from "node:path";
import { PassThrough, Writable } from "node:stream";
import { BlobReader, TextReader, TextWriter, Uint8ArrayWriter, ZipReader, ZipWriter } from "@zip.js/zip.js";
import { audiobookPositionKey } from "../../shared/audiobook.js";
import { MAX_CLIP_BYTES, looksLikeMp3 } from "./doubao.js";
import { audiobookIdentity, audiobookMetaSchema, indexAudiobook, missing, type AudiobookEdition, type AudiobookLibrary, type AudiobookMeta, type IndexedAudiobook } from "./library.js";
import { AudiobookInputError, MAX_PLAN_BYTES, audiobookPlanSchema, digest, prepareAudiobook } from "./source.js";

export const MAX_BUNDLE_BYTES = 1024 * 1024 * 1024;
const MAX_ENTRIES = 40001;
const MAX_META_BYTES = 2 * 1024 * 1024;
const entryPattern = /^clips\/([a-f0-9]{64})\.(json|mp3)$/;

export async function readAudiobookPlan(library: AudiobookLibrary, edition: AudiobookEdition, raw: string) {
  const parsed = audiobookPlanSchema.safeParse(JSON.parse(raw));
  if (!parsed.success) throw new AudiobookInputError("有声书预处理文件格式无效");
  const source = await library.readSource(edition);
  return indexAudiobook(source.revision, parsed.data, prepareAudiobook(source, parsed.data));
}

export function exportAudiobook(library: AudiobookLibrary, book: IndexedAudiobook) {
  const output = new PassThrough();
  const writer = new ZipWriter(Writable.toWeb(output), { level: 0, useWebWorkers: false });
  void (async () => {
    await writer.add("plan.json", new TextReader(JSON.stringify(book.plan)));
    let cached: string[];
    try {
      cached = await fs.readdir(path.join(library.root(book.revision), "clips"));
    } catch (cause) {
      if (!missing(cause)) throw cause;
      cached = [];
    }
    for (const key of cached) {
      if (!/^[a-f0-9]{64}$/.test(key) || output.destroyed) continue;
      const clip = await library.readClip(book.revision, key);
      if (!clip) continue;
      const at = book.positions.get(audiobookPositionKey(clip.meta.position));
      const segment = at === undefined ? undefined : book.segments[at];
      if (!segment) continue;
      const expected = audiobookIdentity(book.revision, segment, clip.meta.voice, clip.meta.settings, clip.meta.model);
      if (expected.key !== key) continue;
      await writer.add(`clips/${key}.json`, new TextReader(JSON.stringify(clip.meta)));
      await writer.add(`clips/${key}.mp3`, new BlobReader(await openAsBlob(clip.audioPath)));
    }
    await writer.close();
  })().catch(cause => output.destroy(cause instanceof Error ? cause : new Error("Audiobook export failed")));
  return output;
}

export async function stageAudiobookBundle(library: AudiobookLibrary, edition: AudiobookEdition, filename: string, staging: string) {
  const reader = new ZipReader(new BlobReader(await openAsBlob(filename)), { useWebWorkers: false });
  try {
    type Entry = Awaited<ReturnType<typeof reader.getEntries>>[number];
    const files = new Map<string, Exclude<Entry, { directory: true }>>();
    let expandedBytes = 0;
    let clipDirectory = false;
    for await (const entry of reader.getEntriesGenerator()) {
      const name = entry.filename;
      if (name === "clips/" && entry.directory && !entry.encrypted && !clipDirectory) {
        clipDirectory = true;
        continue;
      }
      if (entry.directory || entry.encrypted || files.has(name) || (name !== "plan.json" && !entryPattern.test(name))) {
        throw new AudiobookInputError("有声书压缩包含有非法、加密或重复条目");
      }
      const limit = name === "plan.json" ? MAX_PLAN_BYTES : name.endsWith(".mp3") ? MAX_CLIP_BYTES : MAX_META_BYTES;
      expandedBytes += entry.uncompressedSize;
      if (entry.uncompressedSize > limit || expandedBytes > MAX_BUNDLE_BYTES || files.size >= MAX_ENTRIES) {
        throw new AudiobookInputError("有声书压缩包超过大小或条目上限");
      }
      files.set(name, entry);
    }
    const plan = files.get("plan.json");
    if (!plan) throw new AudiobookInputError("压缩包缺少有声书预处理文件");
    const book = await readAudiobookPlan(library, edition, await plan.getData(new TextWriter(), { checkSignature: true }));
    const clips: AudiobookMeta[] = [];
    for (const [name, entry] of files) {
      if (name === "plan.json") continue;
      const [, key, kind] = entryPattern.exec(name)!;
      const media = files.get(`clips/${key}.mp3`);
      if (!media || !files.has(`clips/${key}.json`)) throw new AudiobookInputError("压缩包中有音频或位置记录缺失");
      if (kind !== "json") continue;
      const checked = audiobookMetaSchema.safeParse(JSON.parse(await entry.getData(new TextWriter(), { checkSignature: true })));
      if (!checked.success) throw new AudiobookInputError("音频位置记录格式无效");
      const meta = checked.data;
      const index = book.positions.get(audiobookPositionKey(meta.position));
      const segment = index === undefined ? undefined : book.segments[index];
      if (!segment) throw new AudiobookInputError("音频位置不在当前 EPUB 中");
      const expected = audiobookIdentity(book.revision, segment, meta.voice, meta.settings, meta.model);
      if (meta.key !== key || meta.key !== expected.key || meta.revision !== expected.revision
        || meta.model !== expected.model
        || meta.start !== expected.start || meta.end !== expected.end || meta.blockHash !== expected.blockHash
        || meta.textDigest !== expected.textDigest || meta.settingsDigest !== expected.settingsDigest
        || meta.emotion !== expected.emotion
        || JSON.stringify(meta.spans) !== JSON.stringify(expected.spans)
        || (meta.settings && digest(JSON.stringify(meta.settings)) !== expected.settingsDigest)) {
        throw new AudiobookInputError("音频标识与 EPUB 原文、音色或合成参数不匹配");
      }
      const sourceText = (start: number, end: number) => {
        if (!segment.spans) return segment.text.slice(start - segment.start, end - segment.start);
        const span = segment.spans.find(entry => entry.start <= start && entry.end >= end);
        return span ? segment.text.slice(span.textStart + start - span.start, span.textStart + end - span.start) : null;
      };
      if (meta.words.some(({ source, word }, i) => (i > 0 && meta.words[i - 1]!.startTime > meta.words[i]!.startTime)
        || (source && (source.start < segment.start || source.end > segment.end
          || sourceText(source.start, source.end) !== word)))) {
        throw new AudiobookInputError("音频时间戳与原文范围不匹配");
      }
      const audio = Buffer.from(await media.getData(new Uint8ArrayWriter(), { checkSignature: true }));
      if (audio.length !== meta.bytes || digest(audio) !== meta.audioDigest || !looksLikeMp3(audio)) {
        throw new AudiobookInputError("压缩包中的音频未通过校验");
      }
      await library.stageClip(path.join(staging, meta.key), meta, audio);
      clips.push(meta);
    }
    return { book, clips };
  } finally {
    await reader.close();
  }
}

export async function bindAudiobookImport(library: AudiobookLibrary, staged: { book: IndexedAudiobook; clips: AudiobookMeta[] }, staging: string) {
  for (const meta of staged.clips) {
    // A partially completed merge is safe to retry after a filesystem failure.
    if (!await library.readClip(meta.revision, meta.key)) await library.publishClip(path.join(staging, meta.key), meta);
  }
  await library.writePlan(staged.book);
  return { clips: staged.clips.length, segments: staged.book.segments.length };
}

export async function importAudiobook(library: AudiobookLibrary, edition: AudiobookEdition, filename: string, staging: string) {
  const staged = await stageAudiobookBundle(library, edition, filename, staging);
  const current = await library.index(edition);
  if (current && JSON.stringify(current.plan) !== JSON.stringify(staged.book.plan)) {
    throw new AudiobookInputError("当前图书有不同的预处理版本，请先预览并确认替换");
  }
  return bindAudiobookImport(library, staged, staging);
}
