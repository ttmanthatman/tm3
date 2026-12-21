export interface BookNarration {
  bookId: number;
  title: string;
  author: string;
}

export interface BookNarrationEntry extends BookNarration {
  isPublished: boolean;
}

export interface BookNarrationShare extends BookNarration {
  kind: "book_narration";
  comment?: string;
}

export function bookNarrationShare(input: unknown): BookNarrationShare | null {
  if (!input || typeof input !== "object") return null;
  const value = input as Partial<BookNarrationShare>;
  if (value.kind !== "book_narration" || typeof value.bookId !== "number" ||
      !Number.isSafeInteger(value.bookId) || value.bookId <= 0 ||
      typeof value.title !== "string" || typeof value.author !== "string") return null;
  return {
    kind: value.kind,
    bookId: value.bookId,
    title: value.title,
    author: value.author,
    ...(typeof value.comment === "string" && value.comment ? { comment: value.comment } : {})
  };
}

export function bookNarrationLabel(book: BookNarration) {
  return `《${book.title}》解说`;
}
