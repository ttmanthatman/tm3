import { computed, onBeforeUnmount, ref, watch } from "vue";
import { audiobookBlocks, audiobookDigest, audiobookPosition, type AudiobookAvailability, type AudiobookClip, type AudiobookPosition } from "@shared/audiobook";
import { z } from "zod";
import { api, authHeaders } from "../../api";
import { getSharedExclusiveAudio } from "../audio/messageAudioPlayback";
import { createAudiobookGap, createAudiobookPrefetcher, normalizeAudiobookGap } from "./audiobookPlayback";

const resumeSchema = z.object({ position: audiobookPosition, time: z.number().nonnegative().max(3600), planDigest: audiobookDigest.optional() });
const participant = "audiobook";
const marker = "data-audiobook-playing";
const cachedMarker = "data-audiobook-cached";
type Prepared = { clip: AudiobookClip; blob: Blob };

async function textHash(text: string) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, "0")).join("");
}

export function useAudiobook(options: {
  book: () => { id: number; publicationRevision?: string | null } | null;
  account: () => number | undefined;
  active: () => boolean;
}) {
  const open = ref(false);
  const ready = ref(false);
  const picking = ref(false);
  const busy = ref(false);
  const playing = ref(false);
  const waiting = ref(false);
  const gapSeconds = ref(1);
  const error = ref("");
  const showCached = ref(false);
  const cacheError = ref("");
  const planDigest = ref<string | null>(null);
  const current = ref<AudiobookClip | null>(null);
  const saved = ref<z.infer<typeof resumeSchema> | null>(null);
  const time = ref(0);
  const duration = ref(0);
  let pending: AbortController | null = null;
  const player = new Audio();
  const coordinator = getSharedExclusiveAudio();
  const documents = new Map<Document, string>();
  const models = new WeakMap<Document, ReturnType<typeof paragraphs>>();
  let highlighted: Element | null = null;
  let sourceUrl = "";
  let lastSaved = 0;
  const ahead = createAudiobookPrefetcher(prepare);
  const gap = createAudiobookGap<AudiobookPosition>(position => { void load(position); }, (active, running) => {
    waiting.value = active;
    playing.value = running;
  });
  const cacheRequests = new Map<string, AbortController>();
  const key = computed(() => {
    const account = options.account();
    const revision = options.book()?.publicationRevision;
    return account && revision && audiobookDigest.safeParse(revision).success ? `liao:audiobook:${account}:${revision}` : "";
  });
  const endpoint = computed(() => `/api/books/${options.book()?.id}/audiobook`);

  function ensureStyle(doc: Document) {
    if (doc.querySelector("style[data-audiobook-style]")) return;
    const style = doc.createElement("style");
    style.setAttribute("data-audiobook-style", "");
    style.textContent = `[${marker}] { background-color: rgba(224, 162, 61, .22) !important; }
      body[data-audiobook-cache-visible] [${cachedMarker}], body[data-audiobook-cache-visible] [${cachedMarker}] * { color: #1768bb !important; }`;
    doc.head?.append(style);
  }

  async function refreshCacheSection(section: string) {
    if (!showCached.value || !options.active() || !planDigest.value) return;
    cacheRequests.get(section)?.abort();
    const controller = new AbortController();
    cacheRequests.set(section, controller);
    const identity = key.value;
    try {
      const result = await api<AudiobookAvailability>(`${endpoint.value}/availability?${new URLSearchParams({ section })}`, { signal: controller.signal });
      if (cacheRequests.get(section) !== controller || identity !== key.value || !showCached.value) return;
      if (result.planDigest !== planDigest.value) throw new Error("朗读文本已更新，请重新打开有声书");
      const available = new Map(result.blocks.filter(block => block.cachedParts > 0).map(block => [block.block, block]));
      for (const [doc, name] of documents) {
        if (name !== section || !doc.body) continue;
        for (const [index, block] of model(doc).entries()) {
          if (block.node.nodeType !== 1) continue;
          const target = block.node as Element;
          const entry = available.get(index);
          const matches = entry && entry.blockHash === await textHash(block.text);
          if (cacheRequests.get(section) !== controller || identity !== key.value || !showCached.value) return;
          target.toggleAttribute(cachedMarker, !!matches);
        }
      }
      cacheError.value = "";
    } catch (cause) {
      if (!controller.signal.aborted && identity === key.value) cacheError.value = cause instanceof Error ? cause.message : "无法读取已有音频标记";
    } finally {
      if (cacheRequests.get(section) === controller) cacheRequests.delete(section);
    }
  }

  function refreshCached() {
    for (const doc of documents.keys()) {
      ensureStyle(doc);
      doc.body?.toggleAttribute("data-audiobook-cache-visible", showCached.value);
    }
    if (showCached.value) for (const section of new Set(documents.values())) void refreshCacheSection(section);
    else {
      for (const controller of cacheRequests.values()) controller.abort();
      cacheRequests.clear();
      cacheError.value = "";
    }
  }

  function paragraphs(doc: Document) {
    return audiobookBlocks<Node>(doc.body, {
      tag: node => node.nodeType === 1 ? (node as Element).localName.toLowerCase() : "",
      text: node => node.nodeType === 3 ? node.nodeValue ?? "" : "",
      attr: (node, name) => (node as Element).getAttribute(name) ?? undefined,
      children: node => node.childNodes
    });
  }

  function model(doc: Document) {
    const entries = models.get(doc) ?? paragraphs(doc);
    models.set(doc, entries);
    return entries;
  }

  async function refreshHighlight() {
    highlighted?.removeAttribute(marker);
    highlighted = null;
    const clip = current.value;
    if (!clip) return;
    for (const [doc, section] of documents) {
      if (section !== clip.original.section || !doc.body) continue;
      const block = model(doc)[clip.original.block];
      if (!block || block.node.nodeType !== 1 || await textHash(block.text) !== clip.original.blockHash
        || current.value !== clip || !documents.has(doc)) continue;
      ensureStyle(doc);
      highlighted = block.node as Element;
      highlighted.setAttribute(marker, "");
      break;
    }
  }

  function bind(doc: Document, section: string) {
    for (const previous of documents.keys()) {
      if (previous !== doc && !previous.defaultView?.frameElement?.isConnected) documents.delete(previous);
    }
    documents.set(doc, section);
    ensureStyle(doc);
    doc.body?.toggleAttribute("data-audiobook-cache-visible", showCached.value);
    if (showCached.value) void refreshCacheSection(section);
    if (current.value?.original.section === section) void refreshHighlight();
  }

  function persist(position: AudiobookPosition, at: number, targetKey = key.value) {
    if (!targetKey || !Number.isFinite(at)) return;
    const next = { position: { section: position.section, block: position.block, part: position.part }, time: at,
      ...(planDigest.value ? { planDigest: planDigest.value } : {}) };
    localStorage.setItem(targetKey, JSON.stringify(next));
    if (targetKey === key.value) saved.value = next;
  }

  function save(targetKey = key.value) {
    if (current.value && player.readyState > 0) persist(current.value.original, player.currentTime, targetKey);
  }

  function clearMedia() {
    player.pause();
    player.removeAttribute("src");
    player.load();
    playing.value = false;
    if (sourceUrl) URL.revokeObjectURL(sourceUrl);
    sourceUrl = "";
    current.value = null;
    time.value = 0;
    duration.value = 0;
    void refreshHighlight();
  }

  function stop(targetKey = key.value) {
    save(targetKey);
    gap.clear();
    pending?.abort();
    pending = null;
    ahead.clear();
    for (const controller of cacheRequests.values()) controller.abort();
    cacheRequests.clear();
    busy.value = false;
    picking.value = false;
    ready.value = false;
    open.value = false;
    error.value = "";
    clearMedia();
    coordinator.deactivate(participant, { resumeSuspended: true });
  }

  function report(cause: unknown, fallback: string) {
    error.value = cause instanceof Error ? cause.message : fallback;
  }

  async function check() {
    if (!key.value || !options.active()) return;
    const controller = new AbortController();
    pending = controller;
    busy.value = true;
    error.value = "";
    try {
      const result = await api<{ ready: boolean; revision: string; planDigest: string | null }>(endpoint.value, { signal: controller.signal });
      if (pending !== controller) return;
      ready.value = result.ready && result.revision === options.book()?.publicationRevision;
      planDigest.value = result.planDigest;
      if (saved.value && saved.value.planDigest !== result.planDigest) {
        saved.value = { position: { ...saved.value.position, part: 0 }, time: 0, ...(result.planDigest ? { planDigest: result.planDigest } : {}) };
      }
      refreshCached();
      picking.value = false;
      if (!ready.value) error.value = "这本书还没有可用的有声书文本";
    } catch (cause) {
      if (pending === controller) report(cause, "无法读取有声书状态");
    } finally {
      if (pending === controller) {
        pending = null;
        busy.value = false;
      }
    }
  }

  function toggle() {
    if (open.value) {
      stop();
      return;
    }
    open.value = true;
    void check();
  }

  async function playCurrent() {
    if (!sourceUrl) return;
    const clip = current.value;
    coordinator.activate(participant);
    try {
      await player.play();
    } catch (cause) {
      if (current.value !== clip) return;
      coordinator.deactivate(participant, { resumeSuspended: true });
      if (cause instanceof DOMException && cause.name === "NotAllowedError") {
        error.value = "浏览器需要再次点按播放";
      } else if (!(cause instanceof DOMException && cause.name === "AbortError")) {
        error.value = "这一段音频无法播放";
      }
    }
  }

  async function prepare(position: AudiobookPosition, signal: AbortSignal, blockHash?: string): Promise<Prepared> {
    const base = endpoint.value;
    const clip = await api<AudiobookClip>(`${base}/segments`, {
      method: "POST", signal, body: JSON.stringify({ position, blockHash, planDigest: planDigest.value ?? undefined })
    });
    const response = await fetch(`${base}/clips/${clip.key}`, { headers: authHeaders(), signal });
    if (!response.ok) throw new Error("无法读取有声书音频");
    const blob = await response.blob();
    if (!signal.aborted && key.value && showCached.value) void refreshCacheSection(clip.original.section);
    return { clip, blob };
  }

  function prepareNext() {
    const clip = current.value;
    if (!clip || !playing.value || !options.active()) return;
    ahead.retain(clip.lookahead?.map(entry => entry.position) ?? (clip.next ? [clip.next] : []));
  }

  async function load(position: AudiobookPosition, at = 0, blockHash?: string) {
    if (!ready.value || !options.active()) return;
    save();
    gap.clear();
    const prepared = ahead.take(position);
    if (!prepared) ahead.clear();
    pending?.abort();
    const controller = new AbortController();
    pending = controller;
    busy.value = true;
    picking.value = false;
    error.value = "";
    clearMedia();
    coordinator.activate(participant);
    try {
      controller.signal.addEventListener("abort", () => prepared?.controller.abort(), { once: true });
      const result = prepared ? await prepared.result : { ok: true as const, value: await prepare(position, controller.signal, blockHash) };
      if (!result.ok) throw result.cause;
      const { clip, blob } = result.value;
      if (blockHash && clip.original.blockHash !== blockHash) throw new Error("当前原文位置与有声书版本不一致");
      if (pending !== controller) return;
      sourceUrl = URL.createObjectURL(blob);
      current.value = clip;
      persist(clip.original, at);
      const restore = () => {
        if (current.value !== clip) return;
        if (Number.isFinite(player.duration)) player.currentTime = Math.min(at, Math.max(0, player.duration - 0.1));
        persist(clip.original, player.currentTime);
      };
      player.addEventListener("loadedmetadata", restore, { once: true, signal: controller.signal });
      player.src = sourceUrl;
      void refreshHighlight();
      await playCurrent();
    } catch (cause) {
      if (pending !== controller) return;
      report(cause, "播放失败，请重试");
      picking.value = true;
      coordinator.deactivate(participant, { resumeSuspended: true });
    } finally {
      if (pending === controller) busy.value = false;
    }
  }

  function handleClick(doc: Document, event: MouseEvent) {
    const section = documents.get(doc);
    if (!picking.value || !section || !doc.body || !event.target) return false;
    const target = event.target as Node;
    const candidates = model(doc).map((block, index) => ({ ...block, index }))
      .filter(block => block.node !== doc.body && block.node.contains(target));
    const block = candidates.at(-1);
    if (!block) return false;
    const accountAndBook = key.value;
    void textHash(block.text).then(hash => {
      if (accountAndBook !== key.value || !picking.value) return;
      return load({ section, block: block.index, part: 0 }, 0, hash);
    }).catch(cause => report(cause, "无法校验这一段原文"));
    return true;
  }

  function resumeSaved() {
    if (!saved.value) return;
    void load(saved.value.position, saved.value.time);
  }

  function togglePlaying() {
    if (waiting.value) {
      if (playing.value) { gap.pause(); coordinator.deactivate(participant); }
      else { coordinator.activate(participant); gap.resume(); }
      return;
    }
    if (!sourceUrl) return;
    error.value = "";
    if (player.paused) void playCurrent();
    else {
      player.pause();
      save();
      coordinator.deactivate(participant);
    }
  }

  function seek(event: Event) {
    if (duration.value > 0) player.currentTime = Number((event.target as HTMLInputElement).value);
  }

  function changeGap(event: Event) {
    const input = event.target as HTMLInputElement;
    gapSeconds.value = normalizeAudiobookGap(input.valueAsNumber);
    input.value = gapSeconds.value.toFixed(1);
  }

  player.addEventListener("play", () => { playing.value = true; prepareNext(); });
  player.addEventListener("pause", () => { if (!waiting.value) playing.value = false; });
  player.addEventListener("durationchange", () => { duration.value = Number.isFinite(player.duration) ? player.duration : 0; });
  player.addEventListener("timeupdate", () => {
    time.value = player.currentTime;
    if (!player.ended && Date.now() - lastSaved >= 1000) {
      lastSaved = Date.now();
      save();
    }
  });
  player.addEventListener("seeked", () => { if (!player.ended) save(); });
  player.addEventListener("ended", () => {
    const finished = current.value;
    const next = finished?.next;
    clearMedia();
    if (next) {
      persist(next, 0);
      const sameParagraph = finished !== null && finished.original.section === next.section && finished.original.block === next.block;
      if (sameParagraph) void load(next);
      else gap.start(next, gapSeconds.value * 1000);
    } else {
      localStorage.removeItem(key.value);
      saved.value = null;
      picking.value = true;
      coordinator.deactivate(participant, { resumeSuspended: true });
    }
  });
  coordinator.register({
    id: participant, resumable: false,
    suspend() {
      if (waiting.value) { gap.pause(); return; }
      player.pause();
      save();
      if (busy.value) {
        pending?.abort();
        pending = null;
        busy.value = false;
        picking.value = ready.value;
      }
    },
    resume() { void playCurrent(); }
  });

  watch(key, (next, previous) => {
    stop(previous);
    saved.value = null;
    planDigest.value = null;
    if (!next) return;
    try {
      const stored = resumeSchema.safeParse(JSON.parse(localStorage.getItem(next) ?? "null"));
      if (stored.success) {
        saved.value = stored.data;
      }
    } catch { /* A damaged local resume entry does not prevent listening. */ }
  }, { immediate: true });
  watch(options.active, active => { if (!active) stop(); });
  watch(options.account, account => {
    const stored = account ? Number(localStorage.getItem(`liao:audiobook-gap:${account}`) ?? 1) : 1;
    gapSeconds.value = normalizeAudiobookGap(stored);
  }, { immediate: true });
  watch(gapSeconds, seconds => {
    const account = options.account();
    if (account) localStorage.setItem(`liao:audiobook-gap:${account}`, String(seconds));
  });
  watch(showCached, refreshCached);
  watch(() => options.book()?.id, () => { documents.clear(); if (open.value) stop(); });
  const onPageHide = () => save();
  window.addEventListener("pagehide", onPageHide);
  onBeforeUnmount(() => {
    stop();
    coordinator.unregister(participant);
    documents.clear();
    window.removeEventListener("pagehide", onPageHide);
  });

  return { open, ready, picking, busy, playing, waiting, gapSeconds, error, current, saved, time, duration, showCached, cacheError,
    enabled: computed(() => !!key.value), toggle, check, bind, handleClick, refreshCached, togglePlaying, resumeSaved, seek, changeGap };
}
