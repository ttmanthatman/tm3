import { Prisma, type PrismaClient } from "@prisma/client";
import type { FastifyInstance, preHandlerHookHandler } from "fastify";
import { z } from "zod";
import { utcDateTimeSchema } from "../../shared/validation.js";
import { messageSearchCategories, type MessageSearchCategory } from "../../shared/messageSearch.js";

type AuthenticatedRequest = { auth: { accountId: number } };

const searchQuery = z.object({
  query: z.string().trim().max(100).default(""),
  category: z.enum(messageSearchCategories).default("all"),
  from: utcDateTimeSchema.optional(),
  until: utcDateTimeSchema.optional(),
  beforeId: z.coerce.number().int().positive().max(2147483647).optional(),
  beforeCreatedAt: utcDateTimeSchema.optional()
});

const videoFiles: Prisma.MessageWhereInput[] = [".mp4", ".m4v", ".mov"].map(endsWith => ({ fileName: { endsWith } }));
const audioFiles: Prisma.MessageWhereInput[] = [".mp3", ".m4a", ".wav", ".ogg", ".aac", ".webm", ".flac"]
  .map(endsWith => ({ fileName: { endsWith } }));

function categoryFilter(category: MessageSearchCategory, accountId: number): Prisma.MessageWhereInput {
  switch (category) {
    case "media": return { OR: [{ type: "image" }, { type: "file", OR: videoFiles }] };
    case "files": return { type: "file", NOT: { OR: [...videoFiles, ...audioFiles] } };
    case "links": return { OR: [{ content: { contains: "https://" } }, { content: { contains: "http://" } }] };
    case "music": return {
      OR: [
        { type: "music_playlist" },
        { type: "file", AND: [
          { OR: audioFiles },
          { OR: [
            { payload: { equals: Prisma.AnyNull } },
            { payload: { path: "$.kind", equals: "audio" } }
          ] }
        ] }
      ]
    };
    case "favorites": return { favorites: { some: { accountId } } };
    case "all": return {};
  }
}

export function registerMessageSearchRoutes(
  app: FastifyInstance,
  deps: { prisma: PrismaClient; requireAuth: preHandlerHookHandler }
) {
  app.get("/api/messages/search", { preHandler: deps.requireAuth }, async (request, reply) => {
    const auth = (request as typeof request & AuthenticatedRequest).auth;
    const parsed = searchQuery.safeParse(request.query);
    if (!parsed.success) return reply.code(400).send({ success: false, message: "搜索词无效" });
    const { query, category, from, until, beforeId, beforeCreatedAt } = parsed.data;
    if (!query && category === "all" && !from && !until) {
      return reply.code(400).send({ success: false, message: "请输入查找内容或选择分类" });
    }
    if (from && until && new Date(from) >= new Date(until)) {
      return reply.code(400).send({ success: false, message: "开始时间必须早于结束时间" });
    }
    if (Boolean(beforeId) !== Boolean(beforeCreatedAt)) {
      return reply.code(400).send({ success: false, message: "无效的查找分页" });
    }

    const account = await deps.prisma.account.findUnique({
      where: { id: auth.accountId },
      select: { isGuest: true, guestExpiresAt: true }
    });
    if (!account) return reply.code(401).send({ success: false, message: "登录状态已失效" });
    if (account.isGuest && (!account.guestExpiresAt || account.guestExpiresAt <= new Date())) {
      return { results: [], nextCursor: null };
    }

    const channelWhere: Prisma.ChannelWhereInput = account.isGuest
      ? {
          kind: "reception",
          receptionExpiresAt: { gt: new Date() },
          members: { some: { accountId: auth.accountId } }
        }
      : {
          kind: { not: "aiLounge" },
          OR: [
            { kind: "music" },
            { isPrivate: false, directKey: null },
            { members: { some: { accountId: auth.accountId } } }
          ]
        };
    const limit = 30;
    const cursorFilter: Prisma.MessageWhereInput = beforeId && beforeCreatedAt
      ? {
          OR: [
            { createdAt: { lt: new Date(beforeCreatedAt) } },
            { createdAt: new Date(beforeCreatedAt), id: { lt: beforeId } }
          ]
        }
      : {};
    const rows = await deps.prisma.message.findMany({
      where: {
        channel: { is: channelWhere },
        createdAt: { gte: from ? new Date(from) : undefined, lt: until ? new Date(until) : undefined },
        AND: [
          categoryFilter(category, auth.accountId),
          query ? { OR: [{ content: { contains: query } }, { fileName: { contains: query } }] } : {},
          cursorFilter
        ]
      },
      select: {
        id: true,
        channelId: true,
        content: true,
        createdAt: true,
        type: true,
        fileName: true,
        fileSize: true,
        channel: { select: { name: true } },
        sender: { select: { displayName: true } }
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: limit + 1
    });
    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    const results = page.map((message) => ({
      id: message.id,
      channelId: message.channelId,
      channelName: message.channel.name,
      senderName: message.sender.displayName,
      content: message.content || "",
      createdAt: message.createdAt.toISOString(),
      type: message.type,
      fileName: message.fileName,
      fileSize: message.fileSize
    }));
    const last = page.at(-1);
    return {
      results,
      nextCursor: hasMore && last ? { id: last.id, createdAt: last.createdAt.toISOString() } : null
    };
  });
}
