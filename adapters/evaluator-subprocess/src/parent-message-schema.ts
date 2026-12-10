import type { EvaluatorLoad, EvaluatorRequest } from '@boxxy/engine';
import { isRecord } from '@zgeoff/std';
import { z } from 'zod';

// What the server sends an evaluator: its bundle once, then one request at a time. Both ends are
// this package's code, so a payload is checked only as an object, and keeps its sender's type.
export const parentMessageSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('load'), load: z.custom<EvaluatorLoad>(isRecord) }),
  z.object({
    kind: z.literal('request'),
    id: z.number(),
    request: z.custom<EvaluatorRequest>(isRecord),
  }),
]);

export type ParentMessage = z.output<typeof parentMessageSchema>;
