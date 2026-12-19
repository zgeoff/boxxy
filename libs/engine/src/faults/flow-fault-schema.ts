import { z } from 'zod';

const textsSchema = z.array(z.string()).readonly();

// an evaluator request that can pass its time limit while the server refreshes an item
export const timedRequestSchema = z.enum(['evaluate', 'route', 'order', 'fire']);

// `held` and `asked` in `key-reused`: the effect the key already names and the one the flow asked
// for, each `step <name>`, `filing` or `report <name>`
export const flowFaultSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('threw'), message: z.string() }).readonly(),

  // set by the server, never by `evaluate`: the request that passed its limit, or null when the
  // stored fault names none
  z
    .object({
      kind: z.literal('timed-out'),
      limitMs: z.number(),
      request: timedRequestSchema.nullable(),
    })
    .readonly(),

  // pending after the drain with no handle or message pending
  z.object({ kind: z.literal('foreign-await') }).readonly(),
  z
    .object({ kind: z.literal('key-reused'), key: z.string(), held: z.string(), asked: z.string() })
    .readonly(),
  z
    .object({
      kind: z.literal('input-refused'),
      key: z.string(),
      step: z.string(),
      issues: textsSchema,
    })
    .readonly(),
  z
    .object({
      kind: z.literal('report-refused'),
      key: z.string(),
      report: z.string(),
      issues: textsSchema,
    })
    .readonly(),

  // the item's fields
  z.object({ kind: z.literal('fields-refused'), issues: textsSchema }).readonly(),
  z
    .object({ kind: z.literal('continues-unknown'), key: z.string(), continues: z.string() })
    .readonly(),

  // its worker can't continue
  z.object({ kind: z.literal('cannot-continue'), key: z.string(), recipe: z.string() }).readonly(),

  // set by the refresh loop, which knows the version's item types
  z
    .object({ kind: z.literal('unknown-item-type'), key: z.string(), filedType: z.string() })
    .readonly(),

  // set by the refresh loop: the filed item's fields
  z.object({ kind: z.literal('filing-refused'), key: z.string(), issues: textsSchema }).readonly(),

  // a hold named a key to retry whose run holds no kept result
  z.object({ kind: z.literal('retry-without-result'), key: z.string() }).readonly(),

  // a source refused the payload an event carried
  z
    .object({ kind: z.literal('payload-refused'), source: z.string(), issues: textsSchema })
    .readonly(),

  // the evaluator exited, couldn't start, or couldn't load the bundle
  z.object({ kind: z.literal('evaluator-lost'), message: z.string() }).readonly(),

  // from the explorer alone: every run settled, and the flow neither ended, held nor asked for more
  z.object({ kind: z.literal('stuck'), path: textsSchema }).readonly(),
]);
