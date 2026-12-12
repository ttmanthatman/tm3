import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { Prisma, type PrismaClient } from "@prisma/client";
import type { FastifyInstance, preHandlerHookHandler } from "fastify";
import { z } from "zod";
import { VIDEO_WALL_TITLE_LIMIT, VIDEO_WALL_UPLOAD_LIMIT, type VideoWallCatalog, type VideoWallEntry } from "../../shared/videoWall.js";
import { youtubeVideoId } from "../../shared/youtube.js";
import { applyFileResponseHeaders, applyFileValidation } from "../fileResponses.js";
import { screwtapeEpisodes, screwtapeOverview } from "../services/videoWallCatalog.js";
import { prepareVideoWallUpload, VideoWallUploadError, type VideoWallFormat } from "../services/videoWallMedia.js";

const prefix = "video-wall:";
const featuredKey = "video-wall-featured";
const titleSchema = z.string().trim().min(1).max(VIDEO_WALL_TITLE_LIMIT);
const linkSchema = z.object({ title: titleSchema, url: z.string().trim().min(1).max(2048) }).strict();
const uploadIdSchema = z.uuid();
const featuredSchema = z.object({
  id: z.union([uploadIdSchema, z.string().regex(/^(?:youtube:[A-Za-z0-9_-]{11}|link:[a-f0-9]{48})$/)])
}).strict();
const assetSchema = z.object({ id: uploadIdSchema, asset: z.enum(["video", "poster"]) });

type StoredUpload = Extract<VideoWallEntry, { kind: "upload" }> & { storageId: string; format: VideoWallFormat };
type StoredEntry = Exclude<VideoWallEntry, { kind: "upload" }> | StoredUpload;

function publicEntry(entry: StoredEntry): VideoWallEntry {
  return entry.kind === "upload" ? { id: entry.id, title: entry.title, kind: entry.kind } : entry;
}

function parseStoredEntry(value: string): StoredEntry {
  return JSON.parse(value) as StoredEntry;
}

function byteRange(value: string, size: number) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(value);
  if (!match || (!match[1] && !match[2])) return null;
  const suffix = !match[1];
  const first = match[1] ? Number(match[1]) : 0;
  const last = match[2] ? Number(match[2]) : size - 1;
  if (!Number.isSafeInteger(first) || !Number.isSafeInteger(last) || (suffix && last === 0)) return null;
  const start = suffix ? Math.max(size - last, 0) : first;
  const end = suffix ? size - 1 : Math.min(last, size - 1);
  return start < size && start <= end ? { start, end } : null;
}

export function registerVideoWallRoutes(app: FastifyInstance, {
  prisma, directory, requireAuth, requireMediaAuth, requireAdmin
}: {
  prisma: Pick<PrismaClient, "setting">;
  directory: string;
  requireAuth: preHandlerHookHandler;
  requireMediaAuth: preHandlerHookHandler;
  requireAdmin: preHandlerHookHandler;
}) {
  const seed = [screwtapeOverview, ...screwtapeEpisodes];
  const adminOptions = { preHandler: requireAdmin, config: { rateLimit: { max: 12, timeWindow: "1 minute" } } };

  async function findEntry(id: string) {
    const row = await prisma.setting.findUnique({ where: { key: prefix + id } });
    return row ? parseStoredEntry(row.value) : null;
  }

  async function saveEntry(entry: StoredEntry) {
    try {
      await prisma.setting.create({ data: { key: prefix + entry.id, value: JSON.stringify(entry) } });
      return entry;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        const previous = await findEntry(entry.id);
        if (previous) return previous;
      }
      throw error;
    }
  }

  app.get("/api/video-wall", { preHandler: requireAuth }, async (): Promise<VideoWallCatalog> => {
    const rows = await prisma.setting.findMany({
      where: { OR: [{ key: { startsWith: prefix } }, { key: featuredKey }] },
      orderBy: [{ updatedAt: "desc" }, { key: "asc" }],
      select: { key: true, value: true }
    });
    const saved = rows.find(row => row.key === featuredKey)?.value;
    const entries = [
      screwtapeOverview,
      ...rows.filter(row => row.key !== featuredKey).map(row => publicEntry(parseStoredEntry(row.value))),
      ...screwtapeEpisodes
    ];
    const featuredId = entries.find(entry => entry.id === saved)?.id ?? screwtapeOverview.id;
    return { entries, featuredId };
  });

  app.put("/api/admin/video-wall/featured", adminOptions, async (request, reply) => {
    const selection = featuredSchema.safeParse(request.body);
    if (!selection.success) return reply.code(400).send({ message: "请选择视频墙里的视频" });

    const { id } = selection.data;
    const entry = seed.find(item => item.id === id) ?? await findEntry(id);
    if (!entry) return reply.code(404).send({ message: "该视频已不在视频墙中" });

    const where = { key: featuredKey };
    const data = { value: entry.id };
    try {
      await prisma.setting.upsert({ where, create: { ...where, ...data }, update: data });
    } catch (error) {
      // MySQL can report a unique-key conflict if two admins create the first setting concurrently.
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") throw error;
      await prisma.setting.update({ where, data });
    }
    return { featuredId: entry.id };
  });

  app.post("/api/admin/video-wall/link", adminOptions, async (request, reply) => {
    const body = linkSchema.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ message: "请填写视频标题和链接" });
    const { title, url } = body.data;
    const videoId = youtubeVideoId(url);
    if (videoId) {
      const id = `youtube:${videoId}`;
      const seeded = seed.find(entry => entry.id === id);
      const entry = seeded ?? await saveEntry({ kind: "youtube", id, title, videoId });
      return { entry: publicEntry(entry) };
    }

    const href = URL.parse(url);
    if (href?.protocol !== "https:" || href.username || href.password || href.href.length > 2048) {
      return reply.code(400).send({ message: "请输入有效的 HTTPS 视频链接" });
    }
    const id = `link:${createHash("sha256").update(href.href).digest("hex").slice(0, 48)}`;
    const entry = await saveEntry({ kind: "external", id, title, url: href.href });
    return { entry: publicEntry(entry) };
  });

  app.put<{ Params: { id: string } }>("/api/admin/video-wall/upload/:id", adminOptions, async (request, reply) => {
    const id = uploadIdSchema.parse(request.params.id).toLowerCase();
    if (!request.isMultipart()) return reply.code(400).send({ message: "请选择要上传的视频文件" });
    const part = await request.file({
      limits: { fileSize: VIDEO_WALL_UPLOAD_LIMIT + 1, files: 1, fields: 1, fieldSize: 512 },
      throwFileSizeLimit: false
    });
    if (!part) return reply.code(400).send({ message: "请选择要上传的视频文件" });
    const field = part.fields.title;
    const title = titleSchema.safeParse(field && !Array.isArray(field) && field.type === "field" && !field.valueTruncated ? field.value : undefined);
    if (!title.success || part.fieldname !== "video") {
      part.file.resume();
      return reply.code(400).send({ message: "请填写视频标题并选择文件" });
    }

    const previous = await findEntry(id);
    if (previous) {
      part.file.resume();
      return { entry: publicEntry(previous) };
    }

    let file;
    try {
      file = await prepareVideoWallUpload(directory, part);
    } catch (error) {
      if (error instanceof VideoWallUploadError) return reply.code(error.status).send({ message: error.message });
      throw error;
    }

    let keep = false;
    try {
      const entry = await saveEntry({
        kind: "upload", id, title: title.data, storageId: file.storageId, format: file.format
      });
      keep = entry.kind === "upload" && entry.storageId === file.storageId;
      return { entry: publicEntry(entry) };
    } finally {
      if (!keep) await fs.rm(file.directory, { recursive: true, force: true });
    }
  });

  app.get<{ Params: { id: string; asset: string } }>("/api/video-wall/:id/:asset", {
    preHandler: requireMediaAuth, compress: false
  }, async (request, reply) => {
    const params = assetSchema.safeParse(request.params);
    if (!params.success) return reply.code(404).send();
    const entry = await findEntry(params.data.id);
    if (entry?.kind !== "upload") return reply.code(404).send();
    const name = params.data.asset === "poster" ? "poster.jpg" : `video.${entry.format}`;
    const target = path.join(directory, entry.storageId, name);
    const stat = await fs.stat(target).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") throw error;
      return null;
    });
    if (!stat?.isFile()) return reply.code(404).send();

    applyFileResponseHeaders(reply, name, false);
    if (name === "video.webm") reply.type("video/webm");
    if (applyFileValidation(request, reply, stat)) return reply.code(304).send();
    reply.header("Accept-Ranges", "bytes");
    const range = request.headers.range;
    if (!range) return reply.header("Content-Length", stat.size).send(createReadStream(target));
    const bounds = byteRange(range, stat.size);
    if (!bounds) return reply.code(416).header("Content-Range", `bytes */${stat.size}`).send();
    const { start, end } = bounds;
    return reply.code(206).header("Content-Range", `bytes ${start}-${end}/${stat.size}`)
      .header("Content-Length", end - start + 1).send(createReadStream(target, bounds));
  });
}
