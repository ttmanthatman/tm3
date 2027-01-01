import type { BibleFavoriteKeyDTO, BookDTO } from "@shared/types";
import { api } from "../../api";
import type { BookLocation } from "./bookReading";

// Each edition is keyed by the SHA-256 of the EPUB. Rows contain inclusive
// verse bounds, the fN.xhtml number and the zero-based paragraph in that file.
// Only addresses are bundled, never text from a reader's library.
type Edition = {
  revision: string;
  books: Partial<Record<string, Record<number, number[][]>>>;
};

export type CommentaryTarget = { revision: string; section: number; paragraph: number };

export async function commentaryTarget({ bookCode, chapter, verse }: BibleFavoriteKeyDTO): Promise<CommentaryTarget | null> {
  const editions: Edition[] = (await import("./wiersbeIndex.json")).default;
  for (const edition of editions) {
    const rows = edition.books[bookCode]?.[chapter];
    const row = rows?.find(([first, last]) => first <= verse && verse <= last);
    if (row) return { revision: edition.revision, section: row[2], paragraph: row[3] };
  }
  return null;
}

export async function findCommentary(verse: BibleFavoriteKeyDTO, signal: AbortSignal): Promise<BookLocation> {
  const target = await commentaryTarget(verse);
  if (!target) throw new Error("威尔斯比注释中暂无该节的专门讲解");
  const { books } = await api<{ books: BookDTO[] }>("/api/books", { signal });
  const book = books.find(item => item.isPublished !== false && item.publicationRevision === target.revision);
  if (!book) throw new Error("书架上暂时没有对应版本的威尔斯比注释");
  return { bookId: book.id, fraction: 0, commentary: target };
}

export function commentaryFraction(starts: number[], target: CommentaryTarget) {
  const index = target.section - 1;
  if (index < 0 || index + 1 >= starts.length) throw new Error("注释章节不存在");
  return (starts[index] + starts[index + 1]) / 2;
}

export function commentaryRange(doc: Document, target: CommentaryTarget): Range | null {
  const paragraph = doc.body.getElementsByTagName("p")[target.paragraph];
  if (!paragraph) return null;
  // Anchor to the first line even when the heading runs into a long paragraph.
  const walker = doc.createTreeWalker(paragraph, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.textContent ?? "";
    const start = text.search(/\S/u);
    if (start < 0) continue;
    const range = doc.createRange();
    range.setStart(node, start);
    range.setEnd(node, start + Array.from(text.slice(start)).slice(0, 24).join("").length);
    return range;
  }
  return null;
}
