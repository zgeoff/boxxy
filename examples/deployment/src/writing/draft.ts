import { defineStep } from '@boxxy/kit';
import { z } from 'zod';

const sections = z.array(z.string()).min(1);

export const draft = defineStep({
  name: 'draft',
  input: z.object({ topic: z.string().min(1), sections }),
  outcomes: { drafted: z.object({ text: z.string() }) },
});
