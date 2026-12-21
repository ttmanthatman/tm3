import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { activityBatch, createBookActivityService } from "../services/bookActivity.js";
import type { BooksRouteDeps } from "./books.js";

export function registerBookActivityRoutes(app: FastifyInstance, { prisma, requireAdmin, requireAuth, authFor }: BooksRouteDeps) {
  const service = createBookActivityService(prisma);
  const params = z.object({ id: z.coerce.number().int().positive().max(2147483647) });
  app.post("/api/books/:id/activity", { preHandler: [requireAuth], bodyLimit: 8192 }, async (request, reply) => {
    const book = params.safeParse(request.params), body = activityBatch.safeParse(request.body);
    if (!book.success || !body.success) return reply.code(400).send({ message: "阅读记录无效" });
    const { id } = book.data;
    if (!await prisma.book.findFirst({ where: { id, deletedAt: null, ...(authFor(request).isAdmin ? {} : { isPublished: true }) }, select: { id: true } })) {
      return reply.code(404).send({ message: "图书不存在" });
    }
    await service.record(id, authFor(request).accountId, body.data);
    return { success: true };
  });
  app.get("/api/admin/books/:id/activity", { preHandler: [requireAdmin] }, async (request, reply) => {
    reply.header("Cache-Control", "private, no-store");
    const book = params.safeParse(request.params);
    if (!book.success) return reply.code(400).send({ message: "图书编号无效" });
    const { id } = book.data;
    if (!await prisma.book.findFirst({ where: { id, deletedAt: null }, select: { id: true } })) {
      return reply.code(404).send({ message: "图书不存在" });
    }
    return { readers: await service.readers(id) };
  });
}
