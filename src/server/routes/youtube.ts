import type { FastifyInstance, preHandlerHookHandler } from "fastify";
import { YOUTUBE_VIDEO_ID } from "../../shared/youtube.js";
import { fetchYouTubeThumbnail, openYouTubeVideo } from "../services/youtubeMedia.js";

interface YouTubeRoutesOptions {
  requireMediaAuth: preHandlerHookHandler;
  thumbnail?: typeof fetchYouTubeThumbnail;
  openVideo?: typeof openYouTubeVideo;
}

export function registerYouTubeRoutes(app: FastifyInstance, {
  requireMediaAuth,
  thumbnail = fetchYouTubeThumbnail,
  openVideo = openYouTubeVideo
}: YouTubeRoutesOptions) {
  const routeOptions = { preHandler: requireMediaAuth, exposeHeadRoute: false };
  let activeStreams = 0;

  app.get<{ Params: { id: string } }>("/api/youtube/:id/thumbnail", routeOptions, async (request, reply) => {
    if (!YOUTUBE_VIDEO_ID.test(request.params.id)) return reply.code(400).send({ message: "YouTube 视频链接无效" });
    try {
      const image = await thumbnail(request.params.id);
      return reply.type("image/jpeg").header("Cache-Control", "private, max-age=3600").send(image);
    } catch {
      return reply.code(502).send({ message: "YouTube 缩略图暂时不可用" });
    }
  });

  app.get<{ Params: { id: string } }>("/api/youtube/:id/video", {
    ...routeOptions, compress: false, config: { rateLimit: { max: 30, timeWindow: "1 minute" } }
  }, async (request, reply) => {
    if (!YOUTUBE_VIDEO_ID.test(request.params.id)) return reply.code(400).send({ message: "YouTube 视频链接无效" });
    if (activeStreams >= 8) return reply.code(503).send({ message: "视频服务繁忙，请稍后重试" });
    const stop = new AbortController();
    reply.raw.once("close", () => stop.abort());
    activeStreams++;
    let video;
    try {
      video = await openVideo(request.params.id, stop.signal);
    } catch {
      activeStreams--;
      return reply.code(502).send({ message: "YouTube 视频暂时无法播放" });
    }
    video.stream.once("close", () => { activeStreams--; });
    return reply.type(video.contentType)
      .header("Cache-Control", "private, no-store")
      .header("X-Accel-Buffering", "no")
      .send(video.stream);
  });
}
