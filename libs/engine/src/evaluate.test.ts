import { expect, test } from 'bun:test';
import type { AnyFlow, AnyItemType } from '@boxxy/kit';
import { defineFlow, defineRecipe, defineStep, defineWorker, end, first, hold } from '@boxxy/kit';
import type { HistoryEntry } from '@boxxy/model';
import { z } from 'zod';
import { evaluate } from './evaluate.ts';
import type { GoingEffect } from './types.ts';

interface EvaluateCase {
  readonly flow: AnyFlow;
  readonly history: readonly HistoryEntry[];
  readonly going?: readonly { readonly key: string; readonly effect: GoingEffect }[];
  readonly fields?: object;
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
      schema: noteSchema,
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
      drain: () =>
        new Promise<void>((resolve) => {
          setImmediate(resolve);
        }),
    });
  };

  return { draft, check, draftV1, checkV1, evaluateFlow };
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
      void steps.check.start('draft/1', { text: 'Hello.' });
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
      void steps.draft.start('part-1', { brief: item.fields.brief });
    },
  });

  const evaluation = await ctx.evaluateFlow({
    flow,
    history: [],
    going: [{ key: 'part-1', effect: { kind: 'file', itemType: 'idea' } }],
  });

  expect(evaluation.faults).toStrictEqual([
    { kind: 'key-reused', key: 'part-1', held: 'filing', asked: 'step draft' },
  ]);
});

test('it faults with key-reused when one evaluation starts two steps under one key', async () => {
  const ctx = setupTest();

  const flow = defineFlow({
    name: 'write',
    input: z.object({ brief: z.string() }),
    steps: { draft: ctx.draft, check: ctx.check },
    recipes: { draft: ctx.draftV1, check: ctx.checkV1 },
    run(item, steps) {
      void steps.draft.start('work/1', { brief: item.fields.brief });
      void steps.check.start('work/1', { text: 'Hello.' });
    },
  });

  const evaluation = await ctx.evaluateFlow({ flow, history: [] });

  expect(evaluation.faults).toStrictEqual([
    { kind: 'key-reused', key: 'work/1', held: 'step draft', asked: 'step check' },
  ]);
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

  expect({ same: handles[0] === handles[1], intents: evaluation.intents }).toStrictEqual({
    same: true,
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

  expect(evaluation.verdict).toStrictEqual({
    kind: 'end',
    reason: 'won 1',
    value: { outcome: 'drafted', value: { text: 'Hi.' } },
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

  expect(evaluation.intents).toStrictEqual([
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
  ]);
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

  expect(evaluation.intents).toStrictEqual([]);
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
      void steps.draft.start('draft/1', { brief: item.fields.brief });

      return hold('waiting for a person');
    },
  });

  const evaluation = await ctx.evaluateFlow({ flow, history: [] });

  expect({
    verdict: evaluation.verdict,
    states: evaluation.intents.map((intent) => intent.kind),
  }).toStrictEqual({
    verdict: { kind: 'hold', reason: 'waiting for a person', key: null },
    states: ['start'],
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

  expect(evaluation.verdict).toStrictEqual({ kind: 'end', reason: 'written', value: { words: 3 } });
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

  expect({ verdict: evaluation.verdict, intents: evaluation.intents }).toStrictEqual({
    verdict: { kind: 'waiting' },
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

  expect(evaluation.verdict).toStrictEqual({
    kind: 'hold',
    reason: 'nothing to wait for',
    key: null,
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

  expect(evaluation.faults).toStrictEqual([{ kind: 'foreign-await' }]);
});

test('it faults with input-refused when the step refuses the input', async () => {
  const ctx = setupTest();

  const flow = defineFlow({
    name: 'write',
    input: z.object({ brief: z.string() }),
    steps: { draft: ctx.draft },
    recipes: { draft: ctx.draftV1 },
    run(_item, steps) {
      void steps.draft.start('draft/1', { brief: '' });
    },
  });

  const evaluation = await ctx.evaluateFlow({ flow, history: [] });

  expect(evaluation.faults).toStrictEqual([
    {
      kind: 'input-refused',
      key: 'draft/1',
      step: 'draft',
      issues: ['input.brief: Too small: expected string to have >=1 characters'],
    },
  ]);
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

  expect(evaluation.faults).toStrictEqual([
    {
      kind: 'fields-refused',
      issues: ['fields.brief: Invalid input: expected string, received undefined'],
    },
  ]);
});

test('it faults with cannot-continue when the recipe worker cannot continue a session', async () => {
  const ctx = setupTest();

  const flow = defineFlow({
    name: 'write',
    input: z.object({ brief: z.string() }),
    steps: { check: ctx.check },
    recipes: { check: ctx.checkV1 },
    run(_item, steps) {
      void steps.check.start('check/2', { text: 'Hello.' }, { continues: 'check/1' });
    },
  });

  const evaluation = await ctx.evaluateFlow({ flow, history: [] });

  expect(evaluation.faults).toStrictEqual([
    { kind: 'cannot-continue', key: 'check/2', recipe: 'check-v1' },
  ]);
});

test('it faults with continues-unknown when no attempt of the step ran under the continued key', async () => {
  const ctx = setupTest();

  const flow = defineFlow({
    name: 'write',
    input: z.object({ brief: z.string() }),
    steps: { draft: ctx.draft },
    recipes: { draft: ctx.draftV1 },
    run(item, steps) {
      void steps.draft.start('draft/2', { brief: item.fields.brief }, { continues: 'draft/1' });
    },
  });

  const evaluation = await ctx.evaluateFlow({ flow, history: [] });

  expect(evaluation.faults).toStrictEqual([
    { kind: 'continues-unknown', key: 'draft/2', continues: 'draft/1' },
  ]);
});

test('it records a continued run when an attempt of the step ran under the continued key', async () => {
  const ctx = setupTest();

  const flow = defineFlow({
    name: 'write',
    input: z.object({ brief: z.string() }),
    steps: { draft: ctx.draft },
    recipes: { draft: ctx.draftV1 },
    run(item, steps) {
      void steps.draft.start('draft/2', { brief: item.fields.brief }, { continues: 'draft/1' });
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

  expect(evaluation.intents).toStrictEqual([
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
  ]);
});

test('it faults with threw when the flow files an item', async () => {
  const ctx = setupTest();

  const flow = defineFlow({
    name: 'write',
    input: z.object({ brief: z.string() }),
    steps: {},
    recipes: {},
    async run(item, _steps, tools) {
      await tools.items.file('idea', `${item.key}/part-1`, { title: 'A part', fields: {} });
    },
  });

  const evaluation = await ctx.evaluateFlow({ flow, history: [] });

  expect(evaluation.faults).toStrictEqual([
    { kind: 'threw', message: 'the engine does not serve filings, reports or messages' },
  ]);
});
