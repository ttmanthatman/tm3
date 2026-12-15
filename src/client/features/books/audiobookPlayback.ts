import { audiobookPositionKey, type AudiobookPosition } from "@shared/audiobook";

export function normalizeAudiobookGap(value: number) {
  return Number.isFinite(value) ? Math.round(Math.max(0, Math.min(10, value)) * 10) / 10 : 1;
}

/** A pause belongs to playback, so changing it never invalidates synthesized audio. */
export function createAudiobookGap<T>(onEnd: (target: T) => void, onState: (active: boolean, running: boolean) => void) {
  let target: T | null = null;
  let remaining = 0;
  let started = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  function clear() {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    target = null;
    remaining = 0;
    onState(false, false);
  }
  function resume() {
    if (target === null || timer !== null) return;
    const finish = () => {
      const next = target;
      clear();
      if (next !== null) onEnd(next);
    };
    if (remaining <= 0) { finish(); return; }
    started = Date.now();
    timer = setTimeout(finish, remaining);
    onState(true, true);
  }
  return {
    clear, resume,
    start(next: T, milliseconds: number) { clear(); target = next; remaining = milliseconds; resume(); },
    pause() {
      if (timer !== null) {
        remaining = Math.max(0, remaining - (Date.now() - started));
        clearTimeout(timer);
        timer = null;
      }
      onState(target !== null, false);
    }
  };
}

export type AudiobookPreparedResult<T> = { ok: true; value: T } | { ok: false; cause: unknown };
interface Entry<T> {
  position: AudiobookPosition;
  controller: AbortController;
  result: Promise<AudiobookPreparedResult<T>>;
  settle: (result: AudiobookPreparedResult<T>) => void;
}

/** Only the current clip's declared window is prepared; completion never extends it. */
export function createAudiobookPrefetcher<T>(prepare: (position: AudiobookPosition, signal: AbortSignal) => Promise<T>) {
  const entries = new Map<string, Entry<T>>();
  let queue: Entry<T>[] = [];
  let active = 0;
  function pump() {
    while (active < 3 && queue.length) {
      const entry = queue.shift()!;
      if (entry.controller.signal.aborted) continue;
      active++;
      void prepare(entry.position, entry.controller.signal)
        .then(value => entry.settle({ ok: true, value }), (cause: unknown) => entry.settle({ ok: false, cause }))
        .finally(() => { active--; pump(); });
    }
  }
  function clear() {
    for (const entry of entries.values()) entry.controller.abort();
    entries.clear();
    queue = [];
  }
  return {
    clear,
    retain(positions: AudiobookPosition[]) {
      const wanted = new Set(positions.map(audiobookPositionKey));
      for (const [key, entry] of entries) if (!wanted.has(key)) { entry.controller.abort(); entries.delete(key); }
      for (const position of positions) {
        const key = audiobookPositionKey(position);
        if (entries.has(key)) continue;
        const controller = new AbortController();
        let settle!: Entry<T>["settle"];
        const result = new Promise<AudiobookPreparedResult<T>>(resolve => { settle = resolve; });
        controller.signal.addEventListener("abort", () => settle({ ok: false, cause: new DOMException("Cancelled audiobook prefetch", "AbortError") }), { once: true });
        const entry = { position, controller, result, settle };
        entries.set(key, entry);
        queue.push(entry);
      }
      pump();
    },
    take(position: AudiobookPosition) {
      const key = audiobookPositionKey(position);
      const entry = entries.get(key);
      if (!entry) return null;
      entries.delete(key);
      const index = queue.indexOf(entry);
      if (index >= 0) { queue.splice(index, 1); queue.unshift(entry); pump(); }
      return entry;
    }
  };
}
