import assert from "node:assert/strict";
import test from "node:test";
import { computed, ref, watch } from "vue";
import { createExclusiveAudio } from "../audio/exclusiveAudio.js";
import { useBibleAudioPlayer } from "../bible/useBibleAudioPlayer.js";
import type { BookNarration } from "../../../shared/bookNarration.js";
import type { MusicPlaybackStateDTO, MusicPlaylistDTO, MusicTrackDTO } from "../../../shared/types.js";
import { useMusicPlayer, type MusicPlayerRuntime } from "./useMusicPlayer.js";

class FakeAudio extends EventTarget {
  preload = "";
  currentTime = 0;
  duration = 120;
  paused = true;
  seeking = false;
  readyState = 2;
  ended = false;
  volume = 1;
  dataset: Record<string, string> = {};
  src = "";
  playCalls = 0;
  loadCalls = 0;
  error: { code: number } | null = null;

  async play() {
    this.playCalls += 1;
    this.paused = false;
    this.dispatchEvent(new Event("play"));
  }

  pause() {
    const wasPlaying = !this.paused;
    this.paused = true;
    if (wasPlaying) this.dispatchEvent(new Event("pause"));
  }

  load() { this.loadCalls++; this.error = null; }

  removeAttribute(name: string) {
    if (name === "src") this.src = "";
  }
}

function track(id: number, favorited = false): MusicTrackDTO {
  return {
    id,
    canManage: true,
    title: `Track ${id}`,
    uploadedByName: null,
    fileName: `${id}.mp3`,
    fileSize: 1_000,
    createdAt: "2026-01-01T00:00:00.000Z",
    heat: 0,
    manualOrder: id,
    favorited,
    scores: [],
    lyrics: null,
    background: null,
    lyricsText: null
  };
}

function playbackState(
  trackId: number | null,
  playbackMode: MusicPlaybackStateDTO["playbackMode"] = "shuffle"
): MusicPlaybackStateDTO {
  return {
    sourceKind: "library",
    playlistId: null,
    trackId,
    progressMs: 0,
    playbackMode,
    updatedAt: "2026-01-01T00:00:00.000Z"
  };
}

function createHarness(input?: {
  onTrackEnded?: () => boolean | void;
  tracks?: MusicTrackDTO[];
  narrations?: BookNarration[];
  playlists?: MusicPlaylistDTO[];
  random?: number;
  playbackState?: MusicPlaybackStateDTO | null;
  request?: <T>(path: string, options?: RequestInit) => Promise<T>;
}) {
  const exclusiveAudio = createExclusiveAudio();
  const tracks = ref(input?.tracks || [track(1), track(2), track(3)]);
  const narrations = ref(input?.narrations || []);
  const playlists = ref(input?.playlists || []);
  const selectedSourceKind = ref<"library" | "favorites" | "playlist">("library");
  const selectedPlaylistId = ref<number | null>(null);
  const scoreOpen = ref(false);
  const audio = new FakeAudio();
  const storageValues = new Map<string, string>();
  const intervals = new Map<number, () => void>();
  const timeouts = new Map<number, () => void>();
  const frames = new Map<number, FrameRequestCallback>();
  const pageHideListeners = new Set<() => void>();
  const visibilityListeners = new Set<() => void>();
  const mediaHandlers = new Map<string, (() => void) | null>();
  const requests: Array<{ path: string; options?: RequestInit }> = [];
  const listeningChanges: Array<number | null> = [];
  let now = 0;
  let nextTimer = 1;
  let visible = true;

  const request = input?.request || (async <T>(path: string, options?: RequestInit) => {
    requests.push({ path, options });
    if (path === "/api/music/playback-state" && !options) {
      return { state: input?.playbackState ?? null } as T;
    }
    if (path === "/api/music/playback-state") {
      const state = JSON.parse(String(options?.body || "{}")) as MusicPlaybackStateDTO;
      return { accepted: true, state } as T;
    }
    return {} as T;
  });

  const runtime: MusicPlayerRuntime = {
    createAudio: () => audio as unknown as HTMLAudioElement,
    storage: {
      getItem: (key) => storageValues.get(key) || null,
      setItem: (key, value) => storageValues.set(key, value)
    },
    now: () => now,
    random: () => input?.random ?? 0,
    randomUUID: () => "playback-id",
    setInterval: (handler) => {
      const id = nextTimer++;
      intervals.set(id, handler);
      return id;
    },
    clearInterval: (id) => intervals.delete(id),
    setTimeout: (handler) => {
      const id = nextTimer++;
      timeouts.set(id, handler);
      return id;
    },
    clearTimeout: (id) => timeouts.delete(id),
    requestAnimationFrame: (handler) => {
      const id = nextTimer++;
      frames.set(id, handler);
      return id;
    },
    cancelAnimationFrame: (id) => frames.delete(id),
    mediaSession: {
      playbackState: "none",
      metadata: null,
      setActionHandler(action, handler) {
        mediaHandlers.set(action, handler);
      }
    },
    createMediaMetadata: (metadata) => metadata as MediaMetadata,
    listenPageHide: (handler) => {
      pageHideListeners.add(handler);
      return () => pageHideListeners.delete(handler);
    },
    listenVisibilityChange: (handler) => {
      visibilityListeners.add(handler);
      return () => visibilityListeners.delete(handler);
    },
    documentVisible: () => visible
  };

  const player = useMusicPlayer({
    tracks,
    libraryTracks: computed(() => tracks.value),
    favoriteTracks: computed(() => tracks.value.filter((item) => item.favorited)),
    narrations,
    playlists,
    selectedSourceKind,
    selectedPlaylistId,
    scoreOpen,
    request,
    runtime,
    exclusiveAudio,
    onTrackEnded: input?.onTrackEnded,
    streamUrl: (item) => `/stream/${item.id}`,
    primeTrackCache: async () => undefined,
    onListeningChanged: () => {
      listeningChanges.push(player.state.playing.value ? player.state.currentTrack.value?.id || null : null);
    }
  });

  return {
    player,
    exclusiveAudio,
    runtime,
    tracks,
    narrations,
    audio,
    storageValues,
    intervals,
    timeouts,
    frames,
    pageHideListeners,
    visibilityListeners,
    mediaHandlers,
    requests,
    listeningChanges,
    setNow(value: number) {
      now = value;
    },
    setVisible(value: boolean) {
      visible = value;
    }
  };
}

async function activate(harness: ReturnType<typeof createHarness>, accountId = 1) {
  harness.player.controls.mount();
  await harness.player.controls.activateAccount(accountId);
}

test("book narration keeps its own queue and restores the previous hymn", async () => {
  const books = [{ bookId: 10, title: "第一本", author: "" }, { bookId: 20, title: "第二本", author: "" }];
  const h = createHarness({ narrations: books });
  await activate(h);
  const { state, controls } = h.player;
  const storage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: h.runtime.storage });
  try {
    controls.selectTrack(h.tracks.value[1]);
    h.audio.currentTime = 14;
    controls.playRandomNarration();
    assert.equal(state.currentNarration.value?.bookId, 10);
    assert.equal(state.currentTrackId.value, null);
    assert.equal(state.canShiftNarration.value, true);

    await controls.shiftTrack(-1);
    assert.equal(state.currentNarration.value?.bookId, 20);
    controls.playRandomNarration();
    assert.equal(state.currentNarration.value?.bookId, 10);
    h.narrations.value = [books[0]];
    assert.equal(state.canShiftNarration.value, false);
    await controls.shiftTrack(1);
    assert.equal(state.currentNarration.value?.bookId, 10);

    controls.playHymns();
    assert.equal(state.currentNarration.value, null);
    assert.equal(state.currentTrackId.value, 2);
    assert.equal(h.audio.src, "/stream/2");
    h.audio.currentTime = 0;
    h.audio.dispatchEvent(new Event("loadedmetadata"));
    assert.equal(h.audio.currentTime, 14);
  } finally {
    controls.dispose();
    if (storage) Object.defineProperty(globalThis, "localStorage", storage);
    else Reflect.deleteProperty(globalThis, "localStorage");
  }
});

test("network errors reload the same track at the interrupted progress with bounded retries", async () => {
  const h = createHarness();
  await activate(h);
  h.player.controls.selectTrack(h.tracks.value[0]);
  await Promise.resolve();
  h.audio.currentTime = 42;
  const loads = h.audio.loadCalls;
  for (let i = 0; i < 2; i++) {
    h.audio.error = { code: 2 };
    h.audio.dispatchEvent(new Event("error"));
    assert.equal(h.player.state.loading.value, true);
    const [id, retry] = [...h.timeouts][0];
    h.timeouts.delete(id);
    retry();
    h.audio.dispatchEvent(new Event("loadedmetadata"));
    await Promise.resolve();
    assert.equal(h.audio.currentTime, 42);
    assert.equal(h.audio.src, "/stream/1");
  }
  h.audio.error = { code: 2 };
  h.audio.dispatchEvent(new Event("error"));
  assert.equal(h.timeouts.size, 0);
  assert.equal(h.audio.loadCalls, loads + 2);
  assert.equal(h.player.state.playing.value, false);
  assert.match(h.player.state.error.value, /中断/);
  h.player.controls.dispose();
});

test("stalls recover only while playback remains intended; pause, switches and dispose cancel", async () => {
  const h = createHarness();
  await activate(h);
  h.player.controls.selectTrack(h.tracks.value[0]);
  await Promise.resolve();
  h.audio.dispatchEvent(new Event("stalled"));
  assert.equal(h.timeouts.size, 1);
  const staleRetry = [...h.timeouts.values()][0];
  h.player.controls.pause(true);
  assert.equal(h.timeouts.size, 0);
  staleRetry();
  assert.equal(h.audio.playCalls, 1);
  await h.player.controls.play();
  h.audio.dispatchEvent(new Event("waiting"));
  h.player.controls.selectTrack(h.tracks.value[1]);
  assert.equal(h.timeouts.size, 0);
  await Promise.resolve();
  h.audio.dispatchEvent(new Event("stalled"));
  h.player.controls.dispose();
  assert.equal(h.timeouts.size, 0);
});

test("decode failures are explained without retrying damaged or unsupported media", async () => {
  const h = createHarness();
  await activate(h);
  h.player.controls.selectTrack(h.tracks.value[0]);
  await Promise.resolve();
  h.audio.error = { code: 3 };
  h.audio.dispatchEvent(new Event("error"));
  assert.equal(h.timeouts.size, 0);
  assert.match(h.player.state.error.value, /解码/);
  h.player.controls.dispose();
});

test("an old play promise cannot pause a newer track or replace its playback state", async () => {
  const h = createHarness();
  await activate(h);
  let rejectOld: (error: Error) => void = () => {};
  h.audio.play = () => new Promise<void>((_resolve, reject) => { rejectOld = reject; });
  h.player.controls.selectTrack(h.tracks.value[0]);
  h.audio.play = FakeAudio.prototype.play;
  h.player.controls.selectTrack(h.tracks.value[1]);
  await Promise.resolve();
  rejectOld(new Error("aborted old source"));
  await Promise.resolve();
  assert.equal(h.player.state.playing.value, true);
  assert.equal(h.player.state.error.value, "");
  assert.equal(h.audio.paused, false);
  h.player.controls.dispose();
});

test("switching playback source swaps the queue and updates the source name", async () => {
  const playlist: MusicPlaylistDTO = {
    id: 9,
    name: "晨间赞美",
    ownerAccountId: 1,
    ownerName: "admin",
    isOwner: true,
    trackCount: 2,
    tracks: [track(7), track(8)],
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z"
  };
  const harness = createHarness({ tracks: [track(1), track(2), track(3), track(7), track(8)], playlists: [playlist], random: 0 });
  await activate(harness);
  harness.player.controls.selectTrack(harness.tracks.value[0]);
  assert.equal(harness.player.state.playbackSourceName.value, "聊天室曲库");

  harness.player.controls.setPlaybackSource("playlist", 9);

  assert.equal(harness.player.state.playbackSourceKind.value, "playlist");
  assert.equal(harness.player.state.playbackSourceName.value, "晨间赞美");
  assert.deepEqual(harness.player.state.playableTracks.value.map((item) => item.id), [7, 8]);
  assert.equal(harness.player.state.currentTrack.value?.id, 7);

  harness.player.controls.setPlaybackSource("library");

  assert.equal(harness.player.state.playbackSourceName.value, "聊天室曲库");
  assert.equal(harness.player.state.currentTrack.value?.id, 7);
  harness.player.controls.dispose();
});

test("switching playback source keeps the current track when it belongs to the new queue", async () => {
  const harness = createHarness({ tracks: [track(1), track(2, true), track(3)] });
  await activate(harness);
  harness.player.controls.selectTrack(harness.tracks.value[1]);

  harness.player.controls.setPlaybackSource("favorites");

  assert.equal(harness.player.state.playbackSourceName.value, "收藏的曲目");
  assert.equal(harness.player.state.currentTrack.value?.id, 2);
  harness.player.controls.dispose();
});

test("next track follows the unchanged default shuffle rule", async () => {
  const harness = createHarness({ random: 0 });
  await activate(harness);
  harness.player.controls.selectTrack(harness.tracks.value[0]);

  await harness.player.controls.shiftTrack(1, false);

  assert.equal(harness.player.state.playbackMode.value, "shuffle");
  assert.equal(harness.player.state.currentTrack.value?.id, 2);
  harness.player.controls.dispose();
});

test("shuffle navigation keeps history for previous-track actions", async () => {
  const harness = createHarness({ random: 0 });
  await activate(harness);
  harness.player.controls.selectTrack(harness.tracks.value[0]);
  await harness.player.controls.shiftTrack(1, false);
  await harness.player.controls.shiftTrack(1, false);

  await harness.player.controls.shiftTrack(-1, false);

  assert.equal(harness.player.state.currentTrack.value?.id, 2);
  harness.player.controls.dispose();
});

test("single mode restarts the same track when audio ends", async () => {
  const harness = createHarness();
  await activate(harness);
  harness.player.controls.selectTrack(harness.tracks.value[0]);
  harness.player.controls.setPlaybackMode("single");
  const playCalls = harness.audio.playCalls;

  harness.audio.ended = true;
  harness.audio.dispatchEvent(new Event("ended"));
  await Promise.resolve();

  assert.equal(harness.player.state.currentTrack.value?.id, 1);
  assert.equal(harness.audio.currentTime, 0);
  assert.ok(harness.audio.playCalls > playCalls);
  harness.player.controls.dispose();
});

test("invalid current tracks fall back without selecting the removed track", async () => {
  const harness = createHarness({ random: 0 });
  await activate(harness);
  harness.player.controls.selectTrack(harness.tracks.value[1]);
  harness.tracks.value = [track(1), track(3)];

  harness.player.controls.reconcileTracks();

  assert.equal(harness.player.state.currentTrack.value?.id, 1);
  assert.equal(harness.audio.dataset.trackId, "1");
  harness.player.controls.dispose();
});

test("progress synchronization remains throttled to five seconds", async () => {
  const harness = createHarness();
  await activate(harness);
  harness.player.controls.selectTrack(harness.tracks.value[0]);
  await Promise.resolve();
  harness.requests.length = 0;

  harness.setNow(1_000);
  harness.audio.currentTime = 1;
  harness.audio.dispatchEvent(new Event("timeupdate"));
  harness.setNow(4_999);
  harness.audio.currentTime = 4.999;
  harness.audio.dispatchEvent(new Event("timeupdate"));
  harness.setNow(5_000);
  harness.audio.currentTime = 5;
  harness.audio.dispatchEvent(new Event("timeupdate"));
  await Promise.resolve();

  const progressStates = harness.requests
    .filter((call) => call.path.endsWith("/progress"))
    .map((call) => JSON.parse(String(call.options?.body || "{}")).state);
  assert.deepEqual(progressStates, ["progress"]);
  harness.player.controls.dispose();
});

test("dispose removes timers, page listeners, audio callbacks, and media handlers", async () => {
  const harness = createHarness();
  await activate(harness);
  harness.player.controls.selectTrack(harness.tracks.value[0]);
  await Promise.resolve();

  harness.player.controls.dispose();
  const requestsAfterDispose = harness.requests.length;
  const listeningAfterDispose = harness.listeningChanges.length;
  for (const handler of harness.intervals.values()) handler();
  for (const handler of harness.timeouts.values()) handler();
  for (const handler of harness.pageHideListeners) handler();
  for (const handler of harness.visibilityListeners) handler();
  harness.audio.dispatchEvent(new Event("timeupdate"));
  harness.audio.dispatchEvent(new Event("ended"));

  assert.equal(harness.intervals.size, 0);
  assert.equal(harness.timeouts.size, 0);
  assert.equal(harness.frames.size, 0);
  assert.equal(harness.pageHideListeners.size, 0);
  assert.equal(harness.visibilityListeners.size, 0);
  assert.equal(harness.requests.length, requestsAfterDispose);
  assert.equal(harness.listeningChanges.length, listeningAfterDispose);
  assert.ok([...harness.mediaHandlers.values()].every((handler) => handler === null));
});

test("page exit preserves progress locally and keeps music writes alive through navigation", async () => {
  const harness = createHarness();
  await activate(harness);
  harness.player.controls.selectTrack(harness.tracks.value[0]);
  await Promise.resolve();
  harness.audio.currentTime = 42;
  harness.setVisible(false);
  for (const handler of harness.visibilityListeners) handler();
  for (const handler of harness.pageHideListeners) handler();
  harness.audio.pause();
  await Promise.resolve();

  const stored = JSON.parse(harness.storageValues.get("team-chat-music-playback-state:1")!);
  assert.equal(stored.trackId, 1);
  assert.equal(stored.progressMs, 42_000);
  const writes = harness.requests.filter((call) => call.options?.method);
  assert.ok(writes.some((call) => call.path.endsWith("/progress")));
  assert.ok(writes.some((call) => call.path.endsWith("/playback-state")));
  assert.ok(writes.every((call) => call.options?.keepalive === true));
  harness.player.controls.dispose();
});

test("account changes discard prior playback state and ignore stale responses", async () => {
  let resolveFirstAccount: (value: { state: MusicPlaybackStateDTO | null }) => void = () => {
    assert.fail("first account request was not started");
  };
  let accountRequest = 0;
  const request = async <T>(path: string, options?: RequestInit) => {
    if (path === "/api/music/playback-state" && !options) {
      accountRequest += 1;
      if (accountRequest === 1) {
        return await new Promise<T>((resolve) => {
          resolveFirstAccount = resolve as (value: { state: MusicPlaybackStateDTO | null }) => void;
        });
      }
      return { state: playbackState(3, "single") } as T;
    }
    if (path === "/api/music/playback-state") {
      return { accepted: true, state: JSON.parse(String(options?.body || "{}")) } as T;
    }
    return {} as T;
  };
  const harness = createHarness({ request });
  harness.player.controls.mount();
  const firstActivation = harness.player.controls.activateAccount(1);

  harness.player.controls.handleAccountChange(2);
  resolveFirstAccount({ state: playbackState(1, "playlist") });
  await firstActivation;

  assert.equal(harness.player.state.currentTrackId.value, null);
  assert.equal(harness.player.state.playbackMode.value, "shuffle");

  await harness.player.controls.activateAccount(2);
  assert.equal(harness.player.state.currentTrack.value?.id, 3);
  assert.equal(harness.player.state.playbackMode.value, "single");
  harness.player.controls.dispose();
});


test("Bible, music and message playback suspend each other before the next audio starts", async () => {
  const h = createHarness();
  await activate(h);
  const bibleAudio = new FakeAudio();
  const bible = useBibleAudioPlayer({
    accountId: () => 1,
    books: () => [{ code: "JUD", name: "犹大书", chapterCount: 1 }],
    version: () => ({ versionId: "test", name: "Test", language: "zh", dialect: "zh", style: "drama", translation: "cmn-cu89s", copyright: "", bookCount: 1, chapterCount: 1, totalBytes: 0, completed: false, chapters: [{ book: "JUD", chapter: 1, durationMs: 10000, verses: [{ verse: 1, startMs: 0, endMs: 10000 }] }] }),
    exclusiveAudio: h.exclusiveAudio,
    runtime: { createAudio: () => bibleAudio as unknown as HTMLAudioElement, storage: { ...h.runtime.storage, removeItem: () => {} }, token: () => "test", mediaSession: h.runtime.mediaSession, createMediaMetadata: metadata => metadata as MediaMetadata }
  });
  h.player.controls.selectTrack(h.tracks.value[0]);
  await Promise.resolve();
  bible.startFromChapter("JUD", 1);
  assert.equal(h.audio.paused, true, "music must stop immediately, without waiting for fades");
  assert.equal(bibleAudio.paused, false);
  assert.equal(h.runtime.mediaSession?.metadata?.artist, "有声圣经");
  h.mediaHandlers.get("pause")?.();
  assert.equal(bibleAudio.paused, true);
  h.mediaHandlers.get("play")?.();
  await Promise.resolve();
  assert.equal(bibleAudio.paused, false);
  await h.player.controls.play();
  assert.equal(bibleAudio.paused, true, "music must also suspend Bible narration");
  assert.equal(h.audio.paused, false);
  h.exclusiveAudio.register({ id: "voice", resumable: false, suspend: () => {}, resume: () => {} });
  h.exclusiveAudio.activate("voice");
  assert.equal(h.audio.paused, true);
  h.exclusiveAudio.deactivate("voice", { resumeSuspended: true });
  await Promise.resolve();
  assert.equal(h.audio.paused, false);
  bible.dispose();
  assert.equal(h.runtime.mediaSession?.playbackState, "playing");
  assert.ok(h.mediaHandlers.get("pause"), "disposing the old player must preserve music controls");
  h.player.controls.dispose();
});

test("hidden-page track transitions keep Media Session playing and reuse the audio element", async () => {
  const h = createHarness();
  await activate(h);
  h.player.controls.setPlaybackMode("playlist");
  h.player.controls.selectTrack(h.tracks.value[0]);
  await Promise.resolve();
  h.setVisible(false);
  for (const listener of h.visibilityListeners) listener();
  const states: string[] = [];
  const stop = watch(h.player.state.playing, () => states.push(h.runtime.mediaSession!.playbackState), { flush: "sync" });
  const loads = h.audio.loadCalls;
  h.audio.ended = true;
  h.audio.paused = true;
  h.audio.dispatchEvent(new Event("pause"));
  h.audio.dispatchEvent(new Event("ended"));
  await Promise.resolve();
  assert.equal(h.player.state.currentTrack.value?.id, 2);
  assert.equal(h.audio.paused, false);
  assert.ok(!states.includes("paused"), "automatic continuation must not announce a user pause");
  assert.equal(h.audio.loadCalls, loads, "play() starts the new source without an explicit load() reset");
  stop();
  h.player.controls.dispose();
});


test("background resumption skips animation and background pause completes immediately", async () => {
  const h = createHarness();
  await activate(h);
  h.player.controls.selectTrack(h.tracks.value[0]);
  await Promise.resolve();
  h.player.controls.pause(true);
  h.setVisible(false);
  await h.player.controls.play({ fadeIn: true });
  assert.equal(h.audio.volume, 1, "hidden pages cannot rely on animation frames to become audible");
  assert.equal(h.frames.size, 0);
  h.player.controls.pause();
  assert.equal(h.audio.paused, true);
  assert.equal(h.frames.size, 0);
  h.player.controls.dispose();
});


test("external playlist completion leaves the finished music paused", async () => {
  const h = createHarness({ onTrackEnded: () => true });
  await activate(h);
  h.player.controls.selectTrack(h.tracks.value[0]);
  await Promise.resolve();
  h.audio.ended = true;
  h.audio.paused = true;
  h.audio.dispatchEvent(new Event("ended"));
  assert.equal(h.player.state.playing.value, false);
  assert.equal(h.exclusiveAudio.activeId(), null);
  h.player.controls.dispose();
});
