import { onBeforeUnmount, ref } from "vue";
import { getToken } from "../../api";
import { playYouTubeStream } from "./youtubePlayback";

export function youtubeMediaUrl(videoId: string, resource: "thumbnail" | "video") {
  return `/api/youtube/${videoId}/${resource}?token=${encodeURIComponent(getToken())}`;
}

export function useYouTubePlayback() {
  const player = ref<HTMLVideoElement | null>(null);
  const playing = ref(false);
  const failed = ref(false);
  let playback: AbortController | undefined;

  function stopPlayback() {
    playing.value = false;
    failed.value = false;
    if (!playback) return;
    playback.abort();
    playback = undefined;
    player.value?.removeAttribute("src");
    player.value?.load();
  }

  function showPlaybackError() {
    if (!playing.value) return;
    stopPlayback();
    failed.value = true;
  }

  function startPlayback(videoId: string) {
    if (!player.value) return;
    stopPlayback();
    playing.value = true;
    const controller = new AbortController();
    playback = controller;
    void playYouTubeStream(player.value, youtubeMediaUrl(videoId, "video"), controller.signal).catch(() => {
      if (!controller.signal.aborted) showPlaybackError();
    });
  }

  onBeforeUnmount(stopPlayback);
  return { player, playing, failed, startPlayback, stopPlayback, showPlaybackError };
}
