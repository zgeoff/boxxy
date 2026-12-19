import { defineDeployment, defineItemType, definePool } from '@boxxy/kit';
import { reporterJsonlPlugin } from '@boxxy/reporter-jsonl';
import { z } from 'zod';
import { essayFlow } from './src/flows/essay-flow.ts';
import { memoFlow } from './src/flows/memo-flow.ts';
import { proofreadFlow } from './src/flows/proofread-flow.ts';
import { draft } from './src/writing/draft.ts';
import { outline } from './src/writing/outline.ts';
import { pitchSource } from './src/writing/pitch-source.ts';
import { proofread } from './src/writing/proofread.ts';
import { writingPlugin } from './src/writing/writing-plugin.ts';

export const essay = defineItemType({
  name: 'essay',
  schema: z.object({ topic: z.string().min(1), words: z.number().int().positive() }),
  flow: essayFlow,
});

export const proofreadItem = defineItemType({
  name: 'proofread',
  schema: z.object({ text: z.string() }),
  flow: proofreadFlow,
});

export const memo = defineItemType({
  name: 'memo',
  schema: z.object({ text: z.string().min(1) }),
  flow: memoFlow,
});

// The bundler loads the default export of this file as the deployment.
const deployment = defineDeployment({
  name: 'example',
  plugins: [writingPlugin, reporterJsonlPlugin],
  itemTypes: [essay, proofreadItem, memo],
  sources: [pitchSource],
  limits: [],
  pools: [
    definePool({
      name: 'writing',
      takes: { step: [outline, draft, proofread] },
      order: (run) => [run.wantedAt],
    }),
  ],
});

export default deployment;
