import { z } from 'zod';

export const runRefSchema = z
  .object({
    itemType: z.string().describe("The item's item type."),
    flow: z.string().describe('The flow that asked for the run.'),
    step: z.string().describe('The step the run executes.'),
    key: z.string().describe('The key the flow gave the run, unique within the item.'),
  })
  .readonly()
  .describe('One run: one execution of a step for an item, under one key.');

export type RunRef = z.output<typeof runRefSchema>;

export const attemptRefSchema = runRefSchema
  .unwrap()
  .extend({
    attemptId: z
      .string()
      .describe(
        "Dispatch's id for the attempt, never reused. A consumer joins an attempt's facts on it.",
      ),
    attempt: z
      .number()
      .describe(
        "The number shown to people. It counts every claim under the key, a returned one included, and never repeats or restarts. The recipe's attempts are a separate count: the attempts that settled with no kept result since the last retry.",
      ),
  })
  .readonly()
  .describe("One worker's turn at a run: the run, and the attempt's identity.");

export type AttemptRef = z.output<typeof attemptRefSchema>;
