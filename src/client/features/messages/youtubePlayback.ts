function waitForMediaEvent(target: EventTarget, event: string, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    signal.throwIfAborted();
    const listeners = new AbortController();
    const finish = (error?: unknown) => {
      listeners.abort();
      if (error) reject(error);
      else resolve();
    };
    target.addEventListener(event, () => finish(), { signal: listeners.signal });
    target.addEventListener("error", () => finish(new Error("Video could not be buffered")), { signal: listeners.signal });
    signal.addEventListener("abort", () => finish(signal.reason), { signal: listeners.signal });
  });
}

export async function playYouTubeStream(player: HTMLVideoElement, url: string, signal: AbortSignal) {
  const MediaSourceClass = globalThis.MediaSource ||
    (globalThis as typeof globalThis & { ManagedMediaSource?: typeof MediaSource }).ManagedMediaSource;
  if (!MediaSourceClass) {
    player.src = url;
    void player.play().catch(() => undefined); // The player controls can also start playback.
    return;
  }

  // WebKit's native URL player expects byte ranges. MediaSource accepts the
  // fragments as they arrive without first downloading a seekable file.
  const source = new MediaSourceClass();
  const objectUrl = URL.createObjectURL(source);
  player.disableRemotePlayback = true;
  try {
    player.src = objectUrl;
    void player.play().catch(() => undefined);
    await waitForMediaEvent(source, "sourceopen", AbortSignal.any([signal, AbortSignal.timeout(5000)]));
    const response = await fetch(url, { signal });
    const type = response.headers.get("content-type") || "";
    if (!response.ok || !response.body || !type.startsWith("video/mp4") || !MediaSourceClass.isTypeSupported(type)) {
      await response.body?.cancel();
      throw new Error("YouTube stream unavailable");
    }

    const buffer = source.addSourceBuffer(type);
    const reader = response.body.getReader();
    try {
      for (;;) {
        // Bound how far the server reads ahead, including when playback pauses.
        while (buffer.buffered.length && buffer.buffered.end(buffer.buffered.length - 1) - player.currentTime > 35) {
          await waitForMediaEvent(player, "timeupdate", signal);
        }
        if (buffer.buffered.length && buffer.buffered.start(0) < player.currentTime - 60) {
          buffer.remove(0, player.currentTime - 30);
          await waitForMediaEvent(buffer, "updateend", signal);
        }
        const { value, done } = await reader.read();
        if (done) break;
        buffer.appendBuffer(value);
        await waitForMediaEvent(buffer, "updateend", signal);
        if (player.currentTime === 0 && buffer.buffered.length && buffer.buffered.start(0) > 0) {
          player.currentTime = buffer.buffered.start(0);
        }
      }
      source.endOfStream();
    } finally {
      await reader.cancel().catch(() => undefined);
    }
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
