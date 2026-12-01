import { z } from 'zod';

// The acceptance list that a close-out sets: the text of each criterion, its tags and the CI
// check that proves it, which the settle numbers. Each tag must be one the rules file lists.
const tagsSchema = z.array(z.string().min(1));

export const acceptanceDraftSchema = z.array(
  z.object({
    text: z.string().min(1),
    tags: tagsSchema.exactOptional(),
    check: z.string().min(1).max(200).exactOptional(),
  }),
);
