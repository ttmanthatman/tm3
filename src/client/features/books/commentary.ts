import type { BibleFavoriteKeyDTO, BookDTO } from "@shared/types";
import { api } from "../../api";
import type { BookLocation } from "./bookReading";

export const commentaries = [
  { id: "wiersbe", title: "威尔斯比圣经注释", scope: "新旧约", color: "#80613f" },
  { id: "newBible", title: "新圣经注释（21世纪版）", scope: "新旧约", color: "#09565b" },
  { id: "lifeApplication", title: "新约圣经生活应用注释", scope: "仅新约", color: "#9c3526" },
  { id: "background", title: "圣经背景注释", scope: "新旧约", color: "#514974" }
] as const;

export type Commentary = typeof commentaries[number];

export function commentaryPreference(id: string | null) {
  return commentaries.find(item => item.id === id) ?? commentaries[0];
}

// Each edition is keyed by the SHA-256 of the EPUB. Rows contain inclusive
// verse bounds, one-based spine position, zero-based paragraph and, for a
// heading embedded in a paragraph, its one-based position among matching elements.
type Edition = {
  revision: string;
  sections?: string[];
  books: Partial<Record<string, Record<number, number[][]>>>;
};

export type CommentaryTarget = {
  revision: string;
  section: number;
  sectionHref: string;
  paragraph: number;
  heading?: number;
  headingSelector?: "span.bold";
};

async function editions(id: Commentary["id"]): Promise<Edition[]> {
  switch (id) {
    case "wiersbe": return (await import("./wiersbeIndex.json")).default;
    case "newBible": return [(await import("./newBibleCommentaryIndex.json")).default];
    case "lifeApplication": return [(await import("./lifeApplicationIndex.json")).default];
    case "background": return (await import("./backgroundCommentaryIndex.json")).default;
  }
}

export async function commentaryTarget(
  { bookCode, chapter, verse }: BibleFavoriteKeyDTO,
  id: Commentary["id"] = "wiersbe"
): Promise<CommentaryTarget | null> {
  for (const edition of await editions(id)) {
    const rows = edition.books[bookCode]?.[chapter];
    const row = rows?.find(([first, last]) => first <= verse && verse <= last);
    if (!row) continue;
    const [, , section, paragraph, heading] = row;
    const sectionHref = edition.sections?.[section - 1] ?? (id === "wiersbe"
      ? `OEBPS/f${section}.xhtml`
      : `index_split_${String(section - 2).padStart(3, "0")}.html`);
    if (id === "background" && heading) {
      return { revision: edition.revision, section, sectionHref, paragraph, heading, headingSelector: "span.bold" };
    }
    return { revision: edition.revision, section, sectionHref, paragraph, heading };
  }
  return null;
}

export async function findCommentary(verse: BibleFavoriteKeyDTO, bookChoice: Commentary, signal: AbortSignal): Promise<BookLocation> {
  const target = await commentaryTarget(verse, bookChoice.id);
  if (!target) {
    if (bookChoice.id === "lifeApplication") throw new Error("生活应用注释仅收录新约，请长按「注释」切换注释书");
    throw new Error(`${bookChoice.title}中暂无该节的专门讲解，请长按「注释」切换注释书`);
  }
  const { books } = await api<{ books: BookDTO[] }>("/api/books", { signal });
  const book = books.find(item => item.isPublished !== false && item.publicationRevision === target.revision);
  if (!book) throw new Error(`书架上暂时没有对应版本的《${bookChoice.title}》`);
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
  const anchor = target.heading ? paragraph.querySelectorAll(target.headingSelector ?? "b")[target.heading - 1] : paragraph;
  if (!anchor) return null;
  // Anchor to the first line even when the heading runs into a long paragraph.
  const walker = doc.createTreeWalker(anchor, NodeFilter.SHOW_TEXT);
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
