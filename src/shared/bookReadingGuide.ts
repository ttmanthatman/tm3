import { z } from "zod";

const summarySchema = z.object({
  blocks: z.array(z.number().int().nonnegative().max(100_000)).min(1).max(12)
    .refine(indices => indices.every((index, i) => i === 0 || index > indices[i - 1]!)),
  text: z.string().trim().min(1).max(240)
}).strict();

export const bookReadingGuideSchema = z.object({
  version: z.literal(1),
  sections: z.record(z.string().min(1).max(1000), z.array(summarySchema).max(10_000))
}).strict();

export type BookReadingGuide = z.infer<typeof bookReadingGuideSchema>;
