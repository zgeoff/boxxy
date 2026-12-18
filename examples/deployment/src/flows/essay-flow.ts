import { defineFlow, defineRecipe, end, first, fn, hold, proc } from '@boxxy/kit';
import { jsonlFile } from '@boxxy/reporter-jsonl';
import { z } from 'zod';
import { draft } from '../writing/draft.ts';
import { outline } from '../writing/outline.ts';
import {
  carefulDraftProcess,
  outlineFunction,
  quickDraftFunction,
} from '../writing/writing-plugin.ts';

const outlineV1 = defineRecipe(outline, {
  name: 'outline-v1',
  worker: fn(outlineFunction),
  settings: { maxWords: 2000 },
  attempts: 1,
  timeoutMinutes: 1,
});

const quickDraftV1 = defineRecipe(draft, {
  name: 'quick-draft-v1',
  worker: fn(quickDraftFunction),
  settings: {},
  attempts: 1,
  timeoutMinutes: 1,
});

const carefulDraftV1 = defineRecipe(draft, {
  name: 'careful-draft-v1',
  worker: proc(carefulDraftProcess),
  settings: {},
  attempts: 1,
  timeoutMinutes: 1,
});

const toFile = { via: jsonlFile, settings: {} };

// Outlines the essay, races a quick draft against a careful one, and files a proofread item for
// the draft that landed first. A refused outline holds the essay for its owner, who can edit the
// essay and retry the outline.
export const essayFlow = defineFlow({
  name: 'essay',
  input: z.object({ topic: z.string().min(1), words: z.number().int().positive() }),
  steps: { outline, quick: draft, careful: draft },
  recipes: { outline: outlineV1, quick: quickDraftV1, careful: carefulDraftV1 },
  reports: { published: z.object({ text: z.string(), proofread: z.string() }) },
  reporters: { published: toFile },
  facts: { 'item.ended': [toFile] },
  run: async (item, steps, tools) => {
    const topic = item.fields.topic;

    const outlined = await steps.outline.start('outline/1', { topic, words: item.fields.words });

    if (outlined.outcome === 'refused') {
      return hold(`outline refused: ${outlined.value.reason}`, { retry: 'outline/1' });
    }

    const sections = outlined.value.sections;
    const quick = steps.quick.start('draft/quick', { topic, sections });
    const careful = steps.careful.start('draft/careful', { topic, sections });

    const winner = await first([quick, careful]);

    // a cancel records nothing for the run that already landed
    quick.cancel();
    careful.cancel();

    const text = winner.result.value.text;

    // A filing binds to any item the store already holds under its key, so the key names the essay,
    // and no other essay's filing binds to this proofread.
    const proofread = await tools.items.file('proofread', `${item.key}/proofread`, {
      title: `Proofread: ${item.title}`,
      fields: { text },
    });

    tools.reports.published.send('published/1', { text, proofread: proofread.reason });

    return end('published', { text, proofread: proofread.reason });
  },
});
