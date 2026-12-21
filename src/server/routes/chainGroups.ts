import type { PrismaClient } from "@prisma/client";
import type { FastifyInstance, FastifyRequest, preHandlerHookHandler } from "fastify";
import { z } from "zod";
import { chainGroupRootIds, MAX_CHAIN_GROUP_SIZE, type ChainGroupPayload } from "../../shared/chainGroups.js";
import type { MessageDTO } from "../../shared/types.js";

type Auth = { accountId: number; actorId: number };
const idSchema = z.number().int().positive().max(2147483647);
const bodySchema = z.object({
  channelId: idSchema,
  messageIds: z.array(idSchema).min(2).max(100)
});

export function registerChainGroupRoutes(app: FastifyInstance, options: {
  prisma: PrismaClient;
  requireAuth: preHandlerHookHandler;
  canAccessChannel: (accountId: number, channelId: number) => Promise<boolean>;
  canWriteChannel: (accountId: number, channelId: number) => Promise<boolean>;
  hydrateMessage: (id: number, accountId: number) => Promise<MessageDTO | null>;
  publishGroup: (channelId: number, auth: Auth, payload: ChainGroupPayload, request: FastifyRequest) => Promise<MessageDTO | null>;
}) {
  const { prisma, requireAuth, canAccessChannel, canWriteChannel, hydrateMessage, publishGroup } = options;
  const authFor = (request: FastifyRequest) => (request as FastifyRequest & { auth: Auth }).auth;

  app.post("/api/chains/groups", { preHandler: requireAuth }, async (request, reply) => {
    const input = bodySchema.safeParse(request.body);
    if (!input.success) return reply.code(400).send({ message: "请选择要合并的接龙" });
    const auth = authFor(request);
    const { channelId, messageIds } = input.data;
    if (!await canWriteChannel(auth.accountId, channelId)) return reply.code(403).send({ message: "无权在此频道发言" });
    const ids = [...new Set(messageIds)];
    const chains = await prisma.message.findMany({
      where: { id: { in: ids }, channelId, type: "chain" },
      select: { id: true, chainRootId: true }
    });
    if (chains.length !== ids.length) return reply.code(400).send({ message: "选择中有已移除或不在此频道的接龙" });
    const rootByMessage = new Map(chains.map(chain => [chain.id, chain.chainRootId ?? chain.id]));
    const rootIds = [...new Set(ids.map(id => rootByMessage.get(id)!))];
    if (rootIds.length < 2 || rootIds.length > MAX_CHAIN_GROUP_SIZE) {
      return reply.code(400).send({ message: `请选择 2 至 ${MAX_CHAIN_GROUP_SIZE} 条不同的接龙` });
    }
    const rootCount = await prisma.message.count({ where: { id: { in: rootIds }, channelId, type: "chain" } });
    if (rootCount !== rootIds.length) return reply.code(400).send({ message: "有接龙已被移除，请重新选择" });
    return { message: await publishGroup(channelId, auth, { kind: "chain_group", rootIds }, request) };
  });

  app.get<{ Params: { messageId: string } }>("/api/chains/groups/:messageId", { preHandler: requireAuth }, async (request, reply) => {
    const id = idSchema.safeParse(Number(request.params.messageId));
    if (!id.success) return reply.code(400).send({ message: "接龙组合参数无效" });
    const auth = authFor(request);
    const group = await prisma.message.findUnique({
      where: { id: id.data }, select: { type: true, channelId: true, payload: true }
    });
    const rootIds = group?.type === "chat_record" ? chainGroupRootIds(group.payload) : [];
    if (!group || !rootIds.length || !await canAccessChannel(auth.accountId, group.channelId)) {
      return reply.code(404).send({ message: "接龙组合不存在" });
    }
    reply.header("Cache-Control", "private, no-store");
    const roots = await prisma.message.findMany({
      where: { id: { in: rootIds }, channelId: group.channelId, type: "chain" },
      select: { id: true }
    });
    const existing = new Set(roots.map(root => root.id));
    const entries = await Promise.all(rootIds.map(async rootId => {
      if (!existing.has(rootId)) return { rootId, message: null };
      const latest = await prisma.message.findFirst({
        where: { channelId: group.channelId, type: "chain", OR: [{ id: rootId }, { chainRootId: rootId }] },
        orderBy: { id: "desc" },
        select: { id: true }
      });
      const message = latest ? await hydrateMessage(latest.id, auth.accountId) : null;
      return { rootId, message: message?.type === "chain" ? message : null };
    }));
    return { entries };
  });
}
