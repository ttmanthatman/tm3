import { randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { AUDIOBOOK_QWEN_MODEL, AUDIOBOOK_MIMO_MODEL, AUDIOBOOK_LEGACY_MODEL, AUDIOBOOK_DEFAULT_VOICE, AUDIOBOOK_PREFETCH_CHARACTERS, audiobookEmotionSchema, audiobookDigest, audiobookPosition, audiobookPositionKey, audiobookVoiceSchema, audiobookMimoVoiceSchema, audiobookQwenVoiceSchema, audiobookWordSchema, type AudiobookSynthesisStatus, type AudiobookClip, type AudiobookPosition, type AudiobookVoice, type AudiobookWord } from "../../shared/audiobook.js";
import { AudiobookProviderError, MAX_CLIP_BYTES } from "./doubao.js";
import { defaultTtsProfile, TTS_CLONE_MODEL, TTS_DESIGN_MODEL, type TtsProfile } from "../../shared/tts.js";
import { mimoCloneVoice, type TtsProvider } from "../../shared/ttsVoices.js";
import { isMimoVoice, modelForVoice, settingsForAudiobook, textForAudiobook, voiceForProfile, profileFingerprint, synthesizeForProfile } from "./provider.js";
import { AudiobookInputError, audiobookPlanSchema, digest, prepareAudiobook, readAudiobookSource, type AudiobookPlan, type AudiobookSegment } from "./source.js";

export const audiobookMetaSchema = z.strictObject({
  key: audiobookDigest,
  revision: audiobookDigest,
  model: z.enum([AUDIOBOOK_QWEN_MODEL, AUDIOBOOK_MIMO_MODEL, AUDIOBOOK_LEGACY_MODEL, TTS_DESIGN_MODEL, TTS_CLONE_MODEL]),
  voice: audiobookVoiceSchema,
  settingsDigest: audiobookDigest,
  settings: z.union([z.object({
    model_id: z.literal(AUDIOBOOK_LEGACY_MODEL),
    output_format: z.object({ format: z.literal("mp3"), sample_rate: z.literal(24000), bit_rate: z.literal(64000) }).strict(),
    enable_inline_tag: z.boolean(), text_normalization: z.literal(true), enable_subtitle: z.literal(true)
  }).strict(), z.object({ model: z.enum([AUDIOBOOK_MIMO_MODEL, TTS_DESIGN_MODEL]), stream: z.literal(false),
    audio: z.object({ format: z.literal("mp3"), voice: audiobookMimoVoiceSchema.optional() }).strict(),
    instruction: z.string().min(1).max(4000)
  }).strict(), z.strictObject({ model: z.literal(TTS_CLONE_MODEL), stream: z.literal(false),
    audio: z.strictObject({ format: z.literal("mp3") }), instruction: z.string().min(1).max(4000), referenceDigest: audiobookDigest
  }), z.object({ model: z.literal(AUDIOBOOK_QWEN_MODEL),
    input: z.object({ voice: audiobookQwenVoiceSchema, language_type: z.literal("Chinese") }).strict(),
    chunkCharacters: z.literal(600),
    encoding: z.object({ format: z.literal("mp3"), sampleRate: z.literal(24000), channels: z.literal(1), bitRate: z.literal(64000) }).strict()
  }).strict()]).optional(),
  timing: z.literal("paragraph").optional(),
  usage: z.union([z.object({ characters: z.number().int().nonnegative() }).strict(), z.object({ promptTokens: z.number().int().nonnegative(), completionTokens: z.number().int().nonnegative(), totalTokens: z.number().int().nonnegative() }).strict()]).optional(),
  emotion: audiobookEmotionSchema.optional(),
  position: audiobookPosition,
  blockHash: audiobookDigest,
  spans: z.array(z.strictObject({
    start: z.number().int().nonnegative(), end: z.number().int().positive(),
    textStart: z.number().int().nonnegative(), textEnd: z.number().int().positive()
  })).max(10000).optional(),
  start: z.number().int().nonnegative(),
  end: z.number().int().positive(),
  textDigest: audiobookDigest,
  audioDigest: audiobookDigest,
  bytes: z.number().int().positive().max(MAX_CLIP_BYTES),
  words: z.array(audiobookWordSchema).max(10000)
}).refine(meta => {
  if (meta.model === AUDIOBOOK_LEGACY_MODEL) return /^[A-Za-z0-9_-]{1,160}$/.test(meta.voice) && (!meta.settings || "model_id" in meta.settings);
  if (meta.timing !== "paragraph" || meta.words.length || !meta.settings) return false;
  if (meta.model === AUDIOBOOK_MIMO_MODEL) return isMimoVoice(meta.voice) && "audio" in meta.settings && meta.settings.model === meta.model && meta.settings.audio.voice === meta.voice;
  if (meta.model === TTS_DESIGN_MODEL) return /^design:[a-f0-9]{64}$/.test(meta.voice) && "audio" in meta.settings && meta.settings.model === meta.model && !meta.settings.audio.voice;
  if (meta.model === TTS_CLONE_MODEL) return "model" in meta.settings && meta.settings.model === TTS_CLONE_MODEL
    && mimoCloneVoice(meta.voice)?.referenceDigest === meta.settings.referenceDigest;
  return audiobookQwenVoiceSchema.safeParse(meta.voice).success && "input" in meta.settings && meta.settings.model === meta.model && meta.settings.input.voice === meta.voice;
}, "音频模型、音色或定位精度不匹配");
export type AudiobookMeta = z.infer<typeof audiobookMetaSchema>;
export type AudiobookEdition = { revision: string | null; fileName: string };
export const missing = (cause: unknown) => (cause as NodeJS.ErrnoException)?.code === "ENOENT";

export function audiobookIdentity(revision: string, segment: AudiobookSegment, voice: AudiobookVoice = segment.voice ?? AUDIOBOOK_DEFAULT_VOICE, savedSettings?: AudiobookMeta["settings"], model: string = modelForVoice(voice)) {
  const { position, start, end, blockHash } = segment;
  const legacy = model === AUDIOBOOK_LEGACY_MODEL;
  const textDigest = digest(textForAudiobook(segment, voice, model));
  const settingsDigest = digest(JSON.stringify(savedSettings ?? settingsForAudiobook(segment, voice, model)));
  const mapping = { ...(segment.spans ? { spans: segment.spans } : {}),
    ...(segment.emotion && segment.emotion !== "neutral" ? { emotion: segment.emotion } : {}) };
  const key = digest(JSON.stringify({ revision, position, start, end, blockHash, textDigest, settingsDigest, voice, ...mapping, ...(!legacy ? { model } : {}) }));
  return { key, revision, model, voice, settingsDigest, position, blockHash, start, end, textDigest, ...mapping };
}

export function indexAudiobook(revision: string, plan: AudiobookPlan, originalSegments: AudiobookSegment[], profile = defaultTtsProfile()) {
  const audioSettings = new Map<string, { model: string; settings: NonNullable<AudiobookMeta["settings"]> }>();
  const segments = originalSegments.map(segment => {
    const selected = voiceForProfile(segment, profile);
    audioSettings.set(audiobookPositionKey(segment.position), { model: selected.model,
      settings: settingsForAudiobook(segment, selected.voice, selected.model, selected.prompt) });
    return { ...segment, voice: selected.voice };
  });
  const positions = new Map(segments.map((segment, index) => [audiobookPositionKey(segment.position), index]));
  return { revision, plan, segments, positions, profile, audioSettings, planDigest: digest(JSON.stringify({ plan, profile: profileFingerprint(profile) })) };
}
export function identityForBook(book: ReturnType<typeof indexAudiobook>, segment: AudiobookSegment) {
  const selected = book.audioSettings.get(audiobookPositionKey(segment.position))!;
  return audiobookIdentity(book.revision, segment, segment.voice, selected.settings, selected.model);
}
export type IndexedAudiobook = ReturnType<typeof indexAudiobook>;

export function createAudiobookLibrary(booksDir: string, directory: string, synthesize: (segment: AudiobookSegment, voice: AudiobookVoice, apiKey: string | undefined, profile?: TtsProfile) => Promise<{ audio: Buffer; words: AudiobookWord[]; usage?: AudiobookMeta["usage"] }> = synthesizeForProfile,
  loadApiKey: (provider?: TtsProvider) => Promise<string | undefined> = async () => process.env.MIMO_API_KEY,
  loadProfile?: () => Promise<TtsProfile>) {
  const indexes = new Map<string, Promise<IndexedAudiobook>>();
  const inFlight = new Map<string, Promise<AudiobookMeta>>();
  const root = (revision: string) => path.join(directory, revision);
  const planPath = (revision: string) => path.join(root(revision), "plan.json");
  const clipPath = (revision: string, key: string) => path.join(root(revision), "clips", key);
  const configured = (profile: TtsProfile) => loadProfile ? profile.enabled : process.env.AUDIOBOOK_SYNTHESIS_ENABLED === "1";

  async function readSource(edition: AudiobookEdition) {
    if (!/^[a-f0-9-]{36}\.epub$/.test(edition.fileName)) throw new AudiobookInputError("无效的图书文件");
    const source = await readAudiobookSource(path.join(booksDir, edition.fileName));
    if (edition.revision && source.revision !== edition.revision) throw new AudiobookInputError("EPUB 文件版本校验失败");
    return source;
  }

  async function baseIndex(edition: AudiobookEdition): Promise<IndexedAudiobook | null> {
    if (!edition.revision) return null;
    const revision = audiobookDigest.parse(edition.revision);
    const existing = indexes.get(revision);
    if (existing) return existing;
    let raw: string;
    try {
      raw = await fs.readFile(planPath(revision), "utf8");
    } catch (cause) {
      if (missing(cause)) return null;
      throw cause;
    }
    const concurrent = indexes.get(revision);
    if (concurrent) return concurrent;
    const plan = audiobookPlanSchema.parse(JSON.parse(raw));
    const promise = readSource(edition).then(source => indexAudiobook(revision, plan, prepareAudiobook(source, plan)));
    indexes.set(revision, promise);
    if (indexes.size > 3) indexes.delete(indexes.keys().next().value!);
    void promise.catch(() => { if (indexes.get(revision) === promise) indexes.delete(revision); });
    return promise;
  }

  async function index(edition: AudiobookEdition): Promise<IndexedAudiobook | null> {
    const base = await baseIndex(edition);
    if (!base) return null;
    return loadProfile ? indexAudiobook(base.revision, base.plan, base.segments, await loadProfile()) : base;
  }

  async function hasPlan(revision: string | null) {
    if (!revision || !audiobookDigest.safeParse(revision).success) return false;
    try {
      return (await fs.stat(planPath(revision))).isFile();
    } catch (cause) {
      if (missing(cause)) return false;
      throw cause;
    }
  }

  async function writePlan(book: IndexedAudiobook) {
    await fs.mkdir(root(book.revision), { recursive: true });
    const temporary = path.join(root(book.revision), `.${randomUUID()}.json`);
    try {
      await fs.writeFile(temporary, JSON.stringify(book.plan), { flag: "wx" });
      await fs.rename(temporary, planPath(book.revision));
    } finally {
      await fs.rm(temporary, { force: true });
    }
    indexes.delete(book.revision);
  }

  async function readClip(revision: string, key: string) {
    const folder = clipPath(revision, key);
    try {
      const meta = audiobookMetaSchema.parse(JSON.parse(await fs.readFile(path.join(folder, "clip.json"), "utf8")));
      const audioPath = path.join(folder, "clip.mp3");
      if (meta.key !== key || meta.revision !== revision || (await fs.stat(audioPath)).size !== meta.bytes) {
        throw new Error("Audiobook clip metadata is inconsistent");
      }
      return { meta, audioPath };
    } catch (cause) {
      if (missing(cause)) return null;
      throw cause;
    }
  }

  async function stageClip(folder: string, meta: AudiobookMeta, audio: Buffer) {
    await fs.mkdir(folder);
    await fs.writeFile(path.join(folder, "clip.mp3"), audio);
    await fs.writeFile(path.join(folder, "clip.json"), JSON.stringify(meta));
  }

  async function publishClip(folder: string, meta: AudiobookMeta) {
    const target = clipPath(meta.revision, meta.key);
    await fs.mkdir(path.dirname(target), { recursive: true });
    try {
      await fs.rename(folder, target);
    } catch (cause) {
      const code = (cause as NodeJS.ErrnoException)?.code;
      if (code !== "EEXIST" && code !== "ENOTEMPTY") throw cause;
      if (!await readClip(meta.revision, meta.key)) throw cause;
    }
  }

  async function getClip(book: IndexedAudiobook, position: AudiobookPosition, blockHash?: string, checkSynthesis?: () => Promise<void>): Promise<AudiobookClip | null> {
    const current = book.positions.get(audiobookPositionKey(position));
    if (current === undefined) return null;
    const segment = book.segments[current]!;
    const voice = segment.voice ?? AUDIOBOOK_DEFAULT_VOICE;
    if (blockHash && segment.blockHash !== blockHash) throw new AudiobookInputError("当前原文位置与有声书版本不一致");
    const identity = identityForBook(book, segment);
    let meta = (await readClip(book.revision, identity.key))?.meta;
    if (!meta) {
      await checkSynthesis?.();
      if (!configured(book.profile)) throw new AudiobookProviderError("此段还没有音频，语音合成总开关已关闭");
      let task = inFlight.get(identity.key);
      if (!task) {
        if (inFlight.size >= 4) throw new AudiobookProviderError("当前合成请求较多，请稍后再试");
        task = (async () => {
          await fs.mkdir(root(book.revision), { recursive: true });
          const { audio, words, usage } = await synthesize(segment, voice, await loadApiKey(book.profile.provider), book.profile);
          const entry = audiobookMetaSchema.parse({ ...identity, audioDigest: digest(audio), bytes: audio.length,
            settings: book.audioSettings.get(audiobookPositionKey(segment.position))!.settings, timing: "paragraph", words, ...(usage ? { usage } : {}) });
          const folder = path.join(root(book.revision), `.${randomUUID()}`);
          try {
            await stageClip(folder, entry, audio);
            await publishClip(folder, entry);
          } finally {
            await fs.rm(folder, { recursive: true, force: true });
          }
          return (await readClip(book.revision, identity.key))!.meta;
        })().finally(() => { inFlight.delete(identity.key); });
        inFlight.set(identity.key, task);
      }
      meta = await task;
    }
    const lookahead: NonNullable<AudiobookClip["lookahead"]> = [];
    let characters = 0;
    for (let at = current + 1; at < book.segments.length && characters < AUDIOBOOK_PREFETCH_CHARACTERS; at++) {
      const following = book.segments[at]!;
      const length = Array.from(following.text).length;
      lookahead.push({ position: following.position, characters: length });
      characters += length;
    }
    return { key: meta.key, original: { ...meta.position, start: meta.start, end: meta.end, blockHash: meta.blockHash },
      words: meta.words, ...(meta.timing ? { timing: meta.timing } : {}), next: book.segments[current + 1]?.position ?? null, lookahead, planDigest: book.planDigest };
  }

  async function availability(book: IndexedAudiobook, section: string) {
    let files: string[];
    try { files = await fs.readdir(path.join(root(book.revision), "clips")); }
    catch (cause) { if (!missing(cause)) throw cause; files = []; }
    const keys = new Set(files);
    const blocks = new Map<number, { block: number; blockHash: string; cachedParts: number; totalParts: number }>();
    for (const segment of book.segments) {
      if (segment.position.section !== section) continue;
      const block = blocks.get(segment.position.block) ?? { block: segment.position.block, blockHash: segment.blockHash, cachedParts: 0, totalParts: 0 };
      block.totalParts++;
      const key = identityForBook(book, segment).key;
      if (keys.has(key) && await readClip(book.revision, key)) block.cachedParts++;
      blocks.set(block.block, block);
    }
    return { planDigest: book.planDigest, blocks: [...blocks.values()] };
  }

  async function synthesisStatus(): Promise<AudiobookSynthesisStatus> {
    const profile = loadProfile ? await loadProfile() : defaultTtsProfile();
    if (!configured(profile)) return "disabled";
    return await loadApiKey(profile.provider) ? "enabled" : "missing-key";
  }

  return { directory, root, readSource, index, hasPlan, writePlan, readClip, stageClip, publishClip, getClip, availability, synthesisStatus };
}
export type AudiobookLibrary = ReturnType<typeof createAudiobookLibrary>;
