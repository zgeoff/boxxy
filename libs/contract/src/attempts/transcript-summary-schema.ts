import { z } from 'zod';

const count = z.number().int().nonnegative().nullable();

// An attempt's transcript row without its file name; null before cleanup reaches it.
export const transcriptSummarySchema = z
  .object({
    state: z.enum(['saved', 'missing']),
    bytes: count,
    rows: count,
    savedAt: z.number().int().nonnegative().nullable(),
  })
  .nullable()
  .describe(
    "The transcript cleanup saved when it forgot the session: its state, the gzipped file's size, its message count, and when it was saved. Read it with attempt_transcript. Null until cleanup forgets the session.",
  );
