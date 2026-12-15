import { defineStep } from '@boxxy/kit';
import { z } from 'zod';

const notes = z.array(z.string()).min(1);

export const proofread = defineStep({
  name: 'proofread',
  input: z.object({ text: z.string() }),
  outcomes: {
    clean: z.object({}),
    marked: z.object({ notes }),
  },
});
