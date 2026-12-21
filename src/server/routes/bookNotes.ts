import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { bookNoteInputSchema, createBookNotesService } from "../services/bookNotes.js";
import type { BooksRouteDeps } from "./books.js";
import { bookNoteInputV2Schema, legacyBookNote } from "../../shared/bookNotes.js";

const bookParamsSchema = z.object({ id: z.coerce.number().int().positive().max(2147483647) });
const noteParamsSchema = bookParamsSchema.extend({ noteId: z.guid().transform((id) => id.toLowerCase()) });
const fail = (statusCode: number, message: string) => Object.assign(new Error(message), { statusCode });

export function registerBookNotesRoutes(app: FastifyInstance, deps: Pick<BooksRouteDeps, "prisma" | "requireAuth" | "authFor">) {
  const notes = createBookNotesService(deps.prisma);
  const preHandler = [deps.requireAuth];

  async function loadBook(id: number, isAdmin: boolean) {
    const book = await deps.prisma.book.findUnique({ where: { id }, select: { isPublished: true, deletedAt: true, id: true, title: true } });
    if (!book || book.deletedAt || (book.isPublished === false && !isAdmin)) throw fail(404, "图书不存在");
    return book;
  }

  app.get("/api/books/:id/notes", { preHandler }, async (request, reply) => {
    reply.header("Cache-Control", "private, no-store");
    const params = bookParamsSchema.safeParse(request.params);
    if (!params.success) throw fail(400, "图书编号无效");
    const book = await loadBook(params.data.id, deps.authFor(request).isAdmin);
    return { notes: (await notes.list(deps.authFor(request).accountId, book)).map(legacyBookNote) };
  });

  app.put("/api/books/:id/notes/:noteId", { preHandler, bodyLimit: 2 * 1024 * 1024 }, async (request, reply) => {
    reply.header("Cache-Control", "private, no-store");
    const params = noteParamsSchema.safeParse(request.params);
    const body = bookNoteInputSchema.safeParse(request.body);
    if (!params.success || !body.success) throw fail(400, "笔记信息无效");
    const book = await loadBook(params.data.id, deps.authFor(request).isAdmin);
    return { note: legacyBookNote(await notes.save(deps.authFor(request).accountId, book, params.data.noteId, body.data)) };
  });

  app.get("/api/books/:id/notes/v2", { preHandler }, async (request, reply) => {
    reply.header("Cache-Control", "private, no-store");
    const params = bookParamsSchema.safeParse(request.params);
    if (!params.success) throw fail(400, "图书编号无效");
    return { notes: await notes.list(deps.authFor(request).accountId, await loadBook(params.data.id, deps.authFor(request).isAdmin)) };
  });
  app.put("/api/books/:id/notes/v2/:noteId", { preHandler, bodyLimit: 2 * 1024 * 1024 }, async (request, reply) => {
    reply.header("Cache-Control", "private, no-store");
    const params = noteParamsSchema.safeParse(request.params), body = bookNoteInputV2Schema.safeParse(request.body);
    if (!params.success || !body.success) throw fail(400, "笔记信息无效");
    const { isAdmin } = deps.authFor(request);
    const book = await deps.prisma.book.findUnique({ where: { id: params.data.id }, select: { isPublished: true, deletedAt: true, id: true, title: true, publicationRevision: true } });
    if (!book || book.deletedAt || (book.isPublished === false && !isAdmin)) throw fail(404, "图书不存在");
    if (body.data.locator && (body.data.locator.bookId !== book.id || body.data.locator.publicationRevision !== book.publicationRevision)) throw fail(422, "图书版本不一致，请重新选择原文");
    return { note: await notes.save(deps.authFor(request).accountId, book, params.data.noteId, body.data) };
  });

  app.delete("/api/books/:id/notes/:noteId", { preHandler }, async (request, reply) => {
    reply.header("Cache-Control", "private, no-store");
    const params = noteParamsSchema.safeParse(request.params);
    if (!params.success) throw fail(400, "笔记编号无效");
    const book = await loadBook(params.data.id, deps.authFor(request).isAdmin);
    await notes.remove(deps.authFor(request).accountId, book.id, params.data.noteId);
    return { success: true };
  });
}
