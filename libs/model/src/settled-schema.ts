import { z } from 'zod';

export const settledSchema = z
  .discriminatedUnion('kind', [
    z
      .object({
        kind: z.literal('done'),
        outcome: z.string().describe("The step's outcome the attempt ended with."),
      })
      .readonly()
      .describe("The attempt ended with one of its step's outcomes."),
    z
      .object({
        kind: z.literal('failed'),
        cause: z.string().describe('Why the attempt failed.'),
      })
      .readonly()
      .describe('The attempt failed.'),
    z
      .object({ kind: z.literal('timed-out') })
      .readonly()
      .describe('The attempt ran out of time.'),
    z
      .object({ kind: z.literal('cancelled') })
      .readonly()
      .describe('The attempt was cancelled.'),
  ])
  .describe('How an attempt ended. A history entry holds the same value.');

export type Settled = z.output<typeof settledSchema>;
