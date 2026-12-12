export const YOUTUBE_VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
export const YOUTUBE_PLAYLIST_ID = /^[A-Za-z0-9_-]{2,128}$/;

const youtubeHosts = ["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com"];

function parseYouTubeUrl(value: string) {
  const text = value.trim();
  if (/\s/.test(text)) return null;
  try {
    const url = new URL(text);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.port) return null;
    return url;
  } catch {
    return null;
  }
}

function videoIdFromUrl(url: URL) {
  let id = "";
  if (url.hostname === "youtu.be") {
    id = url.pathname.match(/^\/([^/]+)\/?$/)?.[1] || "";
  } else if (youtubeHosts.includes(url.hostname)) {
    id = url.pathname === "/watch"
      ? url.searchParams.get("v") || ""
      : url.pathname.match(/^\/(?:shorts|embed|live)\/([^/]+)\/?$/)?.[1] || "";
  } else if (["youtube-nocookie.com", "www.youtube-nocookie.com"].includes(url.hostname)) {
    id = url.pathname.match(/^\/embed\/([^/]+)\/?$/)?.[1] || "";
  }
  return YOUTUBE_VIDEO_ID.test(id) ? id : null;
}

export function youtubeVideoId(value: string) {
  const url = parseYouTubeUrl(value);
  return url && videoIdFromUrl(url);
}

export function youtubePlaylistId(value: string) {
  const url = parseYouTubeUrl(value);
  if (!url) return null;
  const id = url.searchParams.get("list");
  if (!id || !YOUTUBE_PLAYLIST_ID.test(id)) return null;
  const playlistPage = youtubeHosts.includes(url.hostname) && /^\/playlist\/?$/.test(url.pathname);
  return playlistPage || videoIdFromUrl(url) ? id : null;
}

export function youtubeWatchUrl(id: string) {
  return `https://www.youtube.com/watch?v=${id}`;
}

export function youtubePlaylistUrl(id: string) {
  return `https://www.youtube.com/playlist?list=${id}`;
}
