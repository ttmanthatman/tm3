import { randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { bindAudiobookImport } from "./bundle.js";
import { identityForBook, type AudiobookEdition, type AudiobookLibrary, type AudiobookMeta, type IndexedAudiobook } from "./library.js";
import { AudiobookInputError, digest } from "./source.js";
import { AUDIOBOOK_VOICES } from "../../shared/audiobook.js";
import { mimoCloneVoice } from "../../shared/ttsVoices.js";

const voiceLabel = (id: string) => mimoCloneVoice(id)?.name ?? AUDIOBOOK_VOICES[id as keyof typeof AUDIOBOOK_VOICES] ?? id;

const PREVIEW_LIFETIME = 30 * 60 * 1000;
type PendingImport = {
  accountId: number; bookId: number; fileName: string; expiresAt: number;
  directory: string; book: IndexedAudiobook; clips: AudiobookMeta[];
  previousPlan: string | null; result?: { clips: number; segments: number };
};

export async function audiobookSummary(library: AudiobookLibrary, book: IndexedAudiobook | null) {
  if (!book) return { segments: 0, characters: 0, cachedClips: 0, voices: [] as string[], sections: 0 };
  let cachedClips = 0;
  const cachedVoices = new Set<string>();
  let names: string[];
  try { names = await fs.readdir(path.join(library.root(book.revision), "clips")); }
  catch (cause) {
    if ((cause as NodeJS.ErrnoException).code !== "ENOENT") throw cause;
    names = [];
  }
  const keys = new Set(names);
  for (const segment of book.segments) {
      const identity = identityForBook(book, segment);
      const key = identity.key;
      if (keys.has(key) && await library.readClip(book.revision, key)) {
        cachedClips++;
        cachedVoices.add(voiceLabel(identity.voice));
      }
  }
  return { segments: book.segments.length, characters: book.segments.reduce((sum, segment) => sum + segment.text.length, 0),
    cachedClips, voices: [...cachedVoices], sections: new Set(book.segments.map(segment => segment.position.section)).size };
}

export function createAudiobookImports(library: AudiobookLibrary) {
  const pending = new Map<string, PendingImport>();
  const committing = new Set<string>();
  const bindingRevisions = new Set<string>();
  const planHash = (book: IndexedAudiobook | null) => book ? digest(JSON.stringify(book.plan)) : null;

  async function expire() {
    for (const [token, job] of pending) {
      if (job.expiresAt > Date.now() || committing.has(token)) continue;
      await fs.rm(job.directory, { force: true, recursive: true });
      pending.delete(token);
    }
  }

  async function preview(accountId: number, bookId: number, edition: AudiobookEdition, staging: string,
    staged: { book: IndexedAudiobook; clips: AudiobookMeta[] }) {
    await expire();
    if (pending.size >= 8) throw new AudiobookInputError("待确认的导入较多，请先确认或取消已有导入");
    const current = await library.index({ ...edition, revision: staged.book.revision });
    const token = randomUUID();
    pending.set(token, { accountId, bookId, fileName: edition.fileName, directory: staging,
      ...staged, previousPlan: planHash(current), expiresAt: Date.now() + PREVIEW_LIFETIME });
    return { token, revision: staged.book.revision,
      segments: staged.book.segments.length, characters: staged.book.segments.reduce((sum, segment) => sum + segment.text.length, 0),
      sections: new Set(staged.book.segments.map(segment => segment.position.section)).size,
      clips: staged.clips.length,
      voices: [...new Set(staged.clips.map(clip => voiceLabel(clip.voice)))],
      replacing: !!current && planHash(current) !== planHash(staged.book) };
  }

  function resolve(token: string, accountId: number, bookId: number) {
    const job = pending.get(token);
    if (!job || job.accountId !== accountId || job.bookId !== bookId || job.expiresAt <= Date.now()) {
      throw new AudiobookInputError("导入预览已失效，请重新选择文件");
    }
    if (committing.has(token)) throw new AudiobookInputError("这份有声书正在绑定，请稍后再试");
    return job;
  }

  async function bind(token: string, accountId: number, bookId: number, edition: AudiobookEdition) {
    const job = resolve(token, accountId, bookId);
    if (job.fileName !== edition.fileName || (edition.revision && job.book.revision !== edition.revision)) {
      throw new AudiobookInputError("图书版本已改变，请重新上传预览");
    }
    if (bindingRevisions.has(job.book.revision)) throw new AudiobookInputError("这本书正在绑定，请稍后再试");
    committing.add(token);
    bindingRevisions.add(job.book.revision);
    try {
      const source = await library.readSource(edition);
      if (source.revision !== job.book.revision) throw new AudiobookInputError("图书文件已改变，请重新上传预览");
      if (job.result) return { ...job.result, revision: job.book.revision };
      const current = await library.index({ ...edition, revision: source.revision });
      if (planHash(current) !== job.previousPlan) throw new AudiobookInputError("有声书绑定已被更新，请重新上传预览");
      job.result = await bindAudiobookImport(library, job, job.directory);
      await fs.rm(job.directory, { recursive: true, force: true });
      return { ...job.result, revision: job.book.revision };
    } finally {
      committing.delete(token);
      bindingRevisions.delete(job.book.revision);
    }
  }

  async function cancel(token: string, accountId: number, bookId: number) {
    const job = resolve(token, accountId, bookId);
    await fs.rm(job.directory, { recursive: true, force: true });
    pending.delete(token);
  }

  async function close() {
    await Promise.all([...pending.values()].map(job => fs.rm(job.directory, { recursive: true, force: true })));
    pending.clear();
  }
  return { preview, bind, cancel, expire, close };
}
