import { randomUUID } from "node:crypto";
import fs from "node:fs";
import { mkdir, open, readdir, rename, rm } from "node:fs/promises";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import type { FastifyInstance, FastifyRequest, preHandlerHookHandler } from "fastify";
import sharp from "sharp";
import type { ChatSticker } from "../../shared/chatStickers.js";
import { MAX_CHAT_STICKER_BYTES } from "../../shared/chatStickers.js";
import { hasPngAnimation } from "../imageProcessing.js";

const contentTypes = { gif: "image/gif", png: "image/png", webp: "image/webp" } as const;
const stickerNamePattern = /^\d{13}-[a-f0-9-]{36}_([^/\\\p{C}]{1,40})\.(gif|png|webp)$/u;
const collectionLimit = 200;
type Extension = keyof typeof contentTypes;
type Auth = { accountId: number; isGuest?: boolean };

function stickerFromFileName(fileName: string): ChatSticker | null {
  const match = stickerNamePattern.exec(fileName);
  return match ? { id: fileName, name: match[1], fileName: `${match[1]}.${match[2]}` } : null;
}

function stickerLabel(fileName: string): string {
  const base = fileName.split(/[\\/]/).at(-1) ?? "";
  const name = path.basename(base, path.extname(base)).replace(/\p{C}/gu, "").trim();
  // Keep the complete storage name within the filesystem's UTF-8 byte limit.
  return [...name].slice(0, 40).join("") || "动图";
}

function missingFile(error: unknown): boolean {
  return (error as NodeJS.ErrnoException | undefined)?.code === "ENOENT";
}

async function listStickers(directory: string): Promise<ChatSticker[]> {
  const entries = await readdir(directory, { withFileTypes: true }).catch(error => {
    if (missingFile(error)) return [];
    throw error;
  });
  return entries.flatMap(entry => {
    const sticker = entry.isFile() && stickerFromFileName(entry.name);
    return sticker ? [sticker] : [];
  }).sort((left, right) => right.id.localeCompare(left.id));
}

async function animatedImageExtension(filePath: string): Promise<Extension | null> {
  try {
    const { format, width, height, pageHeight, pages } = await sharp(filePath, { limitInputPixels: 40_000_000 }).metadata();
    if (!width || !height || width > 2048 || (pageHeight ?? height) > 2048) return null;
    if ((format === "gif" || format === "webp") && (pages ?? 1) > 1) return format;
    if (format === "png" && await hasPngAnimation(filePath)) return "png";
  } catch {
    return null; // Unrecognized or malformed image header.
  }
  return null;
}

export function registerChatStickerRoutes(app: FastifyInstance, options: {
  directory: string;
  requireAuth: preHandlerHookHandler;
  authFor: (request: FastifyRequest) => Auth;
}) {
  const { requireAuth, authFor } = options;
  const accountDirectory = (request: FastifyRequest) => path.join(options.directory, String(authFor(request).accountId));
  const requireMember: preHandlerHookHandler = async (request, reply) => {
    if (authFor(request).isGuest) return reply.code(403).send({ message: "请使用成员账号添加动图" });
  };
  const saving = new Set<string>();

  app.get("/api/chat-stickers", { preHandler: [requireAuth, requireMember] }, async (request, reply) => {
    reply.header("Cache-Control", "private, no-store");
    return { stickers: await listStickers(accountDirectory(request)) };
  });

  app.post("/api/chat-stickers", { preHandler: [requireAuth, requireMember] }, async (request, reply) => {
    const file = await request.file({ limits: { files: 1, fileSize: MAX_CHAT_STICKER_BYTES } });
    if (!file) return reply.code(400).send({ message: "请选择动图文件" });
    const directory = accountDirectory(request);
    await mkdir(directory, { recursive: true });
    const temporary = path.join(directory, `.${randomUUID()}.tmp`);
    try {
      await pipeline(file.file, fs.createWriteStream(temporary, { flags: "wx" }));
      if (file.file.truncated) return reply.code(413).send({ message: "单个动图最大 4 MB" });
      const ext = await animatedImageExtension(temporary);
      if (!ext) return reply.code(400).send({ message: "请选择尺寸不超过 2048 像素的 GIF、APNG 或 WebP 动图" });

      // Serialize the collection-size check and publication for each account.
      if (saving.has(directory)) return reply.code(409).send({ message: "正在保存另一张动图，请重试" });
      saving.add(directory);
      try {
        if ((await listStickers(directory)).length >= collectionLimit) {
          return reply.code(409).send({ message: `动图表情最多保存 ${collectionLimit} 张` });
        }
        const fileName = `${Date.now()}-${randomUUID()}_${stickerLabel(file.filename)}.${ext}`;
        await rename(temporary, path.join(directory, fileName));
        return reply.code(201).send({ sticker: stickerFromFileName(fileName) });
      } finally {
        saving.delete(directory);
      }
    } finally {
      await rm(temporary, { force: true });
    }
  });

  app.get<{ Params: { id: string } }>("/api/chat-stickers/:id/content",
    { preHandler: [requireAuth, requireMember] }, async (request, reply) => {
      const sticker = stickerFromFileName(request.params.id);
      if (!sticker) return reply.code(404).send({ message: "动图不存在" });
      const file = await open(path.join(accountDirectory(request), sticker.id), "r").catch(error => {
        if (missingFile(error)) return null;
        throw error;
      });
      if (!file) return reply.code(404).send({ message: "动图不存在" });
      const extension = path.extname(sticker.fileName).slice(1) as Extension;
      return reply.type(contentTypes[extension])
        .header("Cache-Control", "private, no-store")
        .header("X-Content-Type-Options", "nosniff")
        .header("Content-Security-Policy", "sandbox")
        .send(file.createReadStream());
    }
  );

  app.delete<{ Params: { id: string } }>("/api/chat-stickers/:id",
    { preHandler: [requireAuth, requireMember] }, async (request, reply) => {
      const sticker = stickerFromFileName(request.params.id);
      if (!sticker) return reply.code(404).send({ message: "动图不存在" });
      await rm(path.join(accountDirectory(request), sticker.id), { force: true });
      return reply.code(204).send();
    }
  );
}
