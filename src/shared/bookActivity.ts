// Coordinates are fractions of the entire publication, independent of screen size.
export type ReadingSpan = [number, number];
export type BookActivityBatch = { id: string; seconds: number; spans: ReadingSpan[] };
export type BookReaderStats = {
  id: number;
  displayName: string;
  username: string;
  seconds: number;
  spans: ReadingSpan[];
  lastPosition: number | null;
};

export function mergeReadingSpans(spans: ReadingSpan[]): ReadingSpan[] {
  const result: ReadingSpan[] = [];
  for (const [start, end] of [...spans].sort((a, b) => a[0] - b[0])) {
    const previous = result.at(-1);
    if (previous && previous[1] >= start) previous[1] = Math.max(previous[1], end);
    else result.push([start, end]);
  }
  return result;
}
