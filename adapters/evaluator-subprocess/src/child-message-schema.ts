import type { EvaluatorReply } from '@boxxy/engine';
import { isRecord } from '@zgeoff/std';
import { z } from 'zod';

// What an evaluator sends the server: that its bundle is ready, then the reply to each request.
// Both ends are this package's code, so a reply is checked only as an object.
export const childMessageSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('ready') }),
  z.object({ kind: z.literal('reply'), id: z.number(), reply: z.custom<EvaluatorReply>(isRecord) }),
]);

export type ChildMessage = z.output<typeof childMessageSchema>;
