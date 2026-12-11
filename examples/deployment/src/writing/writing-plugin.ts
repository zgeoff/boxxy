import { defineFunction, definePlugin, defineProcess } from '@boxxy/kit';
import { z } from 'zod';
import { draft } from './draft.ts';
import { outline } from './outline.ts';
import { proofread } from './proofread.ts';

export const outlineFunction = defineFunction({
  name: 'outline-by-rule',
  step: outline,
  settings: z.object({ maxWords: z.number().int().positive() }),
  effects: 'read',
});

export const quickDraftFunction = defineFunction({
  name: 'quick-draft',
  step: draft,
  settings: z.object({}),
  effects: 'read',
});

export const proofreadFunction = defineFunction({
  name: 'proofread-by-rule',
  step: proofread,
  settings: z.object({ mark: z.string().min(1) }),
  effects: 'read',
});

export const carefulDraftProcess = defineProcess({
  name: 'careful-draft',
  step: draft,
  settings: z.object({}),
  effects: 'read',
});

// The example's own plug-in: invented writing steps that a function or a short command answers by
// rule, so no step needs a model or the network.
export const writingPlugin = definePlugin({
  name: 'writing',
  steps: [outline, draft, proofread],
  functions: [outlineFunction, quickDraftFunction, proofreadFunction],
  processes: [carefulDraftProcess],
});
