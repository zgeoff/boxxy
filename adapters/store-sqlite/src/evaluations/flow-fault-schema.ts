import type { FlowFault } from '@boxxy/engine';
import { z } from 'zod';

const stringsSchema = z.array(z.string());

// A timed-out fault stored with no request reads back with a null request.
export const flowFaultSchema: z.ZodType<FlowFault> = z.discriminatedUnion('kind', [
  // a server that stored a thrown message as it was, which could be any value, reads it as text
  z.object({ kind: z.literal('threw'), message: z.coerce.string() }),
  z.object({
    kind: z.literal('timed-out'),
    limitMs: z.number(),
    request: z.enum(['evaluate', 'route', 'order']).nullable().default(null),
  }),
  z.object({ kind: z.literal('foreign-await') }),
  z.object({
    kind: z.literal('key-reused'),
    key: z.string(),
    held: z.string(),
    asked: z.string(),
  }),
  z.object({
    kind: z.literal('input-refused'),
    key: z.string(),
    step: z.string(),
    issues: stringsSchema,
  }),
  z.object({
    kind: z.literal('report-refused'),
    key: z.string(),
    report: z.string(),
    issues: stringsSchema,
  }),
  z.object({ kind: z.literal('fields-refused'), issues: stringsSchema }),
  z.object({ kind: z.literal('continues-unknown'), key: z.string(), continues: z.string() }),
  z.object({ kind: z.literal('cannot-continue'), key: z.string(), recipe: z.string() }),
  z.object({ kind: z.literal('unknown-item-type'), key: z.string(), filedType: z.string() }),
  z.object({ kind: z.literal('filing-refused'), key: z.string(), issues: stringsSchema }),
  z.object({ kind: z.literal('stuck'), path: stringsSchema }),
]);
