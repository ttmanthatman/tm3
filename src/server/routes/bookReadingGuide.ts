import { readFile } from "node:fs/promises";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { bookReadingGuideSchema } from "../../shared/bookReadingGuide.js";
import { ROOT } from "../storageDirs.js";
import type { BooksRouteDeps } from "./books.js";

const paramsSchema = z.object({ id: z.coerce.number().int().positive().max(2147483647) });
const digestPattern = /^[a-f0-9]{64}$/;

export function registerBookReadingGuideRoute(
  app: FastifyInstance,
  { prisma, requireAuth, authFor, readingGuideDir = path.join(ROOT, "output", "book-reading-guides") }:
    Pick<BooksRouteDeps, "prisma" | "requireAuth" | "authFor" | "readingGuideDir">
) {
  app.get("/api/books/:id/reading-guide", { preHandler: [requireAuth] }, async (request, reply) => {
    reply.header("Cache-Control", "private, no-store");
    const params = paramsSchema.safeParse(request.params);
    if (!params.success) return reply.code(400).send({ success: false, message: "无效的图书 ID" });
    const book = await prisma.book.findUnique({
      where: { id: params.data.id },
      select: { isPublished: true, deletedAt: true, publicationRevision: true }
    });
    if (!book || book.deletedAt || (!book.isPublished && !authFor(request).isAdmin)) return reply.code(404).send({ success: false, message: "图书不存在" });
    const revision = book.publicationRevision;
    if (!revision || !digestPattern.test(revision)) return { guide: null };
    try {
      const text = await readFile(path.join(readingGuideDir, `${revision}.json`), "utf8");
      return { guide: bookReadingGuideSchema.parse(JSON.parse(text)) };
    } catch (cause) {
      if ((cause as NodeJS.ErrnoException).code === "ENOENT") return { guide: null };
      request.log.error({ bookId: params.data.id }, "Failed to load book reading guide");
      return reply.code(500).send({ success: false, message: "助读读取失败，请重试" });
    }
  });
}
