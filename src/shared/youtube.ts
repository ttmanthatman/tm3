export const YOUTUBE_VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;

export function youtubeVideoId(value: string) {
  const text = value.trim();
  if (/\s/.test(text)) return null;
  try {
    const url = new URL(text);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.port) return null;
    let id = "";
    if (url.hostname === "youtu.be") {
      id = url.pathname.match(/^\/([^/]+)\/?$/)?.[1] || "";
    } else if (["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com"].includes(url.hostname)) {
      id = url.pathname === "/watch"
        ? url.searchParams.get("v") || ""
        : url.pathname.match(/^\/(?:shorts|embed|live)\/([^/]+)\/?$/)?.[1] || "";
    } else if (["youtube-nocookie.com", "www.youtube-nocookie.com"].includes(url.hostname)) {
      id = url.pathname.match(/^\/embed\/([^/]+)\/?$/)?.[1] || "";
    }
    return YOUTUBE_VIDEO_ID.test(id) ? id : null;
  } catch {
    return null;
  }
}

export function youtubeWatchUrl(id: string) {
  return `https://www.youtube.com/watch?v=${id}`;
}
