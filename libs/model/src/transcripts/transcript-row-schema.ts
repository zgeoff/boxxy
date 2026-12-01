import { z } from 'zod';
import type { TranscriptRow } from './types.ts';

// atc skips a log line over 1 MiB, so no text it sends is longer.
const textMaxChars = 1_048_576;
const toolSchema = z.object({ name: z.string().max(512), input: z.string().max(textMaxChars) });

export const transcriptRowSchema: z.ZodType<TranscriptRow> = z.object({
  role: z.enum(['user', 'assistant']),
  text: z.string().max(textMaxChars),
  tools: z.array(toolSchema).max(1000),
  at: z.number().nullable(),
});
