import { defineStep } from '@boxxy/kit';
import { z } from 'zod';

const sections = z.array(z.string()).min(1);

export const outline = defineStep({
  name: 'outline',
  input: z.object({ topic: z.string().min(1), words: z.number().int().positive() }),
  outcomes: {
    outlined: z.object({ sections }),
    refused: z.object({ reason: z.string() }),
  },
});
