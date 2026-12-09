import { z } from 'zod';
import { anyValueSchema } from './any-value-schema.ts';
import { stringRecordSchema } from './string-record-schema.ts';

export const ranWithSchema = z
  .object({
    recipe: z.string().describe('The name of the recipe the attempt ran on.'),
    recipeHash: z.string().describe("The hash over the recipe's worker, settings and rules."),
    worker: z.string().describe('The worker that ran the attempt.'),
    function: z
      .string()
      .nullable()
      .describe('The function or process that a recipe on `fn` or `proc` names, or null.'),
    inputs: stringRecordSchema
      .readonly()
      .describe(
        "Each deployment file the recipe's settings name, such as a prompt, by path and the content hash the version stored for it; and each pinned source, such as the skills source, at its pin.",
      ),
    input: anyValueSchema.describe('The step input the flow passed, whole.'),
  })
  .readonly()
  .describe(
    'Everything that decides how the attempt behaves. Prompts, skills and settings files go by version or hash; the step input goes in whole.',
  );

export type RanWith = z.output<typeof ranWithSchema>;
