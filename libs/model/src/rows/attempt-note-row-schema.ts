import { z } from 'zod';
import type { AttemptNoteRow } from '../attempt-notes/types.ts';
import { brandSchemas } from './brand-schemas.ts';

export const attemptNoteRowSchema: z.ZodType<AttemptNoteRow> = z.object({
  attempt: brandSchemas.attemptId,
  seq: z.number().int().positive(),
  at: brandSchemas.instant,
  text: z.string().min(1),
});
