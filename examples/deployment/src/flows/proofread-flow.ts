import { defineFlow, defineRecipe, end, fn } from '@boxxy/kit';
import { jsonlFile } from '@boxxy/reporter-jsonl';
import { z } from 'zod';
import { proofread } from '../writing/proofread.ts';
import { proofreadFunction } from '../writing/writing-plugin.ts';

const proofreadV1 = defineRecipe(proofread, {
  name: 'proofread-v1',
  worker: fn(proofreadFunction),
  settings: { mark: 'TODO' },
  attempts: 1,
  timeoutMinutes: 1,
});

// Proofreads one text and ends with the proofread's outcome, which the essay that filed it reads.
export const proofreadFlow = defineFlow({
  name: 'proofread',
  input: z.object({ text: z.string() }),
  steps: { proofread },
  recipes: { proofread: proofreadV1 },
  facts: { 'item.ended': [{ via: jsonlFile, settings: {} }] },
  run: async (item, steps) => {
    const read = await steps.proofread.start('proofread/1', { text: item.fields.text });

    return end(read.outcome, read.value);
  },
});
