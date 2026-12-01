import { z } from 'zod';
import type { AttemptTranscriptRow } from '../transcripts/types.ts';
import { brandSchemas } from './brand-schemas.ts';

const count = z.number().int().nonnegative();

export const attemptTranscriptRowSchema: z.ZodType<AttemptTranscriptRow> = z.object({
  attempt: brandSchemas.attemptId,
  state: z.enum(['saved', 'missing']),
  path: z.string().min(1).nullable(),
  bytes: count.nullable(),
  rows: count.nullable(),
  savedAt: brandSchemas.instant.nullable(),
  error: z.string().nullable(),
});
