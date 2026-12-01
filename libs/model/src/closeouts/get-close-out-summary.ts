import type { JsonValue } from '@boxxy/content-hash';
import { z } from 'zod';
import { frictionSchema } from './friction-schema.ts';
import type { CloseOut, Friction } from './types.ts';

const closeOutSummarySchema = z.object({
  result: z
    .object({ kind: z.string(), reason: z.string().optional(), question: z.string().optional() })
    .optional(),
  friction: z.array(frictionSchema).optional(),
});

export interface CloseOutSummary {
  readonly kind: string | null;

  // the reason, or the question, of a result that holds one
  readonly reason: string | null;
  readonly friction: readonly Friction[];
}

// The parts of a close-out that the session phase kinds share. A close-out of another shape, such
// as a review's reading, gives no kind, no reason and no friction.
export function getCloseOutSummary(closeOut: CloseOut | JsonValue): CloseOutSummary {
  const parsed = closeOutSummarySchema.safeParse(closeOut);
  const summary = parsed.success ? parsed.data : {};

  return {
    kind: summary.result?.kind ?? null,
    reason: summary.result?.reason ?? summary.result?.question ?? null,
    friction: summary.friction ?? [],
  };
}
