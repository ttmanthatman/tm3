import type { FastifyInstance } from "fastify";
import { scoreEditionReader } from "../services/scoreEditions.js";
import { z } from "zod";
import type { AuthedMusicRequest, MusicRouteDependencies } from "./music.js";
import { pushOriginFromHeaders } from "../pushOrigin.js";
import {
  createMusicScoreShareService, musicScoreLibraryInclude, musicScoreReadStatus, MusicScoreShareError, serializeMusicScoreLibraryEntry
} from "../services/musicScoreLibrary.js";

type MusicScoreLibraryDependencies = Pick<MusicRouteDependencies,
  "prisma" | "requireAuth" | "canAccessChannel" | "canWriteChannel" | "isAudioFileName" | "musicScoreDir" | "uploadDir" | "emitMessage" | "sendMessagePush"
>;

export function registerMusicScoreLibraryRoutes(app: FastifyInstance, deps: MusicScoreLibraryDependencies) {
  const { prisma, requireAuth, canAccessChannel, canWriteChannel, isAudioFileName, emitMessage, sendMessagePush } = deps;
  const sharing = createMusicScoreShareService(prisma, { scores: deps.musicScoreDir, uploads: deps.uploadDir });
  const editions = scoreEditionReader(deps.musicScoreDir);
  const paramsSchema = z.object({ id: z.coerce.number().int().positive().safe() });

  app.get("/api/music/scores", { preHandler: requireAuth }, async (request, reply) => {
    const auth = (request as AuthedMusicRequest).auth;
    const { search } = z.object({ search: z.string().trim().max(200).default("") }).parse(request.query);
    const rows = await prisma.musicScore.findMany({
      where: search ? { OR: [{ title: { contains: search } }, { track: { fileName: { contains: search } } }] } : {},
      include: musicScoreLibraryInclude,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }]
    });
    const channelAccess = new Map<number, Promise<boolean>>();
    const access = (accountId: number, channelId: number) => {
      if (!channelAccess.has(channelId)) channelAccess.set(channelId, canAccessChannel(accountId, channelId));
      return channelAccess.get(channelId)!;
    };
    reply.header("Cache-Control", "private, no-store");
    const archive = await editions().catch(() => {
      request.log.warn("Score edition index unavailable");
      return undefined;
    });
    const scores = [];
    for (const row of rows) {
      if (await musicScoreReadStatus(auth, row, access, isAudioFileName) !== 200) continue;
      const score = serializeMusicScoreLibraryEntry(row);
      const edition = archive?.lookup(row);
      scores.push(edition ? { ...score, edition } : score);
    }
    return { scores };
  });

  app.get("/api/music/scores/:id", { preHandler: requireAuth }, async (request, reply) => {
    const auth = (request as AuthedMusicRequest).auth;
    const { id } = paramsSchema.parse(request.params);
    const score = await prisma.musicScore.findUnique({ where: { id }, include: musicScoreLibraryInclude });
    if (!score) return reply.code(404).send({ success: false, message: "歌谱不存在" });
    const status = await musicScoreReadStatus(auth, score, canAccessChannel, isAudioFileName);
    if (status !== 200) return reply.code(status).send({ success: false, message: status === 403 ? "无权查看歌谱" : "歌谱不存在" });
    return { score: serializeMusicScoreLibraryEntry(score) };
  });

  app.get("/api/music/scores/:id/edition/:format", { preHandler: requireAuth }, async (request, reply) => {
    const auth = (request as AuthedMusicRequest).auth;
    const { id, format } = paramsSchema.extend({ format: z.enum(["view", "master", "musicxml", "mid"]) }).parse(request.params);
    const score = await prisma.musicScore.findUnique({ where: { id }, include: musicScoreLibraryInclude });
    if (!score) return reply.code(404).send({ success: false, message: "歌谱不存在" });
    const status = await musicScoreReadStatus(auth, score, canAccessChannel, isAudioFileName);
    if (status !== 200) return reply.code(status).send({ success: false, message: status === 403 ? "无权查看歌谱" : "歌谱不存在" });
    reply.header("Cache-Control", "private, no-store");
    try {
      const archive = await editions();
      const member = archive?.lookup(score) && archive.zip.file(id + "/" + format);
      if (!member) return reply.code(404).send({ success: false, message: "没有匹配当前原谱的整理稿" });
      const data = await member.async("nodebuffer");
      if (format === "view") return reply.type("application/json").send(data);
      const ext = format === "master" ? "score.json" : format;
      return reply.header("Content-Disposition", `attachment; filename="${id}.${ext}"`).type("application/octet-stream").send(data);
    } catch {
      request.log.error({ scoreId: id }, "Score edition unavailable");
      return reply.code(503).send({ success: false, message: "暂时无法读取整理稿" });
    }
  });

  app.post("/api/music/scores/:id/share", { preHandler: requireAuth }, async (request, reply) => {
    const auth = (request as AuthedMusicRequest).auth;
    const { id } = paramsSchema.parse(request.params);
    const body = z.object({ channelId: z.number().int().positive().safe(), clientRequestId: z.guid() }).strict().parse(request.body);
    const score = await prisma.musicScore.findUnique({ where: { id }, include: musicScoreLibraryInclude });
    if (!score) return reply.code(404).send({ success: false, message: "歌谱不存在" });
    const status = await musicScoreReadStatus(auth, score, canAccessChannel, isAudioFileName);
    if (status !== 200) return reply.code(status).send({ success: false, message: status === 403 ? "无权查看歌谱" : "歌谱不存在" });
    const channel = await prisma.channel.findUnique({ where: { id: body.channelId }, select: { kind: true } });
    if (!channel || (channel.kind !== "standard" && channel.kind !== "direct")) return reply.code(400).send({ success: false, message: "歌谱只能分享到聊天频道或私聊" });
    if (!(await canWriteChannel(auth.accountId, body.channelId))) return reply.code(403).send({ success: false, message: "无权在所选聊天发言" });
    try {
      const result = await sharing.share({ score, actorId: auth.actorId, channelId: body.channelId, clientRequestId: body.clientRequestId });
      if (result.state === "created") {
        const origin = pushOriginFromHeaders(request.headers);
        for (const messageId of result.messageIds) {
          await emitMessage(messageId).catch((error) => request.log.warn({ error, messageId }, "score share emit failed"));
          void sendMessagePush(messageId, origin).catch((error) => request.log.warn({ error, messageId }, "score share push failed"));
        }
      }
      return { success: true, forwarded: result.messageIds.length, messageIds: result.messageIds, deduplicated: result.state === "replayed" };
    } catch (error) {
      if (error instanceof MusicScoreShareError) return reply.code(error.statusCode).send({ success: false, message: error.message });
      request.log.error({ error, scoreId: id }, "music score share failed");
      return reply.code(500).send({ success: false, message: "分享失败，请稍后重试" });
    }
  });
}
