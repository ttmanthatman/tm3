import type { PrismaClient } from "@prisma/client";
import { z } from "zod";
import { mergeReadingSpans, type BookActivityBatch, type BookReaderStats } from "../../shared/bookActivity.js";

const fraction = z.number().min(0).max(1);
const span = z.tuple([fraction, fraction]).refine(([a, b]) => a < b);
export const activityBatch = z.object({
  id: z.uuid(), seconds: z.number().int().min(1).max(30), spans: z.array(span).min(1).max(64)
}).strict();
const aggregate = z.object({
  seconds: z.number().int().nonnegative(), spans: z.array(span),
  recent: z.array(z.uuid()), lastAt: z.number()
});
type Aggregate = z.infer<typeof aggregate>;

// At most 2,000 alternating runs fit in one TEXT row even after years of use.
export function accumulate(previous: Aggregate, input: BookActivityBatch, now: number): Aggregate {
  if (previous.recent.includes(input.id)) return previous;
  const elapsed = previous.lastAt ? Math.max(0, Math.round((now - previous.lastAt) / 1000)) : input.seconds;
  const spans = mergeReadingSpans([...previous.spans, ...input.spans.map(([start, end]): [number, number] =>
    [Math.floor(start * 4000) / 4000, Math.ceil(end * 4000) / 4000])]);
  return { seconds: previous.seconds + Math.min(elapsed, input.seconds), spans,
    recent: [...previous.recent.slice(-7), input.id], lastAt: now };
}

const prefix = (bookId: number) => `book.read.${bookId}.`;
export function createBookActivityService(prisma: PrismaClient) {
  async function record(bookId: number, accountId: number, input: BookActivityBatch) {
    const key = prefix(bookId) + accountId;
    await prisma.$transaction(async tx => {
      const empty: Aggregate = { seconds: 0, spans: [], recent: [], lastAt: 0 };
      // Take the row lock before merging reports from multiple devices.
      await tx.setting.upsert({ where: { key }, create: { key, value: JSON.stringify(empty) }, update: { key } });
      const row = await tx.setting.findUniqueOrThrow({ where: { key } });
      const current = aggregate.parse(JSON.parse(row.value));
      const next = accumulate(current, input, Date.now());
      if (next !== current) await tx.setting.update({ where: { key }, data: { value: JSON.stringify(next) } });
    });
  }
  async function readers(bookId: number): Promise<BookReaderStats[]> {
    const [rows, progress] = await Promise.all([
      prisma.setting.findMany({ where: { key: { startsWith: prefix(bookId) } }, select: { key: true, value: true } }),
      prisma.bookProgress.findMany({ where: { bookId }, select: { accountId: true, fraction: true } })
    ]);
    const positions = new Map(progress.map(row => [row.accountId, row.fraction]));
    const activity = new Map(rows.map(row => [Number(row.key.slice(prefix(bookId).length)), aggregate.parse(JSON.parse(row.value))]));
    const accounts = await prisma.account.findMany({
      where: { id: { in: [...new Set([...positions.keys(), ...activity.keys()])] } },
      select: { id: true, displayName: true, username: true }
    });
    return accounts.map(account => {
      const entry = activity.get(account.id);
      return { ...account, seconds: entry?.seconds ?? 0, spans: entry?.spans ?? [], lastPosition: positions.get(account.id) ?? null };
    }).sort((a, b) => b.seconds - a.seconds || a.id - b.id);
  }
  return { record, readers };
}
