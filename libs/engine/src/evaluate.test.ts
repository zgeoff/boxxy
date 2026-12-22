import { expect, test } from 'bun:test';
import type { AnyFlow, AnyItemType } from '@boxxy/kit';
import { defineFlow, defineRecipe, defineStep, defineWorker, end, first, hold } from '@boxxy/kit';
import type { HistoryEntry } from '@boxxy/model';
import { z } from 'zod';
import { evaluate } from './evaluate.ts';
import type { GoingEffect, KeyReturns } from './types.ts';

interface EvaluateCase {
  readonly flow: AnyFlow;
  readonly history: readonly HistoryEntry[];
  readonly going?: readonly { readonly key: string; readonly effect: GoingEffect }[];
  readonly returned?: Readonly<Record<string, KeyReturns>>;
  readonly fields?: object;
  readonly itemSchema?: z.ZodObject;
  readonly drain?: () => Promise<void>;
}

function setupTest() {
  const draft = defineStep({
    name: 'draft',
    input: z.object({ brief: z.string().min(1) }),
    outcomes: {
      drafted: z.object({ text: z.string() }),
      rejected: z.object({ why: z.string() }),
    },
  });

  const check = defineStep({
    name: 'check',
    input: z.object({ text: z.string() }),
    outcomes: { passed: z.object({}) },
  });

  const writer = defineWorker({ name: 'writer', settings: z.object({}), can: { continue: true } });
  const checker = defineWorker({ name: 'checker', settings: z.object({}) });

  const draftV1 = defineRecipe(draft, {
    name: 'draft-v1',
    worker: writer,
    settings: {},
    attempts: 2,
    again: ['rejected'],
    timeoutMinutes: null,
  });

  const checkV1 = defineRecipe(check, {
    name: 'check-v1',
    worker: checker,
    settings: {},
    attempts: 1,
    timeoutMinutes: null,
  });

  const noteSchema = z.object({ brief: z.string() });

  const evaluateFlow = (evaluated: EvaluateCase) => {
    const itemType: AnyItemType = {
      name: 'note',
      schema: evaluated.itemSchema ?? noteSchema,
      flow: evaluated.flow,
    };

    return evaluate({
      flow: evaluated.flow,
      itemType,
      item: {
        key: 'note-1',
        type: 'note',
        title: 'A note',
        body: '',
        fields: evaluated.fields ?? { brief: 'Say hello' },
      },
      history: evaluated.history,
      going: evaluated.going ?? [],
      returned: evaluated.returned ?? {},
      drain:
        evaluated.drain ??
        (() =>
          new Promise<void>((resolve) => {
            setImmediate(resolve);
          })),
    });
  };

  return { draft, check, writer, draftV1, checkV1, evaluateFlow };
}

test('it makes the same calls and gives the same evaluation when replayed against the same history', async () => {
  const ctx = setupTest();
  const calls: string[] = [];

  const flow = defineFlow({
    name: 'write',
    input: z.object({ brief: z.string() }),
    steps: { draft: ctx.draft, check: ctx.check },
    recipes: { draft: ctx.draftV1, check: ctx.checkV1 },
    async run(item, steps) {
      calls.push('draft/1');

      const drafted = await steps.draft.start('draft/1', { brief: item.fields.brief });

      if (drafted.outcome !== 'drafted') {
        return hold(drafted.outcome);
      }

      calls.push('check/1');

      await steps.check.start('check/1', { text: drafted.value.text });

      calls.push('written');

      return end('written');
    },
  });

  const history: HistoryEntry[] = [
    {
      kind: 'attempt',
      sequence: 1,
      key: 'draft/1',
      step: 'draft',
      recipe: 'draft-v1',
      version: 'version-a',
      attemptId: 'attempt-a',
      attempt: 1,
      input: { brief: 'Say hello' },
      settled: { kind: 'done', outcome: 'drafted' },
      value: { text: 'Hello.' },
    },
  ];

  const earlier = await ctx.evaluateFlow({ flow, history });
  const later = await ctx.evaluateFlow({ flow, history });

  expect({ calls, later }).toStrictEqual({
    calls: ['draft/1', 'check/1', 'draft/1', 'check/1'],
    later: earlier,
  });
});

test('it asks for the run the history holds no result for, and waits on it', async () => {
  const ctx = setupTest();

  const flow = defineFlow({
    name: 'write',
    input: z.object({ brief: z.string() }),
    steps: { draft: ctx.draft, check: ctx.check },
    recipes: { draft: ctx.draftV1, check: ctx.checkV1 },
    async run(item, steps) {
      const drafted = await steps.draft.start('draft/1', { brief: item.fields.brief });

      if (drafted.outcome !== 'drafted') {
        return hold(drafted.outcome);
      }

      await steps.check.start(
        'check/1',
        { text: drafted.value.text },
        { fields: { lane: 'fast' } },
      );

      return end('written');
    },
  });

  const evaluation = await ctx.evaluateFlow({
    flow,
    history: [
      {
        kind: 'attempt',
        sequence: 1,
        key: 'draft/1',
        step: 'draft',
        recipe: 'draft-v1',
        version: 'version-a',
        attemptId: 'attempt-a',
        attempt: 1,
        input: { brief: 'Say hello' },
        settled: { kind: 'done', outcome: 'drafted' },
        value: { text: 'Hello.' },
      },
    ],
  });

  expect(evaluation).toStrictEqual({
    intents: [
      {
        kind: 'start',
        key: 'check/1',
        step: 'check',
        recipe: 'check-v1',
        state: 'wanted',
        input: { text: 'Hello.' },
        continues: null,
        fields: { lane: 'fast' },
      },
    ],
    verdict: { kind: 'waiting' },
    reads: ['draft/1', 'check/1'],
    awaits: [],
    faults: [],
  });
});

test('it faults with key-reused when a key the history holds for one step starts another', async () => {
  const ctx = setupTest();

  const flow = defineFlow({
    name: 'write',
    input: z.object({ brief: z.string() }),
    steps: { check: ctx.check },
    recipes: { check: ctx.checkV1 },
    run(_item, steps) {
      steps.check.start('draft/1', { text: 'Hello.' });
    },
  });

  const evaluation = await ctx.evaluateFlow({
    flow,
    history: [
      {
        kind: 'attempt',
        sequence: 1,
        key: 'draft/1',
        step: 'draft',
        recipe: 'draft-v1',
        version: 'version-a',
        attemptId: 'attempt-a',
        attempt: 1,
        input: { brief: 'Say hello' },
        settled: { kind: 'failed', cause: 'the host went away' },
        value: null,
      },
    ],
  });

  expect(evaluation).toStrictEqual({
    intents: [],
    verdict: { kind: 'hold', reason: 'flow fault', key: null },
    reads: ['draft/1'],
    awaits: [],
    faults: [{ kind: 'key-reused', key: 'draft/1', held: 'step draft', asked: 'step check' }],
  });
});

test('it faults with key-reused when a step starts under a key a going filing holds', async () => {
  const ctx = setupTest();

  const flow = defineFlow({
    name: 'write',
    input: z.object({ brief: z.string() }),
    steps: { draft: ctx.draft },
    recipes: { draft: ctx.draftV1 },
    run(item, steps) {
      steps.draft.start('part-1', { brief: item.fields.brief });
    },
  });

  const evaluation = await ctx.evaluateFlow({
    flow,
    history: [],
    going: [{ key: 'part-1', effect: { kind: 'file', itemType: 'idea' } }],
  });

  expect(evaluation).toStrictEqual({
    intents: [],
    verdict: { kind: 'hold', reason: 'flow fault', key: null },
    reads: ['part-1'],
    awaits: [],
    faults: [{ kind: 'key-reused', key: 'part-1', held: 'filing', asked: 'step draft' }],
  });
});

test('it faults with key-reused when one evaluation starts two steps under one key', async () => {
  const ctx = setupTest();

  const flow = defineFlow({
    name: 'write',
    input: z.object({ brief: z.string() }),
    steps: { draft: ctx.draft, check: ctx.check },
    recipes: { draft: ctx.draftV1, check: ctx.checkV1 },
    run(item, steps) {
      steps.draft.start('work/1', { brief: item.fields.brief });
      steps.check.start('work/1', { text: 'Hello.' });
    },
  });

  const evaluation = await ctx.evaluateFlow({ flow, history: [] });

  expect(evaluation).toStrictEqual({
    intents: [],
    verdict: { kind: 'hold', reason: 'flow fault', key: null },
    reads: ['work/1'],
    awaits: [],
    faults: [{ kind: 'key-reused', key: 'work/1', held: 'step draft', asked: 'step check' }],
  });
});

test('it returns the first handle for a second start of a key in one evaluation', async () => {
  const ctx = setupTest();
  const handles: unknown[] = [];

  const flow = defineFlow({
    name: 'write',
    input: z.object({ brief: z.string() }),
    steps: { draft: ctx.draft },
    recipes: { draft: ctx.draftV1 },
    run(item, steps) {
      handles.push(
        steps.draft.start('draft/1', { brief: item.fields.brief }),
        steps.draft.start('draft/1', { brief: 'Something else' }),
      );
    },
  });

  const evaluation = await ctx.evaluateFlow({ flow, history: [] });

  expect({ same: handles[0] === handles[1], evaluation }).toStrictEqual({
    same: true,
    evaluation: {
      intents: [
        {
          kind: 'start',
          key: 'draft/1',
          step: 'draft',
          recipe: 'draft-v1',
          state: 'wanted',
          input: { brief: 'Say hello' },
          continues: null,
          fields: {},
        },
      ],
      verdict: { kind: 'waiting' },
      reads: ['draft/1'],
      awaits: [],
      faults: [],
    },
  });
});

test('it settles a race on the run whose result landed first in the history', async () => {
  const ctx = setupTest();

  const flow = defineFlow({
    name: 'write',
    input: z.object({ brief: z.string() }),
    steps: { draft: ctx.draft },
    recipes: { draft: ctx.draftV1 },
    async run(item, steps) {
      const winner = await first([
        steps.draft.start('draft/a', { brief: item.fields.brief }),
        steps.draft.start('draft/b', { brief: item.fields.brief }),
      ]);

      return end(`won ${winner.index}`, winner.result);
    },
  });

  const evaluation = await ctx.evaluateFlow({
    flow,
    history: [
      {
        kind: 'attempt',
        sequence: 1,
        key: 'draft/b',
        step: 'draft',
        recipe: 'draft-v1',
        version: 'version-a',
        attemptId: 'attempt-b',
        attempt: 1,
        input: { brief: 'Say hello' },
        settled: { kind: 'done', outcome: 'drafted' },
        value: { text: 'Hi.' },
      },
      {
        kind: 'attempt',
        sequence: 2,
        key: 'draft/a',
        step: 'draft',
        recipe: 'draft-v1',
        version: 'version-a',
        attemptId: 'attempt-a',
        attempt: 1,
        input: { brief: 'Say hello' },
        settled: { kind: 'done', outcome: 'drafted' },
        value: { text: 'Hello.' },
      },
    ],
  });

  expect(evaluation).toStrictEqual({
    intents: [],
    verdict: {
      kind: 'end',
      reason: 'won 1',
      value: { outcome: 'drafted', value: { text: 'Hi.' } },
    },
    reads: ['draft/a', 'draft/b'],
    awaits: [],
    faults: [],
  });
});

test('it asks to cancel the losing run of a race', async () => {
  const ctx = setupTest();

  const flow = defineFlow({
    name: 'write',
    input: z.object({ brief: z.string() }),
    steps: { draft: ctx.draft },
    recipes: { draft: ctx.draftV1 },
    async run(item, steps) {
      const runs = [
        steps.draft.start('draft/a', { brief: item.fields.brief }),
        steps.draft.start('draft/b', { brief: item.fields.brief }),
      ] as const;

      const winner = await first(runs);

      runs[1 - winner.index]?.cancel();

      return end('drafted');
    },
  });

  const evaluation = await ctx.evaluateFlow({
    flow,
    history: [
      {
        kind: 'attempt',
        sequence: 1,
        key: 'draft/a',
        step: 'draft',
        recipe: 'draft-v1',
        version: 'version-a',
        attemptId: 'attempt-a',
        attempt: 1,
        input: { brief: 'Say hello' },
        settled: { kind: 'done', outcome: 'drafted' },
        value: { text: 'Hello.' },
      },
    ],
    going: [{ key: 'draft/b', effect: { kind: 'step', step: 'draft' } }],
  });

  expect(evaluation).toStrictEqual({
    intents: [
      {
        kind: 'start',
        key: 'draft/b',
        step: 'draft',
        recipe: 'draft-v1',
        state: 'going',
        input: { brief: 'Say hello' },
        continues: null,
        fields: {},
      },
      { kind: 'cancel', key: 'draft/b' },
    ],
    verdict: { kind: 'end', reason: 'drafted' },
    reads: ['draft/a', 'draft/b'],
    awaits: [],
    faults: [],
  });
});

test('it asks for no cancel of a run that holds a result', async () => {
  const ctx = setupTest();

  const flow = defineFlow({
    name: 'write',
    input: z.object({ brief: z.string() }),
    steps: { draft: ctx.draft },
    recipes: { draft: ctx.draftV1 },
    async run(item, steps) {
      const run = steps.draft.start('draft/1', { brief: item.fields.brief });

      await run;

      run.cancel();

      return end('drafted');
    },
  });

  const evaluation = await ctx.evaluateFlow({
    flow,
    history: [
      {
        kind: 'attempt',
        sequence: 1,
        key: 'draft/1',
        step: 'draft',
        recipe: 'draft-v1',
        version: 'version-a',
        attemptId: 'attempt-a',
        attempt: 1,
        input: { brief: 'Say hello' },
        settled: { kind: 'done', outcome: 'drafted' },
        value: { text: 'Hello.' },
      },
    ],
  });

  expect(evaluation).toStrictEqual({
    intents: [],
    verdict: { kind: 'end', reason: 'drafted' },
    reads: ['draft/1'],
    awaits: [],
    faults: [],
  });
});

test('it starts nothing under a key the history cancelled', async () => {
  const ctx = setupTest();
  const states: string[] = [];

  const flow = defineFlow({
    name: 'write',
    input: z.object({ brief: z.string() }),
    steps: { draft: ctx.draft },
    recipes: { draft: ctx.draftV1 },
    async run(item, steps) {
      const run = steps.draft.start('draft/1', { brief: item.fields.brief });

      states.push(run.state());
      run.cancel();

      await run;
    },
  });

  const evaluation = await ctx.evaluateFlow({
    flow,
    history: [{ kind: 'cancel', sequence: 1, key: 'draft/1', step: 'draft' }],
  });

  expect({ states, evaluation }).toStrictEqual({
    states: ['cancelled'],
    evaluation: {
      intents: [],
      verdict: { kind: 'hold', reason: 'nothing to wait for', key: null },
      reads: ['draft/1'],
      awaits: [],
      faults: [],
    },
  });
});

test('it gives the hold verdict a flow returns, and keeps the runs it started wanted', async () => {
  const ctx = setupTest();

  const flow = defineFlow({
    name: 'write',
    input: z.object({ brief: z.string() }),
    steps: { draft: ctx.draft },
    recipes: { draft: ctx.draftV1 },
    run(item, steps) {
      steps.draft.start('draft/1', { brief: item.fields.brief });

      return hold('waiting for a person');
    },
  });

  const evaluation = await ctx.evaluateFlow({ flow, history: [] });

  expect(evaluation).toStrictEqual({
    intents: [
      {
        kind: 'start',
        key: 'draft/1',
        step: 'draft',
        recipe: 'draft-v1',
        state: 'wanted',
        input: { brief: 'Say hello' },
        continues: null,
        fields: {},
      },
    ],
    verdict: { kind: 'hold', reason: 'waiting for a person', key: null },
    reads: ['draft/1'],
    awaits: [],
    faults: [],
  });
});

test('it gives the end verdict a flow returns, with its value', async () => {
  const ctx = setupTest();

  const flow = defineFlow({
    name: 'write',
    input: z.object({ brief: z.string() }),
    steps: {},
    recipes: {},
    run: () => end('written', { words: 3 }),
  });

  const evaluation = await ctx.evaluateFlow({ flow, history: [] });

  expect(evaluation).toStrictEqual({
    intents: [],
    verdict: { kind: 'end', reason: 'written', value: { words: 3 } },
    reads: [],
    awaits: [],
    faults: [],
  });
});

test('it gives an end verdict with no value when the flow ends with none', async () => {
  const ctx = setupTest();

  const flow = defineFlow({
    name: 'write',
    input: z.object({ brief: z.string() }),
    steps: {},
    recipes: {},
    run: () => end('written'),
  });

  const evaluation = await ctx.evaluateFlow({ flow, history: [] });

  expect(evaluation).toStrictEqual({
    intents: [],
    verdict: { kind: 'end', reason: 'written' },
    reads: [],
    awaits: [],
    faults: [],
  });
});

test('it ends an item the history closes without running its flow', async () => {
  const ctx = setupTest();
  const calls: string[] = [];

  const flow = defineFlow({
    name: 'write',
    input: z.object({ brief: z.string() }),
    steps: {},
    recipes: {},
    run: () => {
      calls.push('run');
    },
  });

  const evaluation = await ctx.evaluateFlow({
    flow,
    history: [{ kind: 'close', sequence: 1, reason: 'not needed' }],
  });

  expect({ calls, evaluation }).toStrictEqual({
    calls: [],
    evaluation: {
      intents: [],
      verdict: { kind: 'end', reason: 'not needed' },
      reads: [],
      awaits: [],
      faults: [],
    },
  });
});

test('it holds on the first used-up key when a waiting flow has nothing left to settle', async () => {
  const ctx = setupTest();

  const flow = defineFlow({
    name: 'write',
    input: z.object({ brief: z.string() }),
    steps: { draft: ctx.draft },
    recipes: { draft: ctx.draftV1 },
    async run(item, steps) {
      await steps.draft.start('draft/1', { brief: item.fields.brief });
    },
  });

  const evaluation = await ctx.evaluateFlow({
    flow,
    history: [
      {
        kind: 'attempt',
        sequence: 1,
        key: 'draft/1',
        step: 'draft',
        recipe: 'draft-v1',
        version: 'version-a',
        attemptId: 'attempt-a',
        attempt: 1,
        input: { brief: 'Say hello' },
        settled: { kind: 'failed', cause: 'the model refused' },
        value: null,
      },
      {
        kind: 'attempt',
        sequence: 2,
        key: 'draft/1',
        step: 'draft',
        recipe: 'draft-v1',
        version: 'version-a',
        attemptId: 'attempt-b',
        attempt: 2,
        input: { brief: 'Say hello' },
        settled: { kind: 'done', outcome: 'rejected' },
        value: { why: 'too short' },
      },
    ],
  });

  expect(evaluation).toStrictEqual({
    intents: [
      {
        kind: 'start',
        key: 'draft/1',
        step: 'draft',
        recipe: 'draft-v1',
        state: 'used-up',
        input: { brief: 'Say hello' },
        continues: null,
        fields: {},
      },
    ],
    verdict: { kind: 'hold', reason: 'attempts used up', key: 'draft/1' },
    reads: ['draft/1'],
    awaits: [],
    faults: [],
  });
});

test('it wants a used-up key again after a retry', async () => {
  const ctx = setupTest();

  const flow = defineFlow({
    name: 'write',
    input: z.object({ brief: z.string() }),
    steps: { draft: ctx.draft },
    recipes: { draft: ctx.draftV1 },
    async run(item, steps) {
      await steps.draft.start('draft/1', { brief: item.fields.brief });
    },
  });

  const evaluation = await ctx.evaluateFlow({
    flow,
    history: [
      {
        kind: 'attempt',
        sequence: 1,
        key: 'draft/1',
        step: 'draft',
        recipe: 'draft-v1',
        version: 'version-a',
        attemptId: 'attempt-a',
        attempt: 1,
        input: { brief: 'Say hello' },
        settled: { kind: 'failed', cause: 'the model refused' },
        value: null,
      },
      {
        kind: 'attempt',
        sequence: 2,
        key: 'draft/1',
        step: 'draft',
        recipe: 'draft-v1',
        version: 'version-a',
        attemptId: 'attempt-b',
        attempt: 2,
        input: { brief: 'Say hello' },
        settled: { kind: 'timed-out' },
        value: null,
      },
      { kind: 'retry', sequence: 3, key: 'draft/1' },
    ],
  });

  expect(evaluation).toStrictEqual({
    intents: [
      {
        kind: 'start',
        key: 'draft/1',
        step: 'draft',
        recipe: 'draft-v1',
        state: 'wanted',
        input: { brief: 'Say hello' },
        continues: null,
        fields: {},
      },
    ],
    verdict: { kind: 'waiting' },
    reads: ['draft/1'],
    awaits: [],
    faults: [],
  });
});

test('it holds on the key the flow names to retry', async () => {
  const ctx = setupTest();

  const flow = defineFlow({
    name: 'write',
    input: z.object({ brief: z.string() }),
    steps: { draft: ctx.draft },
    recipes: { draft: ctx.draftV1 },
    async run(item, steps) {
      const drafted = await steps.draft.start('draft/1', { brief: item.fields.brief });

      return hold(`draft ${drafted.outcome}`, { retry: 'draft/1' });
    },
  });

  const evaluation = await ctx.evaluateFlow({
    flow,
    history: [
      {
        kind: 'attempt',
        sequence: 1,
        key: 'draft/1',
        step: 'draft',
        recipe: 'draft-v1',
        version: 'version-a',
        attemptId: 'attempt-a',
        attempt: 1,
        input: { brief: 'Say hello' },
        settled: { kind: 'done', outcome: 'drafted' },
        value: { text: 'No.' },
      },
    ],
  });

  expect(evaluation).toStrictEqual({
    intents: [],
    verdict: { kind: 'hold', reason: 'draft drafted', key: 'draft/1' },
    reads: ['draft/1'],
    awaits: [],
    faults: [],
  });
});

test('it faults when a hold names a key to retry that never ran', async () => {
  const ctx = setupTest();

  const flow = defineFlow({
    name: 'write',
    input: z.object({ brief: z.string() }),
    steps: { draft: ctx.draft },
    recipes: { draft: ctx.draftV1 },
    run() {
      return hold('nothing drafted', { retry: 'draft/9' });
    },
  });

  const evaluation = await ctx.evaluateFlow({ flow, history: [] });

  expect(evaluation).toStrictEqual({
    intents: [],
    verdict: { kind: 'hold', reason: 'flow fault', key: null },
    reads: [],
    awaits: [],
    faults: [{ kind: 'retry-without-result', key: 'draft/9' }],
  });
});

test('it faults when a hold names a key to retry whose run is still going', async () => {
  const ctx = setupTest();

  const flow = defineFlow({
    name: 'write',
    input: z.object({ brief: z.string() }),
    steps: { draft: ctx.draft },
    recipes: { draft: ctx.draftV1 },
    run(item, steps) {
      steps.draft.start('draft/1', { brief: item.fields.brief });

      return hold('draft going', { retry: 'draft/1' });
    },
  });

  const evaluation = await ctx.evaluateFlow({
    flow,
    history: [],
    going: [{ key: 'draft/1', effect: { kind: 'step', step: 'draft' } }],
  });

  expect(evaluation).toStrictEqual({
    intents: [],
    verdict: { kind: 'hold', reason: 'flow fault', key: null },
    reads: ['draft/1'],
    awaits: [],
    faults: [{ kind: 'retry-without-result', key: 'draft/1' }],
  });
});

test('it faults when a hold names a key with a kept result and an attempt going', async () => {
  const ctx = setupTest();

  const flow = defineFlow({
    name: 'write',
    input: z.object({ brief: z.string() }),
    steps: { draft: ctx.draft },
    recipes: { draft: ctx.draftV1 },
    async run(item, steps) {
      const drafted = await steps.draft.start('draft/1', { brief: item.fields.brief });

      return hold(`draft ${drafted.outcome}`, { retry: 'draft/1' });
    },
  });

  const evaluation = await ctx.evaluateFlow({
    flow,
    history: [
      {
        kind: 'attempt',
        sequence: 1,
        key: 'draft/1',
        step: 'draft',
        recipe: 'draft-v1',
        version: 'version-a',
        attemptId: 'attempt-a',
        attempt: 1,
        input: { brief: 'Say hello' },
        settled: { kind: 'done', outcome: 'drafted' },
        value: { text: 'No.' },
      },
    ],
    going: [{ key: 'draft/1', effect: { kind: 'step', step: 'draft' } }],
  });

  expect(evaluation).toStrictEqual({
    intents: [],
    verdict: { kind: 'hold', reason: 'flow fault', key: null },
    reads: ['draft/1'],
    awaits: [],
    faults: [{ kind: 'retry-without-result', key: 'draft/1' }],
  });
});

test('it wants a key with a kept result again after a retry', async () => {
  const ctx = setupTest();

  const flow = defineFlow({
    name: 'write',
    input: z.object({ brief: z.string() }),
    steps: { draft: ctx.draft },
    recipes: { draft: ctx.draftV1 },
    async run(item, steps) {
      const drafted = await steps.draft.start('draft/1', { brief: item.fields.brief });

      return hold(`draft ${drafted.outcome}`, { retry: 'draft/1' });
    },
  });

  const evaluation = await ctx.evaluateFlow({
    flow,
    history: [
      {
        kind: 'attempt',
        sequence: 1,
        key: 'draft/1',
        step: 'draft',
        recipe: 'draft-v1',
        version: 'version-a',
        attemptId: 'attempt-a',
        attempt: 1,
        input: { brief: 'Say hello' },
        settled: { kind: 'done', outcome: 'drafted' },
        value: { text: 'No.' },
      },
      { kind: 'retry', sequence: 2, key: 'draft/1' },
    ],
  });

  expect(evaluation).toStrictEqual({
    intents: [
      {
        kind: 'start',
        key: 'draft/1',
        step: 'draft',
        recipe: 'draft-v1',
        state: 'wanted',
        input: { brief: 'Say hello' },
        continues: null,
        fields: {},
      },
    ],
    verdict: { kind: 'waiting' },
    reads: ['draft/1'],
    awaits: [],
    faults: [],
  });
});

test('it holds naming the newest return reason when a key reaches its recipe returnedMax', async () => {
  const ctx = setupTest();

  const draftOnce = defineRecipe(ctx.draft, {
    name: 'draft-once',
    worker: ctx.writer,
    settings: {},
    attempts: 2,
    returnedMax: 1,
    timeoutMinutes: null,
  });

  const flow = defineFlow({
    name: 'write',
    input: z.object({ brief: z.string() }),
    steps: { draft: ctx.draft },
    recipes: { draft: draftOnce },
    async run(item, steps) {
      await steps.draft.start('draft/1', { brief: item.fields.brief });
    },
  });

  const evaluation = await ctx.evaluateFlow({
    flow,
    history: [],
    returned: { 'draft/1': { count: 1, lastReason: 'host-unavailable' } },
  });

  expect(evaluation).toStrictEqual({
    intents: [
      {
        kind: 'start',
        key: 'draft/1',
        step: 'draft',
        recipe: 'draft-once',
        state: 'used-up',
        input: { brief: 'Say hello' },
        continues: null,
        fields: {},
      },
    ],
    verdict: { kind: 'hold', reason: 'returns used up: host-unavailable', key: 'draft/1' },
    reads: ['draft/1'],
    awaits: [],
    faults: [],
  });
});

test('it holds with returns used up and no reason when the newest return has none recorded', async () => {
  const ctx = setupTest();

  const draftOnce = defineRecipe(ctx.draft, {
    name: 'draft-once',
    worker: ctx.writer,
    settings: {},
    attempts: 2,
    returnedMax: 1,
    timeoutMinutes: null,
  });

  const flow = defineFlow({
    name: 'write',
    input: z.object({ brief: z.string() }),
    steps: { draft: ctx.draft },
    recipes: { draft: draftOnce },
    async run(item, steps) {
      await steps.draft.start('draft/1', { brief: item.fields.brief });
    },
  });

  const evaluation = await ctx.evaluateFlow({
    flow,
    history: [],
    returned: { 'draft/1': { count: 1, lastReason: null } },
  });

  expect(evaluation).toStrictEqual({
    intents: [
      {
        kind: 'start',
        key: 'draft/1',
        step: 'draft',
        recipe: 'draft-once',
        state: 'used-up',
        input: { brief: 'Say hello' },
        continues: null,
        fields: {},
      },
    ],
    verdict: { kind: 'hold', reason: 'returns used up', key: 'draft/1' },
    reads: ['draft/1'],
    awaits: [],
    faults: [],
  });
});

test('it wants a key whose returns are below its recipe returnedMax', async () => {
  const ctx = setupTest();

  const draftTwice = defineRecipe(ctx.draft, {
    name: 'draft-twice',
    worker: ctx.writer,
    settings: {},
    attempts: 2,
    returnedMax: 2,
    timeoutMinutes: null,
  });

  const flow = defineFlow({
    name: 'write',
    input: z.object({ brief: z.string() }),
    steps: { draft: ctx.draft },
    recipes: { draft: draftTwice },
    async run(item, steps) {
      await steps.draft.start('draft/1', { brief: item.fields.brief });
    },
  });

  const evaluation = await ctx.evaluateFlow({
    flow,
    history: [],
    returned: { 'draft/1': { count: 1, lastReason: 'capacity' } },
  });

  expect(evaluation).toStrictEqual({
    intents: [
      {
        kind: 'start',
        key: 'draft/1',
        step: 'draft',
        recipe: 'draft-twice',
        state: 'wanted',
        input: { brief: 'Say hello' },
        continues: null,
        fields: {},
      },
    ],
    verdict: { kind: 'waiting' },
    reads: ['draft/1'],
    awaits: [],
    faults: [],
  });
});

test('it holds with nothing to wait for when a flow returns nothing and started nothing open', async () => {
  const ctx = setupTest();

  const flow = defineFlow({
    name: 'write',
    input: z.object({ brief: z.string() }),
    steps: {},
    recipes: {},
    run: () => {},
  });

  const evaluation = await ctx.evaluateFlow({ flow, history: [] });

  expect(evaluation).toStrictEqual({
    intents: [],
    verdict: { kind: 'hold', reason: 'nothing to wait for', key: null },
    reads: [],
    awaits: [],
    faults: [],
  });
});

test('it faults with threw when the flow throws', async () => {
  const ctx = setupTest();

  const flow = defineFlow({
    name: 'write',
    input: z.object({ brief: z.string() }),
    steps: {},
    recipes: {},
    run: () => {
      throw new Error('the flow broke');
    },
  });

  const evaluation = await ctx.evaluateFlow({ flow, history: [] });

  expect(evaluation).toStrictEqual({
    intents: [],
    verdict: { kind: 'hold', reason: 'flow fault', key: null },
    reads: [],
    awaits: [],
    faults: [{ kind: 'threw', message: 'the flow broke' }],
  });
});

test('it faults with foreign-await when the flow asks for a message after the drain has ended', async () => {
  const ctx = setupTest();
  const drained = Promise.withResolvers<void>();

  const flow = defineFlow({
    name: 'land',
    input: z.object({ brief: z.string() }),
    steps: {},
    recipes: {},
    receives: { goAhead: z.object({ choice: z.enum(['merge', 'stop']) }) },
    async run(_item, _steps, tools) {
      await drained.promise;

      // the engine collects what the flow asked for within these two turns
      await Promise.resolve();
      await Promise.resolve();
      await tools.messages.next('goAhead');
    },
  });

  const evaluation = await ctx.evaluateFlow({
    flow,
    history: [],
    drain: () => {
      drained.resolve();

      return drained.promise;
    },
  });

  expect(evaluation).toStrictEqual({
    intents: [],
    verdict: { kind: 'hold', reason: 'flow fault', key: null },
    reads: [],
    awaits: [],
    faults: [{ kind: 'foreign-await' }],
  });
});

test('it faults with foreign-await when the flow waits on a promise the engine does not own', async () => {
  const ctx = setupTest();

  const flow = defineFlow({
    name: 'write',
    input: z.object({ brief: z.string() }),
    steps: {},
    recipes: {},
    async run() {
      await new Promise(() => {});
    },
  });

  const evaluation = await ctx.evaluateFlow({ flow, history: [] });

  expect(evaluation).toStrictEqual({
    intents: [],
    verdict: { kind: 'hold', reason: 'flow fault', key: null },
    reads: [],
    awaits: [],
    faults: [{ kind: 'foreign-await' }],
  });
});

test('it faults with input-refused when the step refuses the input', async () => {
  const ctx = setupTest();

  const flow = defineFlow({
    name: 'write',
    input: z.object({ brief: z.string() }),
    steps: { draft: ctx.draft },
    recipes: { draft: ctx.draftV1 },
    run(_item, steps) {
      steps.draft.start('draft/1', { brief: '' });
    },
  });

  const evaluation = await ctx.evaluateFlow({ flow, history: [] });

  expect(evaluation).toStrictEqual({
    intents: [],
    verdict: { kind: 'hold', reason: 'flow fault', key: null },
    reads: ['draft/1'],
    awaits: [],
    faults: [
      {
        kind: 'input-refused',
        key: 'draft/1',
        step: 'draft',
        issues: ['input.brief: Too small: expected string to have >=1 characters'],
      },
    ],
  });
});

test("it starts a run with the input as the step's input schema parsed it", async () => {
  const ctx = setupTest();

  const shout = defineStep({
    name: 'shout',
    input: z.object({ text: z.string().transform((text) => `${text}!`) }),
    outcomes: { shouted: z.object({}) },
  });

  const shoutV1 = defineRecipe(shout, {
    name: 'shout-v1',
    worker: defineWorker({ name: 'shouter', settings: z.object({}) }),
    settings: {},
    attempts: 1,
    timeoutMinutes: null,
  });

  const flow = defineFlow({
    name: 'write',
    input: z.object({ brief: z.string() }),
    steps: { shout },
    recipes: { shout: shoutV1 },
    run(_item, steps) {
      steps.shout.start('shout/1', { text: 'hi' });
    },
  });

  const evaluation = await ctx.evaluateFlow({ flow, history: [] });

  expect(evaluation).toStrictEqual({
    intents: [
      {
        kind: 'start',
        key: 'shout/1',
        step: 'shout',
        recipe: 'shout-v1',
        state: 'wanted',
        input: { text: 'hi!' },
        continues: null,
        fields: {},
      },
    ],
    verdict: { kind: 'waiting' },
    reads: ['shout/1'],
    awaits: [],
    faults: [],
  });
});

test('it faults with fields-refused when the item type refuses the item fields', async () => {
  const ctx = setupTest();

  const flow = defineFlow({
    name: 'write',
    input: z.object({ brief: z.string() }),
    steps: {},
    recipes: {},
    run: () => end('written'),
  });

  const evaluation = await ctx.evaluateFlow({ flow, history: [], fields: {} });

  expect(evaluation).toStrictEqual({
    intents: [],
    verdict: { kind: 'hold', reason: 'flow fault', key: null },
    reads: [],
    awaits: [],
    faults: [
      {
        kind: 'fields-refused',
        issues: ['fields.brief: Invalid input: expected string, received undefined'],
      },
    ],
  });
});

test('it faults with cannot-continue when the recipe worker cannot continue a session', async () => {
  const ctx = setupTest();

  const flow = defineFlow({
    name: 'write',
    input: z.object({ brief: z.string() }),
    steps: { check: ctx.check },
    recipes: { check: ctx.checkV1 },
    run(_item, steps) {
      steps.check.start('check/2', { text: 'Hello.' }, { continues: 'check/1' });
    },
  });

  const evaluation = await ctx.evaluateFlow({ flow, history: [] });

  expect(evaluation).toStrictEqual({
    intents: [],
    verdict: { kind: 'hold', reason: 'flow fault', key: null },
    reads: ['check/2'],
    awaits: [],
    faults: [{ kind: 'cannot-continue', key: 'check/2', recipe: 'check-v1' }],
  });
});

test('it records the key a run continues on a worker that can continue', async () => {
  const ctx = setupTest();

  const flow = defineFlow({
    name: 'write',
    input: z.object({ brief: z.string() }),
    steps: { draft: ctx.draft },
    recipes: { draft: ctx.draftV1 },
    run(item, steps) {
      steps.draft.start('draft/2', { brief: item.fields.brief }, { continues: 'draft/1' });
    },
  });

  const evaluation = await ctx.evaluateFlow({
    flow,
    history: [
      {
        kind: 'attempt',
        sequence: 1,
        key: 'draft/1',
        step: 'draft',
        recipe: 'draft-v1',
        version: 'version-a',
        attemptId: 'attempt-a',
        attempt: 1,
        input: { brief: 'Say hello' },
        settled: { kind: 'done', outcome: 'drafted' },
        value: { text: 'Hello.' },
      },
    ],
  });

  expect(evaluation).toStrictEqual({
    intents: [
      {
        kind: 'start',
        key: 'draft/2',
        step: 'draft',
        recipe: 'draft-v1',
        state: 'wanted',
        input: { brief: 'Say hello' },
        continues: 'draft/1',
        fields: {},
      },
    ],
    verdict: { kind: 'waiting' },
    reads: ['draft/2'],
    awaits: [],
    faults: [],
  });
});

test('it asks to file an item under the key the flow gives, and waits on it', async () => {
  const ctx = setupTest();

  const flow = defineFlow({
    name: 'write',
    input: z.object({ brief: z.string() }),
    steps: {},
    recipes: {},
    async run(item, _steps, tools) {
      await tools.items.file('idea', `${item.key}/part-1`, {
        title: 'A part',
        fields: { brief: item.fields.brief },
      });
    },
  });

  const evaluation = await ctx.evaluateFlow({ flow, history: [] });

  expect(evaluation).toStrictEqual({
    intents: [
      {
        kind: 'file',
        key: 'note-1/part-1',
        filing: {
          key: 'note-1/part-1',
          type: 'idea',
          title: 'A part',
          fields: { brief: 'Say hello' },
        },
      },
    ],
    verdict: { kind: 'waiting' },
    reads: ['note-1/part-1'],
    awaits: [],
    faults: [],
  });
});

test('it asks again for an item a going filing holds, and waits on it', async () => {
  const ctx = setupTest();

  const flow = defineFlow({
    name: 'write',
    input: z.object({ brief: z.string() }),
    steps: {},
    recipes: {},
    run(_item, _steps, tools) {
      const filed = tools.items.file('idea', 'part-1', { title: 'A part', fields: {} });

      return filed.state() === 'going' ? undefined : hold('not going');
    },
  });

  const evaluation = await ctx.evaluateFlow({
    flow,
    history: [],
    going: [{ key: 'part-1', effect: { kind: 'file', itemType: 'idea' } }],
  });

  expect(evaluation).toStrictEqual({
    intents: [
      {
        kind: 'file',
        key: 'part-1',
        filing: { key: 'part-1', type: 'idea', title: 'A part', fields: {} },
      },
    ],
    verdict: { kind: 'waiting' },
    reads: ['part-1'],
    awaits: [],
    faults: [],
  });
});

test('it resolves a filed item with the end the history holds, and files it no more', async () => {
  const ctx = setupTest();

  const flow = defineFlow({
    name: 'write',
    input: z.object({ brief: z.string() }),
    steps: {},
    recipes: {},
    async run(_item, _steps, tools) {
      const ended = await tools.items.file('idea', 'part-1', { title: 'A part', fields: {} });

      return end(`part ${ended.reason}`, ended.value);
    },
  });

  const evaluation = await ctx.evaluateFlow({
    flow,
    history: [
      {
        kind: 'filed-item-ended',
        sequence: 1,
        key: 'part-1',
        reason: 'written',
        value: { words: 120 },
      },
    ],
  });

  expect(evaluation).toStrictEqual({
    intents: [],
    verdict: { kind: 'end', reason: 'part written', value: { words: 120 } },
    reads: ['part-1'],
    awaits: [],
    faults: [],
  });
});

test('it faults with key-reused when a filing takes a key the history holds for a step', async () => {
  const ctx = setupTest();

  const flow = defineFlow({
    name: 'write',
    input: z.object({ brief: z.string() }),
    steps: {},
    recipes: {},
    run(_item, _steps, tools) {
      tools.items.file('idea', 'draft/1', { title: 'A part', fields: {} });
    },
  });

  const evaluation = await ctx.evaluateFlow({
    flow,
    history: [{ kind: 'cancel', sequence: 1, key: 'draft/1', step: 'draft' }],
  });

  expect(evaluation).toStrictEqual({
    intents: [],
    verdict: { kind: 'hold', reason: 'flow fault', key: null },
    reads: ['draft/1'],
    awaits: [],
    faults: [{ kind: 'key-reused', key: 'draft/1', held: 'step draft', asked: 'filing' }],
  });
});

test('it sends a report and waits on the message the history does not yet hold', async () => {
  const ctx = setupTest();

  const flow = defineFlow({
    name: 'land',
    input: z.object({ brief: z.string() }),
    steps: {},
    recipes: {},
    reports: { goAheadNeeded: z.object({ head: z.string() }) },
    receives: { goAhead: z.object({ choice: z.enum(['merge', 'stop']) }) },
    reporters: {
      goAheadNeeded: { via: { name: 'chat', settings: z.object({}) }, settings: {} },
    },
    async run(_item, _steps, tools) {
      tools.reports.goAheadNeeded.send('go-ahead/9f2c1ab', { head: '9f2c1ab' });

      const answer = await tools.messages.next('goAhead');

      return end(answer.value.choice, { by: answer.by });
    },
  });

  const evaluation = await ctx.evaluateFlow({ flow, history: [] });

  expect(evaluation).toStrictEqual({
    intents: [
      {
        kind: 'report',
        key: 'go-ahead/9f2c1ab',
        report: 'goAheadNeeded',
        value: { head: '9f2c1ab' },
      },
    ],
    verdict: { kind: 'waiting' },
    reads: ['go-ahead/9f2c1ab'],
    awaits: ['goAhead'],
    faults: [],
  });
});

test('it resumes with the value and sender of the message the history holds, and sends the report no more', async () => {
  const ctx = setupTest();

  const flow = defineFlow({
    name: 'land',
    input: z.object({ brief: z.string() }),
    steps: {},
    recipes: {},
    reports: { goAheadNeeded: z.object({ head: z.string() }) },
    receives: { goAhead: z.object({ choice: z.enum(['merge', 'stop']) }) },
    reporters: {
      goAheadNeeded: { via: { name: 'chat', settings: z.object({}) }, settings: {} },
    },
    async run(_item, _steps, tools) {
      tools.reports.goAheadNeeded.send('go-ahead/9f2c1ab', { head: '9f2c1ab' });

      const answer = await tools.messages.next('goAhead');

      return end(answer.value.choice, { by: answer.by });
    },
  });

  const evaluation = await ctx.evaluateFlow({
    flow,
    history: [
      { kind: 'report', sequence: 1, key: 'go-ahead/9f2c1ab', report: 'goAheadNeeded' },
      {
        kind: 'message',
        sequence: 2,
        name: 'goAhead',
        value: { choice: 'merge' },
        by: 'owner',
      },
    ],
  });

  expect(evaluation).toStrictEqual({
    intents: [],
    verdict: { kind: 'end', reason: 'merge', value: { by: 'owner' } },
    reads: ['go-ahead/9f2c1ab'],
    awaits: [],
    faults: [],
  });
});

test('it waits on a second call for a message when the history holds one of that name', async () => {
  const ctx = setupTest();

  const flow = defineFlow({
    name: 'land',
    input: z.object({ brief: z.string() }),
    steps: {},
    recipes: {},
    receives: { goAhead: z.object({ choice: z.enum(['merge', 'stop']) }) },
    async run(_item, _steps, tools) {
      const answer = await tools.messages.next('goAhead');

      if (answer.by !== 'owner') {
        await tools.messages.next('goAhead');
      }

      return end('merged');
    },
  });

  const evaluation = await ctx.evaluateFlow({
    flow,
    history: [
      {
        kind: 'message',
        sequence: 1,
        name: 'goAhead',
        value: { choice: 'merge' },
        by: 'agent-7',
      },
    ],
  });

  expect(evaluation).toStrictEqual({
    intents: [],
    verdict: { kind: 'waiting' },
    reads: [],
    awaits: ['goAhead'],
    faults: [],
  });
});

test('it faults with report-refused when a report value breaks its schema', async () => {
  const ctx = setupTest();

  const flow = defineFlow({
    name: 'land',
    input: z.object({ brief: z.string() }),
    steps: {},
    recipes: {},
    reports: { landed: z.object({ commit: z.string().length(7) }) },
    reporters: { landed: { via: { name: 'chat', settings: z.object({}) }, settings: {} } },
    run(_item, _steps, tools) {
      tools.reports.landed.send('landed', { commit: 'abc' });

      return end('merged');
    },
  });

  const evaluation = await ctx.evaluateFlow({ flow, history: [] });

  expect(evaluation).toStrictEqual({
    intents: [],
    verdict: { kind: 'hold', reason: 'flow fault', key: null },
    reads: ['landed'],
    awaits: [],
    faults: [
      {
        kind: 'report-refused',
        key: 'landed',
        report: 'landed',
        issues: ['value.commit: Too small: expected string to have exactly 7 characters'],
      },
    ],
  });
});

test('it sends a report whose schema refines the value asynchronously, in the order the flow sent it', async () => {
  const ctx = setupTest();

  const flow = defineFlow({
    name: 'land',
    input: z.object({ brief: z.string() }),
    steps: {},
    recipes: {},
    reports: {
      landed: z.object({
        commit: z.string().refine((commit) => Promise.resolve(commit.length === 7)),
      }),
    },
    reporters: { landed: { via: { name: 'chat', settings: z.object({}) }, settings: {} } },
    run(_item, _steps, tools) {
      tools.reports.landed.send('landed', { commit: '9f2c1ab' });
      tools.items.file('idea', 'part-1', { title: 'A part', fields: {} });
    },
  });

  const evaluation = await ctx.evaluateFlow({ flow, history: [] });

  expect(evaluation).toStrictEqual({
    intents: [
      { kind: 'report', key: 'landed', report: 'landed', value: { commit: '9f2c1ab' } },
      {
        kind: 'file',
        key: 'part-1',
        filing: { key: 'part-1', type: 'idea', title: 'A part', fields: {} },
      },
    ],
    verdict: { kind: 'waiting' },
    reads: ['landed', 'part-1'],
    awaits: [],
    faults: [],
  });
});

test('it faults with report-refused when an async refinement refuses a report value', async () => {
  const ctx = setupTest();

  const flow = defineFlow({
    name: 'land',
    input: z.object({ brief: z.string() }),
    steps: {},
    recipes: {},
    reports: {
      landed: z.object({
        commit: z
          .string()
          .refine((commit) => Promise.resolve(commit.length === 7), 'Not a short hash'),
      }),
    },
    reporters: { landed: { via: { name: 'chat', settings: z.object({}) }, settings: {} } },
    run(_item, _steps, tools) {
      tools.reports.landed.send('landed', { commit: 'abc' });

      return end('merged');
    },
  });

  const evaluation = await ctx.evaluateFlow({ flow, history: [] });

  expect(evaluation).toStrictEqual({
    intents: [],
    verdict: { kind: 'hold', reason: 'flow fault', key: null },
    reads: ['landed'],
    awaits: [],
    faults: [
      {
        kind: 'report-refused',
        key: 'landed',
        report: 'landed',
        issues: ['value.commit: Not a short hash'],
      },
    ],
  });
});

test('it sends a report value as the flow sent it when the flow changes the value afterwards', async () => {
  const ctx = setupTest();

  const flow = defineFlow({
    name: 'land',
    input: z.object({ brief: z.string() }),
    steps: {},
    recipes: {},
    reports: {
      checked: z.object({
        payload: z
          .unknown()
          .refine((payload) => z.object({ status: z.literal('ok') }).safeParse(payload).success),
      }),
    },
    reporters: { checked: { via: { name: 'chat', settings: z.object({}) }, settings: {} } },
    run(_item, _steps, tools) {
      const value = { payload: { status: 'ok' } };

      tools.reports.checked.send('checked', value);

      value.payload.status = 'broken';

      return end('merged');
    },
  });

  const evaluation = await ctx.evaluateFlow({ flow, history: [] });

  expect(evaluation).toStrictEqual({
    intents: [
      { kind: 'report', key: 'checked', report: 'checked', value: { payload: { status: 'ok' } } },
    ],
    verdict: { kind: 'end', reason: 'merged' },
    reads: ['checked'],
    awaits: [],
    faults: [],
  });
});

test('it faults with threw when a report schema throws while it parses the value', async () => {
  const ctx = setupTest();

  const flow = defineFlow({
    name: 'land',
    input: z.object({ brief: z.string() }),
    steps: {},
    recipes: {},
    reports: {
      landed: z.object({
        commit: z.string().refine(() => Promise.reject(new Error('the check broke'))),
      }),
    },
    reporters: { landed: { via: { name: 'chat', settings: z.object({}) }, settings: {} } },
    run(_item, _steps, tools) {
      tools.reports.landed.send('landed', { commit: '9f2c1ab' });

      return end('merged');
    },
  });

  const evaluation = await ctx.evaluateFlow({ flow, history: [] });

  expect(evaluation).toStrictEqual({
    intents: [],
    verdict: { kind: 'hold', reason: 'flow fault', key: null },
    reads: ['landed'],
    awaits: [],
    faults: [{ kind: 'threw', message: 'the check broke' }],
  });
});

test('it keeps each message the flow awaits in awaits when the evaluation faults', async () => {
  const ctx = setupTest();

  const flow = defineFlow({
    name: 'land',
    input: z.object({ brief: z.string() }),
    steps: {},
    recipes: {},
    reports: { landed: z.object({ commit: z.string().length(7) }) },
    receives: { goAhead: z.object({ choice: z.enum(['merge', 'stop']) }) },
    reporters: { landed: { via: { name: 'chat', settings: z.object({}) }, settings: {} } },
    async run(_item, _steps, tools) {
      tools.reports.landed.send('landed', { commit: 'abc' });

      await tools.messages.next('goAhead');
    },
  });

  const evaluation = await ctx.evaluateFlow({ flow, history: [] });

  expect(evaluation).toStrictEqual({
    intents: [],
    verdict: { kind: 'hold', reason: 'flow fault', key: null },
    reads: ['landed'],
    awaits: ['goAhead'],
    faults: [
      {
        kind: 'report-refused',
        key: 'landed',
        report: 'landed',
        issues: ['value.commit: Too small: expected string to have exactly 7 characters'],
      },
    ],
  });
});

test('it gives the same evaluation again after the flow changes a result it read', async () => {
  const ctx = setupTest();

  const flow = defineFlow({
    name: 'write',
    input: z.object({ brief: z.string() }),
    steps: { draft: ctx.draft },
    recipes: { draft: ctx.draftV1 },
    async run(item, steps) {
      const drafted = await steps.draft.start('draft/1', { brief: item.fields.brief });

      const text = drafted.outcome === 'drafted' ? drafted.value.text : 'none';

      Reflect.set(drafted.value, 'text', 'Changed.');

      return end(text);
    },
  });

  const history: HistoryEntry[] = [
    {
      kind: 'attempt',
      sequence: 1,
      key: 'draft/1',
      step: 'draft',
      recipe: 'draft-v1',
      version: 'version-a',
      attemptId: 'attempt-a',
      attempt: 1,
      input: { brief: 'Say hello' },
      settled: { kind: 'done', outcome: 'drafted' },
      value: { text: 'Hello.' },
    },
  ];

  await ctx.evaluateFlow({ flow, history });

  const evaluation = await ctx.evaluateFlow({ flow, history });

  expect(evaluation).toStrictEqual({
    intents: [],
    verdict: { kind: 'end', reason: 'Hello.' },
    reads: ['draft/1'],
    awaits: [],
    faults: [],
  });
});

test('it hands the flow a copy of the item fields', async () => {
  const ctx = setupTest();
  const fields = { brief: 'Say hello', tags: ['short'] };

  const flow = defineFlow({
    name: 'write',
    input: z.object({ tags: z.unknown() }),
    steps: {},
    recipes: {},
    run(item) {
      Reflect.apply(Array.prototype.push, item.fields.tags, ['long']);

      return end('written');
    },
  });

  const evaluation = await ctx.evaluateFlow({
    flow,
    history: [],
    fields,
    itemSchema: z.object({ brief: z.string(), tags: z.unknown() }),
  });

  expect(evaluation).toStrictEqual({
    intents: [],
    verdict: { kind: 'end', reason: 'written' },
    reads: [],
    awaits: [],
    faults: [],
  });

  expect(fields).toStrictEqual({ brief: 'Say hello', tags: ['short'] });
});

test('it hands the flow a field that the item schema transforms into a function', async () => {
  const ctx = setupTest();

  const flow = defineFlow({
    name: 'write',
    input: z.object({ greet: z.unknown() }),
    steps: {},
    recipes: {},
    run: (item) => end(typeof item.fields.greet),
  });

  const evaluation = await ctx.evaluateFlow({
    flow,
    history: [],
    fields: { brief: 'Say hello', greet: 'Hello' },
    itemSchema: z.object({
      brief: z.string(),
      greet: z.string().transform((text) => () => text),
    }),
  });

  expect(evaluation).toStrictEqual({
    intents: [],
    verdict: { kind: 'end', reason: 'function' },
    reads: [],
    awaits: [],
    faults: [],
  });
});

test('it keeps a kept result when the flow now computes an input the step refuses', async () => {
  const ctx = setupTest();

  const flow = defineFlow({
    name: 'write',
    input: z.object({ brief: z.string() }),
    steps: { draft: ctx.draft },
    recipes: { draft: ctx.draftV1 },
    async run(_item, steps) {
      await steps.draft.start('draft/1', { brief: '' });

      return end('written');
    },
  });

  const evaluation = await ctx.evaluateFlow({
    flow,
    history: [
      {
        kind: 'attempt',
        sequence: 1,
        key: 'draft/1',
        step: 'draft',
        recipe: 'draft-v1',
        version: 'version-a',
        attemptId: 'attempt-a',
        attempt: 1,
        input: { brief: 'Say hello' },
        settled: { kind: 'done', outcome: 'drafted' },
        value: { text: 'Hello.' },
      },
    ],
  });

  expect(evaluation).toStrictEqual({
    intents: [],
    verdict: { kind: 'end', reason: 'written' },
    reads: ['draft/1'],
    awaits: [],
    faults: [],
  });
});

test('it gives no handle for a recipe whose step the flow does not declare', async () => {
  const ctx = setupTest();
  const handleNames: string[] = [];
  const recipes = { draft: ctx.draftV1 };

  const flow = defineFlow({
    name: 'write',
    input: z.object({ brief: z.string() }),
    steps: {},
    recipes,
    run(_item, steps) {
      handleNames.push(...Object.keys(steps));

      return end('written');
    },
  });

  const evaluation = await ctx.evaluateFlow({ flow, history: [] });

  expect({ handleNames, evaluation }).toStrictEqual({
    handleNames: [],
    evaluation: {
      intents: [],
      verdict: { kind: 'end', reason: 'written' },
      reads: [],
      awaits: [],
      faults: [],
    },
  });
});

test('it gives a handle for a step declared under the name __proto__', async () => {
  const ctx = setupTest();
  const handleNames: string[] = [];

  const flow = defineFlow({
    name: 'write',
    input: z.object({ brief: z.string() }),
    steps: { ['__proto__']: ctx.draft },
    recipes: { ['__proto__']: ctx.draftV1 },
    run(_item, steps) {
      handleNames.push(...Object.keys(steps));

      return end('written');
    },
  });

  const evaluation = await ctx.evaluateFlow({ flow, history: [] });

  expect({ handleNames, evaluation }).toStrictEqual({
    handleNames: ['__proto__'],
    evaluation: {
      intents: [],
      verdict: { kind: 'end', reason: 'written' },
      reads: [],
      awaits: [],
      faults: [],
    },
  });
});

test('it faults with continues-unknown when the continued key names no run of the step', async () => {
  const ctx = setupTest();

  const flow = defineFlow({
    name: 'write',
    input: z.object({ brief: z.string() }),
    steps: { draft: ctx.draft },
    recipes: { draft: ctx.draftV1 },
    run(item, steps) {
      steps.draft.start('draft/2', { brief: item.fields.brief }, { continues: 'draft/1' });
    },
  });

  const evaluation = await ctx.evaluateFlow({ flow, history: [] });

  expect(evaluation).toStrictEqual({
    intents: [],
    verdict: { kind: 'hold', reason: 'flow fault', key: null },
    reads: ['draft/2'],
    awaits: [],
    faults: [{ kind: 'continues-unknown', key: 'draft/2', continues: 'draft/1' }],
  });
});

test('it faults with continues-unknown when a run continues its own key', async () => {
  const ctx = setupTest();

  const flow = defineFlow({
    name: 'write',
    input: z.object({ brief: z.string() }),
    steps: { draft: ctx.draft },
    recipes: { draft: ctx.draftV1 },
    run(item, steps) {
      steps.draft.start('draft/1', { brief: item.fields.brief }, { continues: 'draft/1' });
    },
  });

  const evaluation = await ctx.evaluateFlow({ flow, history: [] });

  expect(evaluation).toStrictEqual({
    intents: [],
    verdict: { kind: 'hold', reason: 'flow fault', key: null },
    reads: ['draft/1'],
    awaits: [],
    faults: [{ kind: 'continues-unknown', key: 'draft/1', continues: 'draft/1' }],
  });
});

test('it records a run that continues a going run of the same step', async () => {
  const ctx = setupTest();

  const flow = defineFlow({
    name: 'write',
    input: z.object({ brief: z.string() }),
    steps: { draft: ctx.draft },
    recipes: { draft: ctx.draftV1 },
    run(item, steps) {
      steps.draft.start('draft/2', { brief: item.fields.brief }, { continues: 'draft/1' });
    },
  });

  const evaluation = await ctx.evaluateFlow({
    flow,
    history: [],
    going: [{ key: 'draft/1', effect: { kind: 'step', step: 'draft' } }],
  });

  expect(evaluation).toStrictEqual({
    intents: [
      {
        kind: 'start',
        key: 'draft/2',
        step: 'draft',
        recipe: 'draft-v1',
        state: 'wanted',
        input: { brief: 'Say hello' },
        continues: 'draft/1',
        fields: {},
      },
    ],
    verdict: { kind: 'waiting' },
    reads: ['draft/2'],
    awaits: [],
    faults: [],
  });
});

test('it parses item fields whose schema has an async refinement', async () => {
  const ctx = setupTest();

  const flow = defineFlow({
    name: 'write',
    input: z.object({ brief: z.string() }),
    steps: {},
    recipes: {},
    run: (item) => end(item.fields.brief),
  });

  const evaluation = await ctx.evaluateFlow({
    flow,
    history: [],
    itemSchema: z.object({ brief: z.string() }).refine(() => Promise.resolve(true)),
  });

  expect(evaluation).toStrictEqual({
    intents: [],
    verdict: { kind: 'end', reason: 'Say hello' },
    reads: [],
    awaits: [],
    faults: [],
  });
});

test('it faults with threw when the flow throws a value with no string form', async () => {
  const ctx = setupTest();

  const flow = defineFlow({
    name: 'write',
    input: z.object({ brief: z.string() }),
    steps: {},
    recipes: {},
    run: () => {
      throw Object.create(null);
    },
  });

  const evaluation = await ctx.evaluateFlow({ flow, history: [] });

  expect(evaluation).toStrictEqual({
    intents: [],
    verdict: { kind: 'hold', reason: 'flow fault', key: null },
    reads: [],
    awaits: [],
    faults: [{ kind: 'threw', message: 'a thrown value with no string form' }],
  });
});

test('it faults with threw when the flow throws an error whose message throws', async () => {
  const ctx = setupTest();

  const flow = defineFlow({
    name: 'write',
    input: z.object({ brief: z.string() }),
    steps: {},
    recipes: {},
    run: () => {
      throw Object.defineProperty(new Error('unread'), 'message', {
        get: () => {
          throw new Error('the message is unreadable');
        },
      });
    },
  });

  const evaluation = await ctx.evaluateFlow({ flow, history: [] });

  expect(evaluation).toStrictEqual({
    intents: [],
    verdict: { kind: 'hold', reason: 'flow fault', key: null },
    reads: [],
    awaits: [],
    faults: [{ kind: 'threw', message: 'a thrown value with no string form' }],
  });
});
