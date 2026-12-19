import { watch } from "vue";
import { mergeReadingSpans, type ReadingSpan, type BookActivityBatch } from "@shared/bookActivity";
import { api, getToken } from "../../api";

export function paginatedSpan(starts: number[], index: number, page: number, pages: number): ReadingSpan[] {
  const start = starts[index] ?? 0, end = Math.min(1, starts[index + 1] ?? 1);
  const count = pages - 2; // Blank pages at both edges of the Foliate renderer.
  if (!Number.isFinite(count + page + start + end) || page < 1 || page > count || start >= end) return [];
  const step = (end - start) / count;
  return [[start + (page - 1) * step, Math.min(end, start + page * step)]];
}

// Sample only what is on screen. Never fill the space between two jumps.
export function useBookActivity(currentBook: () => number | undefined, visible: () => ReadingSpan[]) {
  let lastInteraction = 0;
  function interact() { lastInteraction = performance.now(); }
  watch(currentBook, (id, _, onCleanup) => {
    if (!id) return;
    let seconds = 0, spans: ReadingSpan[] = [];
    const token = getToken();
    let timer: number | undefined;
    let pending: BookActivityBatch | undefined;
    async function send(batch: BookActivityBatch) {
      if (!token || getToken() !== token) return;
      try {
        await api(`/api/books/${id}/activity`, {
          method: "POST", body: JSON.stringify(batch), keepalive: true
        });
      } catch (error) {
        // Retry a transient interruption on reconnect, retaining the original ID.
        if (error instanceof TypeError) pending = batch;
        console.warn("阅读统计未同步", error);
      }
    }
    function retry() {
      if (!pending) return;
      const batch = pending;
      pending = undefined;
      void send(batch);
    }
    function flush() {
      if (!seconds) return;
      const batch: BookActivityBatch = { id: crypto.randomUUID(), seconds, spans };
      seconds = 0;
      spans = [];
      if (navigator.onLine) retry();
      void send(batch);
    }
    function pause() {
      window.clearInterval(timer);
      timer = undefined;
      flush();
    }
    function resume() {
      if (document.hidden || timer !== undefined) return;
      interact();
      timer = window.setInterval(() => {
        if (document.hidden || performance.now() - lastInteraction > 120_000) return;
        const sample = visible();
        if (!sample.length) return;
        spans = mergeReadingSpans([...spans, ...sample]).slice(0, 64);
        if (++seconds >= 15) flush();
      }, 1000);
    }
    function visibility() { if (document.hidden) pause(); else resume(); }
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("online", retry);
    window.addEventListener("pagehide", pause);
    window.addEventListener("pageshow", resume);
    resume();
    onCleanup(() => {
      pause();
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("online", retry);
      window.removeEventListener("pagehide", pause);
      window.removeEventListener("pageshow", resume);
    });
  }, { flush: "sync" });
  return interact;
}
