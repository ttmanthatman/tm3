import { createWriteStream } from "node:fs";
import { mkdir, open, readdir, rename, rm } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";
import type { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { PrismaClient } from "@prisma/client";
import { z } from "zod";
import type { BookNarrationShare } from "../../shared/bookNarration.js";
import { isMusicFileHeader, isStoredMusicFile } from "../music.js";

export const narrationBookId = z.coerce.number().int().positive().max(2147483647);
const audioName = /^([a-f0-9-]{36}\.epub)\.audio$/;
const bookFields = { id: true, title: true, author: true } as const;

export class BookNarrationUnavailableError extends Error {}

export function createBookNarrations(prisma: Pick<PrismaClient, "book">, directory: string) {
  // The EPUB filename is generated on upload and remains stable across publish/restore.
  // A restored database can reuse numeric IDs, so do not use those IDs as storage keys.
  function audioPath(fileName: string) {
    const name = `${fileName}.audio`;
    if (!audioName.test(name)) throw new Error("Invalid stored book filename");
    return path.join(directory, name);
  }

  async function list(isAdmin: boolean) {
    const names = await readdir(directory, { withFileTypes: true }).catch(error => {
      if (error.code === "ENOENT") return [];
      throw error;
    });
    const fileNames = names.flatMap(entry => {
      const match = entry.isFile() && audioName.exec(entry.name);
      return match ? [match[1]] : [];
    });
    if (!fileNames.length) return [];
    const books = await prisma.book.findMany({
      where: { deletedAt: null, ...(isAdmin ? {} : { isPublished: true }), fileName: { in: fileNames } },
      select: { ...bookFields, isPublished: true }, orderBy: [{ title: "asc" }, { id: "asc" }]
    });
    return books.map(({ id, ...book }) => ({ ...book, bookId: id }));
  }

  async function findBook(bookId: number, isAdmin: boolean) {
    return prisma.book.findFirst({
      where: { id: bookId, deletedAt: null, ...(isAdmin ? {} : { isPublished: true }) },
      select: { ...bookFields, fileName: true }
    });
  }

  function openStoredAudio(fileName: string) {
    return open(audioPath(fileName), "r").catch(error => {
      if (error.code === "ENOENT") return null;
      throw error;
    });
  }

  async function openAudio(bookId: number, isAdmin: boolean) {
    const book = await findBook(bookId, isAdmin);
    if (!book) return null;
    const file = await openStoredAudio(book.fileName);
    if (!file) return null;
    try {
      const header = Buffer.alloc(12);
      const { bytesRead } = await file.read(header, 0, header.length, 0);
      const bytes = header.subarray(0, bytesRead);
      const contentType = isMusicFileHeader(bytes, ".mp3") ? "audio/mpeg"
        : isMusicFileHeader(bytes, ".m4a") ? "audio/mp4" : null;
      if (contentType) return { file, size: (await file.stat()).size, contentType };
    } catch (error) {
      await file.close();
      throw error;
    }
    await file.close();
    return null;
  }

  async function replace(bookId: number, audio: Readable & { truncated?: boolean }, extension: string) {
    await mkdir(directory, { recursive: true });
    const staged = path.join(directory, `.${bookId}-${randomUUID()}.tmp`);
    try {
      await pipeline(audio, createWriteStream(staged, { flags: "wx" }));
      if (audio.truncated) return "too_large";
      if (!isStoredMusicFile(staged, extension)) return "invalid";
      const book = await findBook(bookId, true);
      if (!book) return "missing";
      await rename(staged, audioPath(book.fileName));
      return "saved";
    } finally {
      await rm(staged, { force: true });
    }
  }

  async function remove(bookIds: number[]) {
    const books = await prisma.book.findMany({ where: { deletedAt: null, id: { in: bookIds } }, select: { fileName: true } });
    await Promise.all(books.map(book => rm(audioPath(book.fileName), { force: true })));
  }

  async function share(input: unknown): Promise<BookNarrationShare> {
    const { bookId, comment } = z.object({
      bookId: z.number().int().positive().max(2147483647),
      comment: z.string().trim().max(4000).optional()
    }).parse(input);
    const book = await findBook(bookId, false);
    const audio = book ? await openStoredAudio(book.fileName) : null;
    await audio?.close();
    if (!book || !audio) throw new BookNarrationUnavailableError("这本书的解说已经下架或被移除");
    return { kind: "book_narration", bookId, title: book.title, author: book.author, ...(comment ? { comment } : {}) };
  }

  return { list, openAudio, replace, remove, share };
}
