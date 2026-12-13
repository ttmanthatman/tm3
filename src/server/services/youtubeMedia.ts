import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync } from "node:fs";
import path from "node:path";
import { Readable, Writable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as NodeReadableStream } from "node:stream/web";
import { promisify } from "node:util";
import type { YouTubePlaylistEntryDTO } from "../../shared/types.js";
import { YOUTUBE_PLAYLIST_ID, YOUTUBE_VIDEO_ID, youtubePlaylistUrl, youtubeWatchUrl } from "../../shared/youtube.js";
import { ROOT } from "../storageDirs.js";
import { fetchYouTubeMedia, getYouTubeHttpsProxy } from "./youtubeTransport.js";

const exec = promisify(execFile);
const VIDEO_FORMAT = "bv[ext=mp4][protocol=https][vcodec^=avc1][height<=360]";
const AUDIO_FORMAT = "ba[ext=m4a][protocol=https][acodec^=mp4a]";
const MAX_INPUT_BYTES = 512 * 1024 * 1024;

function youtubeRuntimeCommand(name: string) {
  const bundled = path.join(ROOT, "dist", "youtube-runtime", name);
  return existsSync(bundled) ? bundled : name;
}

function ytDlpCommand() {
  return process.env.YOUTUBE_YT_DLP_PATH || youtubeRuntimeCommand("yt-dlp");
}

function ytDlpEnvironment() {
  const proxy = getYouTubeHttpsProxy();
  return proxy ? { ...process.env, HTTPS_PROXY: proxy, https_proxy: proxy, NO_PROXY: "", no_proxy: "" } : undefined;
}

const unavailableEntries = new Set(["private", "needs_auth", "subscriber_only", "premium_only"]);

async function readYouTubePlaylist(id: string) {
  const { stdout } = await exec(ytDlpCommand(), [
    "--ignore-config", "--no-plugin-dirs", "--flat-playlist", "--skip-download", "--no-warnings",
    "--socket-timeout", "8", "--retries", "0", "--extractor-retries", "0",
    "--output-na-placeholder", "null", "--print",
    'playlist:{"title":%(title)j,"entries":%(entries.:.{id,title,availability,ie_key})j}',
    "--", youtubePlaylistUrl(id)
  ], { env: ytDlpEnvironment(), timeout: 25000, maxBuffer: 2 * 1024 * 1024, killSignal: "SIGKILL" });
  const result = JSON.parse(stdout) as { title?: unknown; entries?: unknown } | null;
  if (!Array.isArray(result?.entries)) throw new Error("Invalid YouTube playlist response");
  const entries: YouTubePlaylistEntryDTO[] = [];
  for (const value of result.entries as unknown[]) {
    const entry = value as { id?: unknown; title?: unknown; availability?: unknown; ie_key?: unknown } | null;
    if (entry?.ie_key !== "Youtube" || typeof entry.id !== "string" || !YOUTUBE_VIDEO_ID.test(entry.id)) continue;
    if (typeof entry.availability === "string" && unavailableEntries.has(entry.availability)) continue;
    entries.push({ videoId: entry.id, title: youtubeTitle(entry.title, "无标题视频") });
  }
  return { title: youtubeTitle(result.title, "YouTube 播放列表"), entries };
}

function youtubeTitle(value: unknown, fallback: string) {
  return (typeof value === "string" && value.trim().slice(0, 220)) || fallback;
}

const pendingPlaylists = new Map<string, ReturnType<typeof readYouTubePlaylist>>();

export async function fetchYouTubePlaylist(id: string) {
  if (!YOUTUBE_PLAYLIST_ID.test(id)) throw new Error("YouTube 播放列表链接无效");
  const pending = pendingPlaylists.get(id);
  if (pending) return pending;
  if (pendingPlaylists.size >= 4) throw new Error("播放列表服务繁忙，请稍后重试");
  const request = readYouTubePlaylist(id).catch(() => {
    throw new Error("YouTube 播放列表暂时无法读取");
  }).finally(() => pendingPlaylists.delete(id));
  pendingPlaylists.set(id, request);
  return request;
}

export async function fetchYouTubeThumbnail(id: string) {
  const response = await fetch(`https://i.ytimg.com/vi/${id}/hqdefault.jpg`, {
    redirect: "error",
    signal: AbortSignal.timeout(5000)
  });
  const length = Number(response.headers.get("content-length"));
  if (!response.ok || response.headers.get("content-type") !== "image/jpeg" || length <= 0 || length > 512 * 1024) {
    await response.body?.cancel();
    throw new Error("YouTube thumbnail unavailable");
  }
  return Buffer.from(await response.arrayBuffer());
}

interface YouTubeTrack {
  url: URL;
  userAgent?: string;
  codec: string;
}

function youtubeCdnUrl(value: string, base?: URL) {
  const url = new URL(value, base);
  if (url.protocol !== "https:" || url.port || url.username || url.password || !url.hostname.endsWith(".googlevideo.com")) {
    throw new Error("Invalid YouTube media origin");
  }
  return url;
}

function parseTrack(value: unknown, codecField: "vcodec" | "acodec", pattern: RegExp): YouTubeTrack {
  const format = value as { url?: unknown; vcodec?: unknown; acodec?: unknown; http_headers?: { "User-Agent"?: unknown } } | null;
  if (typeof format?.url !== "string") throw new Error("YouTube track unavailable");
  const userAgent = format.http_headers?.["User-Agent"];
  const codec = format[codecField];
  if (typeof codec !== "string" || !pattern.test(codec)) throw new Error("YouTube codec unavailable");
  return { url: youtubeCdnUrl(format.url), userAgent: typeof userAgent === "string" ? userAgent : undefined, codec };
}

async function resolveTracks(id: string, signal: AbortSignal) {
  const { stdout } = await exec(ytDlpCommand(), [
    "--ignore-config", "--no-playlist", "--no-warnings", "--socket-timeout", "8",
    "--js-runtimes", `node:${process.execPath}`,
    "--retries", "0", "--extractor-retries", "0", "--match-filters", "!is_live",
    "-f", `${VIDEO_FORMAT}+${AUDIO_FORMAT}`, "--print", "%(requested_formats)j",
    youtubeWatchUrl(id)
  ], { env: ytDlpEnvironment(), signal, timeout: 15000, maxBuffer: 128 * 1024, killSignal: "SIGKILL" });
  const tracks: unknown = JSON.parse(stdout);
  if (!Array.isArray(tracks) || tracks.length !== 2) throw new Error("YouTube tracks unavailable");
  return {
    video: parseTrack(tracks[0], "vcodec", /^avc1\.[a-f0-9]{6}$/i),
    audio: parseTrack(tracks[1], "acodec", /^mp4a\.40\.\d{1,2}$/)
  };
}

async function fetchTrack(track: YouTubeTrack, type: "video/mp4" | "audio/mp4", stop: AbortController) {
  const timeout = setTimeout(() => stop.abort(), 10000);
  try {
    let url = track.url;
    for (let hop = 0; hop < 4; hop++) {
      const response = await fetchYouTubeMedia(url, {
        "accept-encoding": "identity",
        ...(track.userAgent ? { "user-agent": track.userAgent } : {})
      }, stop.signal);
      const location = response.headers.get("location");
      if ([301, 302, 303, 307, 308].includes(response.status) && location) {
        await response.body?.cancel();
        url = youtubeCdnUrl(location, url);
        continue;
      }
      const length = Number(response.headers.get("content-length"));
      if (response.status === 200 && response.body && response.headers.get("content-type") === type &&
          length > 0 && length <= MAX_INPUT_BYTES) return response.body;
      await response.body?.cancel();
      break;
    }
    throw new Error("YouTube media unavailable");
  } finally {
    clearTimeout(timeout);
  }
}

export async function openYouTubeVideo(id: string, signal: AbortSignal) {
  if (!YOUTUBE_VIDEO_ID.test(id)) throw new Error("Invalid YouTube video ID");
  const stop = new AbortController();
  const abort = () => stop.abort();
  signal.throwIfAborted();
  signal.addEventListener("abort", abort, { once: true });
  const cleanup = () => {
    stop.abort();
    signal.removeEventListener("abort", abort);
  };
  try {
    const tracks = await resolveTracks(id, stop.signal);
    const [video, audio] = await Promise.all([
      fetchTrack(tracks.video, "video/mp4", stop),
      fetchTrack(tracks.audio, "audio/mp4", stop)
    ]);
    const ffmpeg = spawn(youtubeRuntimeCommand("ffmpeg"), [
      "-nostdin", "-hide_banner", "-loglevel", "error",
      "-protocol_whitelist", "pipe", "-f", "mov", "-i", "pipe:3",
      "-protocol_whitelist", "pipe", "-f", "mov", "-i", "pipe:4",
      "-map", "0:v:0", "-map", "1:a:0", "-c", "copy",
      "-movflags", "+empty_moov+default_base_moof+frag_keyframe",
      "-f", "mp4", "pipe:1"
    ], { stdio: ["ignore", "pipe", "ignore", "pipe", "pipe"], signal: stop.signal, killSignal: "SIGKILL" });
    const output = ffmpeg.stdout!;
    ffmpeg.on("error", (error) => { if (!stop.signal.aborted) output.destroy(error); });
    ffmpeg.once("close", (code) => {
      if (code !== 0 && !stop.signal.aborted) output.destroy(new Error("YouTube muxer failed"));
      cleanup();
    });
    output.once("close", cleanup);
    const pipeTrack = (source: ReadableStream<Uint8Array>, destination: Writable) =>
      pipeline(Readable.fromWeb(source as unknown as NodeReadableStream<Uint8Array>), destination, { signal: stop.signal }).catch((error: Error) => {
        if (!stop.signal.aborted) output.destroy(error);
      });
    void pipeTrack(video, ffmpeg.stdio[3] as Writable);
    void pipeTrack(audio, ffmpeg.stdio[4] as Writable);
    const ready = AbortSignal.any([stop.signal, AbortSignal.timeout(12000)]);
    await once(output, "readable", { signal: ready });
    if (!output.readableLength) throw new Error("YouTube muxer returned an empty stream");
    return { stream: output, contentType: `video/mp4; codecs="${tracks.video.codec}, ${tracks.audio.codec}"` };
  } catch (error) {
    cleanup();
    throw error;
  }
}
