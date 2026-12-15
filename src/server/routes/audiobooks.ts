import { createReadStream, createWriteStream, promises as fs } from "node:fs";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import type { PrismaClient } from "@prisma/client";
import type { FastifyInstance, FastifyReply, FastifyRequest, preHandlerHookHandler } from "fastify";
import { z } from "zod";
import { audiobookDigest, audiobookPosition, MAX_AUDIOBOOK_SYNTHESIS_SELECTION, type ShelfAudiobookSynthesis } from "../../shared/audiobook.js";
import { MAX_BUNDLE_BYTES, exportAudiobook, importAudiobook, readAudiobookPlan, stageAudiobookBundle } from "../audiobooks/bundle.js";
import { audiobookSummary, createAudiobookImports } from "../audiobooks/imports.js";
import { createAudiobookLibrary } from "../audiobooks/library.js";
import { createAudiobookSynthesisPolicy } from "../audiobooks/synthesisPolicy.js";
import { AudiobookInputError, MAX_PLAN_BYTES } from "../audiobooks/source.js";
import { AudiobookProviderError } from "../audiobooks/doubao.js";

interface AudiobookRouteDeps {
  prisma: Pick<PrismaClient, "book" | "setting">;
  booksDir: string;
  directory: string;
  requireAuth: preHandlerHookHandler;
  requireAdmin: preHandlerHookHandler;
  authFor(request: FastifyRequest): { accountId: number; isGuest: boolean };
  synthesize?: Parameters<typeof createAudiobookLibrary>[2];
  loadApiKey?: Parameters<typeof createAudiobookLibrary>[3];
  loadProfile?: Parameters<typeof createAudiobookLibrary>[4];
}

const requestClip = z.strictObject({ position: audiobookPosition, planDigest: audiobookDigest.optional(), blockHash: audiobookDigest.optional() });
const changeSynthesis = z.strictObject({
  bookIds: z.array(z.number().int().positive().max(2147483647)).min(1).max(MAX_AUDIOBOOK_SYNTHESIS_SELECTION),
  enabled: z.boolean()
});

export function registerAudiobookRoutes(app: FastifyInstance, deps: AudiobookRouteDeps) {
  const library = createAudiobookLibrary(deps.booksDir, deps.directory, deps.synthesize, deps.loadApiKey, deps.loadProfile);
  const synthesis = createAudiobookSynthesisPolicy(deps.prisma.setting);
  let importing = false;
  const imports = createAudiobookImports(library);
  app.addHook("onClose", () => imports.close());

  const route = "/api/books/:id/audiobook";
  const adminRoute = "/api/admin/books/:id/audiobook";
  const shelfSynthesisRoute = "/api/admin/books/audiobook-synthesis";
  const admin = { preHandler: deps.requireAdmin };
  const authenticated = { preHandler: deps.requireAuth };
  const fail = (reply: FastifyReply, status: number, message: string) => reply.code(status).send({ success: false, message });

  async function shelfAudiobooks(ids?: number[]) {
    const candidates = await deps.prisma.book.findMany({
      where: { isPublished: true, deletedAt: null, publicationRevision: { not: null }, id: ids ? { in: ids } : undefined },
      select: { id: true, publicationRevision: true }
    });
    const available = await Promise.all(candidates.map(book => library.hasPlan(book.publicationRevision)));
    return candidates.filter((_, index) => available[index]).map(book => book.id);
  }

  app.get(shelfSynthesisRoute, admin, async (_request, reply) => {
    const [ids, globalStatus] = await Promise.all([shelfAudiobooks(), library.synthesisStatus()]);
    const enabled = await synthesis.enabledBooks(ids);
    const status: ShelfAudiobookSynthesis = { globalStatus, books: ids.map(id => ({ id, enabled: enabled.has(id) })) };
    return reply.header("Cache-Control", "private, no-store").send(status);
  });

  app.patch(shelfSynthesisRoute, admin, async (request, reply) => {
    const parsed = changeSynthesis.safeParse(request.body);
    if (!parsed.success) return fail(reply, 400, "请选择有效的有声书");
    const ids = [...new Set(parsed.data.bookIds)];
    if ((await shelfAudiobooks(ids)).length !== ids.length) return fail(reply, 409, "部分图书已下架或尚未绑定有声书，请刷新书架");
    await synthesis.setEnabled(ids, parsed.data.enabled);
    return { success: true };
  });

  async function findBook(request: FastifyRequest, reply: FastifyReply, forAdmin = false) {
    const params = z.object({ id: z.coerce.number().int().positive().max(2147483647) }).safeParse(request.params);
    if (!params.success) {
      fail(reply, 400, "无效的图书 ID");
      return null;
    }
    const book = await deps.prisma.book.findUnique({
      where: { id: params.data.id },
      select: { publicationRevision: true, fileName: true, title: true, isPublished: true, deletedAt: true }
    });
    if (!book || book.deletedAt || (!forAdmin && !book.isPublished)) {
      fail(reply, 404, "图书不存在");
      return null;
    }
    return { revision: book.publicationRevision, fileName: book.fileName, title: book.title, id: params.data.id };
  }

  app.get(route, authenticated, async (request, reply) => {
    const edition = await findBook(request, reply);
    if (!edition) return;
    const book = await library.index(edition);
    return reply.header("Cache-Control", "private, no-store").send({ ready: !!book?.segments.length, revision: edition.revision, planDigest: book?.planDigest ?? null });
  });

  app.get(`${route}/availability`, authenticated, async (request, reply) => {
    const edition = await findBook(request, reply);
    if (!edition) return;
    const query = z.strictObject({ section: z.string().min(1).max(1000) }).safeParse(request.query);
    if (!query.success) return fail(reply, 400, "无效的章节");
    const book = await library.index(edition);
    if (!book) return fail(reply, 404, "这本书尚未准备有声书");
    return reply.header("Cache-Control", "private, no-store").send(await library.availability(book, query.data.section));
  });

  app.post(`${route}/segments`, { ...authenticated, config: { rateLimit: { max: 90, timeWindow: "1 minute" } } }, async (request, reply) => {
    const edition = await findBook(request, reply);
    if (!edition) return;
    const parsed = requestClip.safeParse(request.body);
    if (!parsed.success) return fail(reply, 400, "无效的有声书请求，音色由角色自动确定");
    const book = await library.index(edition);
    if (!book) return fail(reply, 404, "这本书尚未导入审核过的有声书预处理文件");
    try {
      const { position, blockHash, planDigest } = parsed.data;
      if (planDigest && planDigest !== book.planDigest) return fail(reply, 409, "朗读文本已更新，请重新打开有声书");
      const clip = await library.getClip(book, position, blockHash, async () => {
        if (deps.authFor(request).isGuest) throw new AudiobookProviderError("这一段还没有音频，请正式账号先播放生成");
        if (!(await synthesis.enabledBooks([edition.id])).has(edition.id)) {
          throw new AudiobookProviderError("这一段还没有音频，这本书的语音合成已关闭");
        }
      });
      if (!clip) return fail(reply, 404, "这一段没有可朗读的正文");
      return reply.header("Cache-Control", "private, no-store").send(clip);
    } catch (cause) {
      if (cause instanceof AudiobookInputError) return fail(reply, 409, cause.message);
      if (cause instanceof AudiobookProviderError) return fail(reply, 503, cause.message);
      request.log.warn({ type: cause instanceof Error ? cause.name : "unknown" }, "Audiobook synthesis or cache failed");
      return fail(reply, 503, "有声书暂时无法播放，请稍后重试");
    }
  });

  app.get(`${route}/clips/:key`, authenticated, async (request, reply) => {
    const edition = await findBook(request, reply);
    if (!edition) return;
    const { key } = request.params as { key: string };
    if (!audiobookDigest.safeParse(key).success || !edition.revision) return fail(reply, 404, "找不到音频");
    const clip = await library.readClip(edition.revision, key);
    if (!clip) return fail(reply, 404, "找不到音频");
    return reply.header("Cache-Control", "private, no-store").type("audio/mpeg")
      .header("Content-Length", clip.meta.bytes).send(createReadStream(clip.audioPath));
  });

  app.get(adminRoute, admin, async (request, reply) => {
    const edition = await findBook(request, reply, true);
    if (!edition) return;
    const book = await library.index(edition);
    return reply.header("Cache-Control", "private, no-store").send({
      ready: !!book, title: edition.title, revision: edition.revision,
      synthesisEnabled: !!book && (await synthesis.enabledBooks([edition.id])).has(edition.id) && await library.synthesisStatus() === "enabled",
      ...await audiobookSummary(library, book)
    });
  });

  app.post(`${adminRoute}/bind`, admin, async (request, reply) => {
    const edition = await findBook(request, reply, true);
    if (!edition) return;
    const body = z.strictObject({ token: z.guid() }).safeParse(request.body);
    if (!body.success) return fail(reply, 400, "无效的导入预览");
    try {
      const result = await imports.bind(body.data.token, deps.authFor(request).accountId, edition.id, edition);
      if (!edition.revision) {
        const updated = await deps.prisma.book.updateMany({
          where: { id: edition.id, fileName: edition.fileName, publicationRevision: null, deletedAt: null },
          data: { publicationRevision: result.revision }
        });
        if (!updated.count) return fail(reply, 409, "图书已更新，请重新打开图书管理");
      }
      return { success: true, ...result };
    } catch (cause) {
      if (cause instanceof AudiobookInputError) return fail(reply, 409, cause.message);
      request.log.warn({ type: cause instanceof Error ? cause.name : "unknown" }, "Audiobook binding failed");
      return fail(reply, 503, "绑定暂时失败，请重试");
    }
  });

  app.delete(`${adminRoute}/preview/:token`, admin, async (request, reply) => {
    const edition = await findBook(request, reply, true);
    if (!edition) return;
    const token = z.guid().safeParse((request.params as { token: string }).token);
    if (!token.success) return fail(reply, 400, "无效的导入预览");
    try {
      await imports.cancel(token.data, deps.authFor(request).accountId, edition.id);
      return { success: true };
    } catch (cause) {
      if (cause instanceof AudiobookInputError) return fail(reply, 404, cause.message);
      throw cause;
    }
  });

  app.get(`${adminRoute}/export`, admin, async (request, reply) => {
    const edition = await findBook(request, reply, true);
    if (!edition) return;
    const book = await library.index(edition);
    if (!book) return fail(reply, 404, "此书尚未导入有声书预处理文件");
    return reply.header("Cache-Control", "private, no-store")
      .header("Content-Disposition", `attachment; filename="audiobook-${book.revision.slice(0, 12)}.zip"`)
      .type("application/zip").send(exportAudiobook(library, book));
  });

  const receiveImport = (preview: boolean) => async (request: FastifyRequest, reply: FastifyReply) => {
    const edition = await findBook(request, reply, true);
    if (!edition) return;
    if (!preview && !edition.revision) return fail(reply, 409, "请先上传预览并确认绑定，以校验此书版本");
    if (!request.isMultipart()) return fail(reply, 400, "请选择有声书文件");
    if (importing) return fail(reply, 409, "正在导入另一份有声书，请稍后重试");
    importing = true;
    let staging: string | undefined;
    try {
      const part = await request.file({ limits: { fileSize: MAX_BUNDLE_BYTES, files: 1, fields: 0, parts: 1 } });
      if (!part) return fail(reply, 400, "请选择有声书文件");
      const extension = path.extname(part.filename).toLowerCase();
      if (extension !== ".zip" && extension !== ".json") {
        part.file.resume();
        return fail(reply, 400, "请选择 ZIP 音频包或 JSON 预处理文件");
      }
      await fs.mkdir(library.directory, { recursive: true });
      staging = await fs.mkdtemp(path.join(library.directory, ".import-"));
      const upload = path.join(staging, `upload${extension}`);
      const limit = extension === ".json" ? MAX_PLAN_BYTES : MAX_BUNDLE_BYTES;
      let bytes = 0;
      await pipeline(part.file, async function* (input) {
        for await (const chunk of input) {
          bytes += Buffer.byteLength(chunk);
          if (bytes > limit) throw new AudiobookInputError("有声书文件超过大小上限");
          yield chunk;
        }
      }, createWriteStream(upload, { flags: "wx" }));
      if (part.file.truncated) return fail(reply, 413, "有声书文件超过大小上限");
      if (preview) {
        const staged = extension === ".zip" ? await stageAudiobookBundle(library, edition, upload, staging)
          : { book: await readAudiobookPlan(library, edition, await fs.readFile(upload, "utf8")), clips: [] };
        const result = await imports.preview(deps.authFor(request).accountId, edition.id, edition, staging, staged);
        staging = undefined;
        return { success: true, title: edition.title, ...result };
      }
      if (extension === ".zip") return { success: true, ...await importAudiobook(library, edition, upload, staging) };
      const book = await readAudiobookPlan(library, edition, await fs.readFile(upload, "utf8"));
      const current = await library.index(edition);
      if (current && JSON.stringify(current.plan) !== JSON.stringify(book.plan)) {
        return fail(reply, 409, "已有不同的预处理文件，请先预览并确认替换");
      }
      await library.writePlan(book);
      return { success: true, clips: 0, segments: book.segments.length };
    } catch (cause) {
      if (cause instanceof AudiobookInputError) return fail(reply, 400, cause.message);
      if ((cause as NodeJS.ErrnoException)?.code === "FST_REQ_FILE_TOO_LARGE") return fail(reply, 413, "有声书文件超过大小上限");
      request.log.warn({ type: cause instanceof Error ? cause.name : "unknown" }, "Audiobook import failed");
      return fail(reply, 400, "有声书文件无法导入，请核对文件格式和图书版本");
    } finally {
      importing = false;
      if (staging) await fs.rm(staging, { recursive: true, force: true });
    }
  };
  app.post(`${adminRoute}/preview`, admin, receiveImport(true));
  app.post(`${adminRoute}/import`, admin, receiveImport(false));
}
