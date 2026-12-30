import { stat } from "node:fs/promises";
import path from "node:path";
import { Prisma, type PrismaClient } from "@prisma/client";
import type { FastifyInstance, FastifyRequest, preHandlerHookHandler } from "fastify";
import sharp from "sharp";
import { z } from "zod";
import {
  CHAT_STICKER_MESSAGE_KIND,
  hiddenSharedChatStickerPrefix,
  MAX_CHAT_STICKER_BYTES,
  STICKER_ANIMATION_EXTENSION,
  type MessageStickerStatus,
  type SharedChatSticker
} from "../../shared/chatStickers.js";
import type { MessageDTO } from "../../shared/types.js";
import { hasPngAnimation } from "../imageProcessing.js";
import { stickerLabel } from "./chatStickers.js";

const paramsSchema = z.object({ messageId: z.coerce.number().int().positive().max(2147483647) });
const sourceScope = {
  type: "image",
  filePath: { not: null },
  channel: { kind: "standard", isPrivate: false, directKey: null }
} satisfies Prisma.MessageWhereInput;

type StickerSource = {
  id: number;
  filePath: string | null;
  fileName: string | null;
  payload: Prisma.JsonValue;
};
const sourceFields = { id: true, filePath: true, fileName: true, payload: true } as const;

function payloadObject(payload: Prisma.JsonValue) {
  return payload && typeof payload === "object" && !Array.isArray(payload) ? payload : {};
}

function savedAt(source: StickerSource) {
  const record = payloadObject(source.payload).sharedSticker;
  // Forwarded messages inherit the sticker appearance, while the original
  // message continues to own the shared collection entry.
  return record && typeof record === "object" && !Array.isArray(record)
    && record.sourceMessageId === source.id && typeof record.savedAt === "number" ? record.savedAt : 0;
}

async function isCollectibleAnimation(directory: string, source: StickerSource) {
  if (!source.fileName || !STICKER_ANIMATION_EXTENSION.test(source.fileName) || !source.filePath) return false;
  const filename = path.join(directory, path.basename(source.filePath));
  try {
    const file = await stat(filename);
    if (!file.isFile() || file.size > MAX_CHAT_STICKER_BYTES) return false;
    const { format, width, height, pageHeight, pages } = await sharp(filename, {
      failOn: "error", limitInputPixels: 40_000_000
    }).metadata();
    if (!width || !height || width > 2048 || (pageHeight ?? height) > 2048) return false;
    if (format === "png") return await hasPngAnimation(filename);
    return (format === "gif" || format === "webp") && (pages ?? 1) > 1;
  } catch {
    // The original may have expired or may be an unreadable legacy upload.
    return false;
  }
}

export function registerSharedChatStickerRoutes(app: FastifyInstance, options: {
  prisma: PrismaClient;
  uploadDirectory: string;
  requireAuth: preHandlerHookHandler;
  authFor: (request: FastifyRequest) => { accountId: number; isGuest?: boolean };
  hydrateMessage: (id: number, viewerAccountId?: number) => Promise<MessageDTO | null>;
  onShared: (messageId: number) => Promise<void>;
  onVisibilityChanged: (accountId: number) => void;
}) {
  const { prisma, uploadDirectory, requireAuth, authFor, hydrateMessage, onShared } = options;
  const requireMember: preHandlerHookHandler = async (request, reply) => {
    if (authFor(request).isGuest) return reply.code(403).send({ message: "请使用成员账号收藏表情" });
  };
  const routeOptions = { preHandler: [requireAuth, requireMember] };
  const findSource = (id: number) => prisma.message.findFirst({
    where: { id, ...sourceScope }, select: sourceFields
  });

  app.get("/api/chat-stickers/shared", routeOptions, async (request, reply) => {
    reply.header("Cache-Control", "private, no-store");
    const prefix = hiddenSharedChatStickerPrefix(authFor(request).accountId);
    const [sources, hiddenRows] = await Promise.all([
      prisma.message.findMany({
        where: { ...sourceScope, payload: { path: "$.sharedSticker.sourceMessageId", gt: 0 } },
        select: sourceFields
      }),
      prisma.setting.findMany({ where: { key: { startsWith: prefix } }, select: { key: true } })
    ]);
    const hidden = new Set(hiddenRows.map(({ key }) => key));
    const seen = new Set<string>();
    const stickers: SharedChatSticker[] = [];
    for (const source of sources.sort((left, right) => savedAt(right) - savedAt(left) || right.id - left.id)) {
      if (!source.filePath || !source.fileName || !savedAt(source) || seen.has(source.filePath)) continue;
      seen.add(source.filePath);
      if (hidden.has(prefix + source.id)) continue;
      stickers.push({
        id: `shared-${source.id}`, sourceMessageId: source.id,
        fileName: source.fileName, name: stickerLabel(source.fileName), savedAt: savedAt(source)
      });
    }
    return { stickers };
  });

  const messageRoute = "/api/chat-stickers/from-message/:messageId";
  app.delete(messageRoute, routeOptions, async (request, reply) => {
    const params = paramsSchema.safeParse(request.params);
    if (!params.success) return reply.code(400).send({ message: "无效的消息" });
    const source = await findSource(params.data.messageId);
    if (!source || !savedAt(source)) return reply.code(404).send({ message: "共享表情不存在" });
    const { accountId } = authFor(request);
    const key = hiddenSharedChatStickerPrefix(accountId) + source.id;
    await prisma.setting.upsert({ where: { key }, create: { key, value: "1" }, update: { value: "1" } });
    options.onVisibilityChanged(accountId);
    return reply.code(204).send();
  });

  app.get(messageRoute, routeOptions, async (request, reply) => {
    const params = paramsSchema.safeParse(request.params);
    if (!params.success) return reply.code(400).send({ message: "无效的消息" });
    reply.header("Cache-Control", "private, no-store");
    const source = await findSource(params.data.messageId);
    let status: MessageStickerStatus = "unavailable";
    if (source && await isCollectibleAnimation(uploadDirectory, source)) {
      const key = hiddenSharedChatStickerPrefix(authFor(request).accountId) + source.id;
      const hidden = savedAt(source) && await prisma.setting.findUnique({ where: { key }, select: { key: true } });
      status = savedAt(source) && !hidden ? "saved" : "available";
    }
    return { status };
  });

  app.put(messageRoute, routeOptions, async (request, reply) => {
    const params = paramsSchema.safeParse(request.params);
    if (!params.success) return reply.code(400).send({ message: "无效的消息" });
    const { messageId } = params.data;
    const source = await findSource(messageId);
    if (!source) return reply.code(404).send({ message: "公开频道内的图片消息不存在" });
    if (!(await isCollectibleAnimation(uploadDirectory, source))) {
      return reply.code(400).send({ message: "只可收藏不超过 4 MB、最长边不超过 2048 像素且仍可读取的动图" });
    }

    if (!savedAt(source)) {
      const updated = await prisma.message.updateMany({
        where: {
          ...sourceScope, id: messageId, filePath: source.filePath,
          payload: { equals: source.payload ?? Prisma.AnyNull }
        },
        data: {
          payload: {
            ...payloadObject(source.payload),
            kind: CHAT_STICKER_MESSAGE_KIND,
            sharedSticker: { sourceMessageId: messageId, savedAt: Date.now() }
          }
        }
      });
      if (updated.count) {
        await onShared(messageId).catch(error => request.log.warn({ error, messageId }, "shared sticker notification failed"));
      } else {
        const current = await findSource(messageId);
        if (!current || !savedAt(current)) return reply.code(409).send({ message: "消息已变更，请重新打开菜单" });
      }
    }
    const { accountId } = authFor(request);
    const key = hiddenSharedChatStickerPrefix(accountId) + messageId;
    const restored = await prisma.setting.deleteMany({ where: { key } });
    if (restored.count) options.onVisibilityChanged(accountId);
    const message = await hydrateMessage(messageId, accountId);
    if (!message || message.type !== "image") return reply.code(404).send({ message: "消息已移除" });
    return { message };
  });
}
