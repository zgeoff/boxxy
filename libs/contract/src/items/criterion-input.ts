import { z } from 'zod';

const text50 = z.string().min(1).max(50);
const text1000 = z.string().min(1).max(1000);
const text200 = z.string().min(1).max(200);

// An entry that names the `id` of a criterion keeps that criterion's evidence; an entry with no
// `id` is a new criterion.
const criterionTags = z
  .array(text50)
  .max(10)
  .describe('Tags from the rules file; an unlisted tag is refused.');

export const criterionInput = z.object({
  id: z.string().min(1).max(64).optional().describe('The ID of an existing criterion to keep.'),
  text: text1000,
  tags: criterionTags
    .optional()
    .describe('The whole new tag list; left out, a kept criterion keeps its tags.'),
  check: text200
    .nullable()
    .optional()
    .describe(
      'The CI check run that proves the line, required at merge; left out, a kept criterion keeps its check, and null clears it.',
    ),
});

// a plain string is a line with no tags
export const criterionDraftInput = z.union([
  text1000,
  z.object({
    text: text1000,
    tags: criterionTags.optional(),
    check: text200
      .optional()
      .describe('The CI check run that proves the line: the build cites no evidence for it.'),
  }),
]);
