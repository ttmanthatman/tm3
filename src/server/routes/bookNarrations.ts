import path from "node:path";
import type { FastifyInstance, FastifyRequest, preHandlerHookHandler } from "fastify";
import { z } from "zod";
import { MUSIC_EXTENSIONS } from "../music.js";
import { narrationBookId, type createBookNarrations } from "../services/bookNarrations.js";

const maxAudioBytes = 100 * 1024 * 1024;
const bookParams = z.object({ id: narrationBookId });
const removal = z.object({ bookIds: z.array(z.number().int().positive().max(2147483647)).min(1).max(100) }).strict();

function byteRange(header: string, size: number) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header);
  if (!match || (!match[1] && !match[2])) return null;
  const suffix = !match[1];
  const start = suffix ? Math.max(0, size - Number(match[2])) : Number(match[1]);
  const end = suffix || !match[2] ? size - 1 : Math.min(size - 1, Number(match[2]));
  return Number.isSafeInteger(start) && Number.isSafeInteger(end) && start <= end && (!suffix || Number(match[2]) > 0)
    ? { start, end } : null;
}

export function registerBookNarrationRoutes(app: FastifyInstance, deps: {
  narrations: ReturnType<typeof createBookNarrations>;
  isAdmin(request: FastifyRequest): boolean;
  requireAuth: preHandlerHookHandler;
  requireMediaAuth: preHandlerHookHandler;
  requireAdmin: preHandlerHookHandler;
}) {
  const { narrations, isAdmin, requireAuth, requireMediaAuth, requireAdmin } = deps;

  app.get("/api/book-narrations", { preHandler: requireAuth }, async (request, reply) => {
    reply.header("Cache-Control", "private, no-store");
    return { success: true, narrations: await narrations.list(isAdmin(request)) };
  });

  app.get("/api/books/:id/narration/stream", { preHandler: requireMediaAuth }, async (request, reply) => {
    const { id } = bookParams.parse(request.params);
    const audio = await narrations.openAudio(id, isAdmin(request));
    if (!audio) return reply.code(404).send({ success: false, message: "图书解说已下架或被移除" });
    const { file, size, contentType } = audio;
    reply.header("Cache-Control", "private, no-store");
    reply.header("Cross-Origin-Resource-Policy", "same-origin");
    reply.header("X-Content-Type-Options", "nosniff");
    reply.header("Accept-Ranges", "bytes");
    const range = request.headers.range ? byteRange(request.headers.range, size) : null;
    if (request.headers.range && !range) {
      await file.close();
      return reply.code(416).header("Content-Range", `bytes */${size}`).send();
    }
    if (range) reply.code(206).header("Content-Range", `bytes ${range.start}-${range.end}/${size}`);
    return reply.type(contentType)
      .header("Content-Length", range ? range.end - range.start + 1 : size)
      .send(file.createReadStream(range ?? { start: 0 }));
  });

  app.put("/api/admin/books/:id/narration", { preHandler: requireAdmin }, async (request, reply) => {
    const { id } = bookParams.parse(request.params);
    const part = await request.file({ limits: { fileSize: maxAudioBytes, files: 1 }, throwFileSizeLimit: false });
    if (!part) return reply.code(400).send({ success: false, message: "请选择解说音频" });
    const extension = path.extname(part.filename).toLowerCase();
    if (!MUSIC_EXTENSIONS.has(extension)) {
      for await (const _chunk of part.file) { /* Drain the multipart request. */ }
      return reply.code(400).send({ success: false, message: "只支持 MP3 或 M4A 音频" });
    }
    const result = await narrations.replace(id, part.file, extension);
    if (result === "too_large") return reply.code(413).send({ success: false, message: "解说音频不能超过 100 MB" });
    if (result === "invalid") return reply.code(400).send({ success: false, message: "音频内容与文件格式不符" });
    if (result === "missing") return reply.code(404).send({ success: false, message: "图书不存在" });
    return { success: true };
  });

  app.post("/api/admin/book-narrations/remove", { preHandler: requireAdmin }, async (request) => {
    const { bookIds } = removal.parse(request.body);
    await narrations.remove([...new Set(bookIds)]);
    return { success: true };
  });
}
