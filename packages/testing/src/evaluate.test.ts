import { expect, expectTypeOf, test } from 'bun:test';
import type { AnyFlow } from '@boxxy/kit';
import { defineFlow, defineRecipe, defineStep, defineWorker, end, hold } from '@boxxy/kit';
import { z } from 'zod';
import { buildHistory } from './build-history.ts';
import { evaluate } from './evaluate.ts';
import type { HandleOf, MessageOf, MessageValueOf, OutcomeOf, ValueOf } from './types.ts';

function setupTest() {
  const write = defineStep({
    name: 'write',
    input: z.object({ topic: z.string(), notes: z.string().array() }),
    outcomes: { drafted: z.object({ text: z.string().min(1) }) },
  });

  const review = defineStep({
    name: 'review',
    input: z.object({ text: z.string() }),
    outcomes: {
      approved: z.object({}),
      'changes-requested': z.object({ notes: z.string().array() }),
    },
  });

  const poet = defineWorker({ name: 'poet', settings: z.object({}) });

  const writeV1 = defineRecipe(write, {
    name: 'write-v1',
    worker: poet,
    settings: {},
    attempts: 1,
    timeoutMinutes: null,
  });

  const reviewV1 = defineRecipe(review, {
    name: 'review-v1',
    worker: poet,
    settings: {},
    attempts: 1,
    timeoutMinutes: null,
  });

  // A poem is written, reviewed and rewritten until approved, then translated by an item of its
  // own, then published when an editor sends the word.
  const poemFlow = defineFlow({
    name: 'poem',
    input: z.object({ topic: z.string() }),
    steps: { write, review },
    recipes: { write: writeV1, review: reviewV1 },
    receives: { publish: z.object({ venue: z.string() }) },
    async run(item, steps, tools) {
      const notes: string[] = [];

      for (let round = 1; round <= 2; round += 1) {
        const written = await steps.write.start(`write/${round}`, {
          topic: item.fields.topic,
          notes,
        });

        const reviewed = await steps.review.start(`review/${round}`, {
          text: written.value.text,
        });

        if (reviewed.outcome === 'approved') {
          await tools.items.file('translation', 'translate/1', {
            title: `Translate the poem about ${item.fields.topic}`,
            fields: { text: written.value.text },
          });

          const publish = await tools.messages.next('publish');

          return end('published', { venue: publish.value.venue });
        }

        notes.push(...reviewed.value.notes);
      }

      return hold('two rounds of changes');
    },
  });

  const poemItem = {
    key: 'poem-1',
    type: 'poem',
    title: 'A poem about rain',
    body: '',
    fields: { topic: 'rain', mood: 'calm' },
  };

  return { poemFlow, poemItem };
}

test('it asks for the first run of an item with no history', async () => {
  const ctx = setupTest();

  const evaluation = await evaluate({
    flow: ctx.poemFlow,
    item: ctx.poemItem,
    history: buildHistory(ctx.poemFlow),
  });

  expect(evaluation).toStrictEqual({
    intents: [
      {
        kind: 'start',
        key: 'write/1',
        step: 'write',
        recipe: 'write-v1',
        state: 'wanted',
        input: { topic: 'rain', notes: [] },
        continues: null,
        fields: {},
      },
    ],
    verdict: { kind: 'waiting' },
    reads: ['write/1'],
    awaits: [],
    faults: [],
  });
});

test('it sends the notes of a review that asked for changes to a second write', async () => {
  const ctx = setupTest();

  const history = buildHistory(ctx.poemFlow)
    .done('write', 'write/1', 'drafted', { text: 'Rain falls.' })
    .done('review', 'review/1', 'changes-requested', { notes: ['Add a second line.'] });

  const evaluation = await evaluate({ flow: ctx.poemFlow, item: ctx.poemItem, history });

  expect(evaluation.intents).toStrictEqual([
    expect.objectContaining({
      key: 'write/2',
      state: 'wanted',
      input: { topic: 'rain', notes: ['Add a second line.'] },
    }),
  ]);
});

test('it drives an item from filed to ended with fixtures alone', async () => {
  const ctx = setupTest();

  const history = buildHistory(ctx.poemFlow)
    .done('write', 'write/1', 'drafted', { text: 'Rain falls.' })
    .done('review', 'review/1', 'changes-requested', { notes: ['Add a second line.'] })
    .done('write', 'write/2', 'drafted', { text: 'Rain falls.\nThe street shines.' })
    .done('review', 'review/2', 'approved', {})
    .filedItemEnded('translate/1', 'translated')
    .message('publish', { venue: 'the weekly sheet' });

  const evaluation = await evaluate({ flow: ctx.poemFlow, item: ctx.poemItem, history });

  expect(evaluation).toStrictEqual({
    intents: [],
    verdict: { kind: 'end', reason: 'published', value: { venue: 'the weekly sheet' } },
    reads: ['write/1', 'review/1', 'write/2', 'review/2', 'translate/1'],
    awaits: [],
    faults: [],
  });
});

test('it files the translation and waits on it once a review approves', async () => {
  const ctx = setupTest();

  const history = buildHistory(ctx.poemFlow)
    .done('write', 'write/1', 'drafted', { text: 'Rain falls.' })
    .done('review', 'review/1', 'approved', {});

  const evaluation = await evaluate({ flow: ctx.poemFlow, item: ctx.poemItem, history });

  expect({ intents: evaluation.intents, verdict: evaluation.verdict }).toStrictEqual({
    intents: [
      {
        kind: 'file',
        key: 'translate/1',
        filing: {
          key: 'translate/1',
          type: 'translation',
          title: 'Translate the poem about rain',
          fields: { text: 'Rain falls.' },
        },
      },
    ],
    verdict: { kind: 'waiting' },
  });
});

test('it awaits the publish message once the translation has ended', async () => {
  const ctx = setupTest();

  const history = buildHistory(ctx.poemFlow)
    .done('write', 'write/1', 'drafted', { text: 'Rain falls.' })
    .done('review', 'review/1', 'approved', {})
    .filedItemEnded('translate/1', 'translated');

  const evaluation = await evaluate({ flow: ctx.poemFlow, item: ctx.poemItem, history });

  expect({ awaits: evaluation.awaits, verdict: evaluation.verdict }).toStrictEqual({
    awaits: ['publish'],
    verdict: { kind: 'waiting' },
  });
});

test('it marks a run with an attempt going as going', async () => {
  const ctx = setupTest();
  const history = buildHistory(ctx.poemFlow).going('write', 'write/1');

  const evaluation = await evaluate({ flow: ctx.poemFlow, item: ctx.poemItem, history });

  expect(evaluation.intents).toStrictEqual([
    expect.objectContaining({ key: 'write/1', state: 'going' }),
  ]);
});

test('it marks a run whose going attempt then failed as used up', async () => {
  const ctx = setupTest();
  const history = buildHistory(ctx.poemFlow).going('write', 'write/1').failed('write', 'write/1');

  const evaluation = await evaluate({ flow: ctx.poemFlow, item: ctx.poemItem, history });

  expect(evaluation.intents).toStrictEqual([
    expect.objectContaining({ key: 'write/1', state: 'used-up' }),
  ]);
});

test.each(['failed', 'timed-out'] as const)(
  'it holds the item on a key whose attempt %s with no attempts left',
  async (how) => {
    const ctx = setupTest();
    const history = buildHistory(ctx.poemFlow).failed('write', 'write/1', how);

    const evaluation = await evaluate({ flow: ctx.poemFlow, item: ctx.poemItem, history });

    expect(evaluation.verdict).toStrictEqual({
      kind: 'hold',
      reason: 'attempts used up',
      key: 'write/1',
    });
  },
);

test('it asks for a used-up key again after a retry', async () => {
  const ctx = setupTest();
  const history = buildHistory(ctx.poemFlow).failed('write', 'write/1').retry('write/1');

  const evaluation = await evaluate({ flow: ctx.poemFlow, item: ctx.poemItem, history });

  expect(evaluation.intents).toStrictEqual([
    expect.objectContaining({ key: 'write/1', state: 'wanted' }),
  ]);
});

test('it asks for no run under a cancelled key, and holds with nothing to wait for', async () => {
  const ctx = setupTest();
  const history = buildHistory(ctx.poemFlow).cancelled('write', 'write/1');

  const evaluation = await evaluate({ flow: ctx.poemFlow, item: ctx.poemItem, history });

  expect({ intents: evaluation.intents, verdict: evaluation.verdict }).toStrictEqual({
    intents: [],
    verdict: { kind: 'hold', reason: 'nothing to wait for', key: null },
  });
});

test('it ends a closed item with the close reason', async () => {
  const ctx = setupTest();
  const history = buildHistory(ctx.poemFlow).close('withdrawn');

  const evaluation = await evaluate({ flow: ctx.poemFlow, item: ctx.poemItem, history });

  expect(evaluation.verdict).toStrictEqual({ kind: 'end', reason: 'withdrawn' });
});

test('it refuses an item whose fields lack a field the flow reads', async () => {
  const ctx = setupTest();

  const evaluation = await evaluate({
    flow: ctx.poemFlow,
    item: { ...ctx.poemItem, fields: { mood: 'calm' } },
    history: buildHistory(ctx.poemFlow),
  });

  expect(evaluation.faults).toStrictEqual([
    { kind: 'fields-refused', issues: [expect.stringContaining('topic')] },
  ]);
});

test('it leaves a builder unchanged when a test adds an entry to it', async () => {
  const ctx = setupTest();
  const written = buildHistory(ctx.poemFlow).done('write', 'write/1', 'drafted', { text: 'Rain.' });

  written.done('review', 'review/1', 'approved', {});

  const evaluation = await evaluate({ flow: ctx.poemFlow, item: ctx.poemItem, history: written });

  expect(evaluation.intents).toStrictEqual([
    expect.objectContaining({ key: 'review/1', state: 'wanted' }),
  ]);
});

test('#done throws on a value that does not fit the outcome schema', () => {
  const ctx = setupTest();

  expect(() =>
    buildHistory(ctx.poemFlow).done('write', 'write/1', 'drafted', { text: '' }),
  ).toThrow();
});

test('#done throws on a handle the flow lacks', () => {
  const ctx = setupTest();
  const flow: AnyFlow = ctx.poemFlow;

  expect(() =>
    buildHistory(flow).done('illustrate', 'illustrate/1', 'drawn', {}),
  ).toThrowWithMessage(Error, /no step handle "illustrate"/u);
});

test('#done throws on an outcome the step lacks', () => {
  const ctx = setupTest();
  const flow: AnyFlow = ctx.poemFlow;

  expect(() => buildHistory(flow).done('write', 'write/1', 'abandoned', {})).toThrowWithMessage(
    Error,
    /no outcome "abandoned"/u,
  );
});

test('#done throws on an outcome named like an object property', () => {
  const ctx = setupTest();
  const flow: AnyFlow = ctx.poemFlow;

  expect(() => buildHistory(flow).done('write', 'write/1', 'toString', {})).toThrowWithMessage(
    Error,
    /no outcome "toString"/u,
  );
});

test('#failed throws on a handle named like an object property', () => {
  const ctx = setupTest();
  const flow: AnyFlow = ctx.poemFlow;

  expect(() => buildHistory(flow).failed('constructor', 'write/1')).toThrowWithMessage(
    Error,
    /no step handle "constructor"/u,
  );
});

test('#done takes only a handle and an outcome the flow declares, with a value of its schema', () => {
  const ctx = setupTest();

  type PoemFlow = typeof ctx.poemFlow;

  expectTypeOf<HandleOf<PoemFlow>>().toEqualTypeOf<'write' | 'review'>();
  expectTypeOf<OutcomeOf<PoemFlow, 'write'>>().toEqualTypeOf<'drafted'>();
  expectTypeOf<ValueOf<PoemFlow, 'write', 'drafted'>>().toEqualTypeOf<{ text: string }>();
});

test('#done keeps a value whose outcome schema refines it asynchronously', async () => {
  const sign = defineStep({
    name: 'sign',
    input: z.object({}),
    outcomes: {
      signed: z.object({ name: z.string().refine((name) => Promise.resolve(name.length > 0)) }),
    },
  });

  const clerk = defineWorker({ name: 'clerk', settings: z.object({}) });

  const letterFlow = defineFlow({
    name: 'letter',
    input: z.object({}),
    steps: { sign },
    recipes: {
      sign: defineRecipe(sign, {
        name: 'sign-v1',
        worker: clerk,
        settings: {},
        attempts: 1,
        timeoutMinutes: null,
      }),
    },
    async run(_item, steps) {
      const signed = await steps.sign.start('sign/1', {});

      return end('signed', signed.value);
    },
  });

  const history = buildHistory(letterFlow).done('sign', 'sign/1', 'signed', { name: 'Ada' });

  const evaluation = await evaluate({
    flow: letterFlow,
    item: { key: 'letter-1', type: 'letter', title: 'A letter', body: '', fields: {} },
    history,
  });

  expect(evaluation.verdict).toStrictEqual({
    kind: 'end',
    reason: 'signed',
    value: { name: 'Ada' },
  });
});

test('#evaluate rejects a value that an asynchronous outcome schema refuses', async () => {
  const sign = defineStep({
    name: 'sign',
    input: z.object({}),
    outcomes: {
      signed: z.object({ name: z.string().refine((name) => Promise.resolve(name.length > 0)) }),
    },
  });

  const clerk = defineWorker({ name: 'clerk', settings: z.object({}) });

  const letterFlow = defineFlow({
    name: 'letter',
    input: z.object({}),
    steps: { sign },
    recipes: {
      sign: defineRecipe(sign, {
        name: 'sign-v1',
        worker: clerk,
        settings: {},
        attempts: 1,
        timeoutMinutes: null,
      }),
    },
    async run(_item, steps) {
      await steps.sign.start('sign/1', {});
    },
  });

  const history = buildHistory(letterFlow).done('sign', 'sign/1', 'signed', { name: '' });

  await expect(
    evaluate({
      flow: letterFlow,
      item: { key: 'letter-1', type: 'letter', title: 'A letter', body: '', fields: {} },
      history,
    }),
  ).rejects.toThrow();
});

test('#message keeps a value whose schema refines it asynchronously', async () => {
  const letterFlow = defineFlow({
    name: 'letter',
    input: z.object({}),
    steps: {},
    recipes: {},
    receives: { send: z.object({ to: z.string().refine((to) => Promise.resolve(to.length > 0)) }) },
    async run(_item, _steps, tools) {
      const send = await tools.messages.next('send');

      return end('sent', send.value);
    },
  });

  const history = buildHistory(letterFlow).message('send', { to: 'the editor' });

  const evaluation = await evaluate({
    flow: letterFlow,
    item: { key: 'letter-1', type: 'letter', title: 'A letter', body: '', fields: {} },
    history,
  });

  expect(evaluation.verdict).toStrictEqual({
    kind: 'end',
    reason: 'sent',
    value: { to: 'the editor' },
  });
});

test('#message takes only a name the flow receives, with a value of its schema', () => {
  const ctx = setupTest();

  type PoemFlow = typeof ctx.poemFlow;

  expectTypeOf<MessageOf<PoemFlow>>().toEqualTypeOf<'publish'>();
  expectTypeOf<MessageValueOf<PoemFlow, 'publish'>>().toEqualTypeOf<{ venue: string }>();
});

test('#message throws on a value that does not fit the message schema', () => {
  const ctx = setupTest();
  const flow: AnyFlow = ctx.poemFlow;

  expect(() => buildHistory(flow).message('publish', { venue: 3 })).toThrow();
});

test('#message throws on a name like an object property', () => {
  const ctx = setupTest();
  const flow: AnyFlow = ctx.poemFlow;

  expect(() => buildHistory(flow).message('constructor', {})).toThrowWithMessage(
    Error,
    /receives no message "constructor"/u,
  );
});

test('#message throws on a message the flow does not receive', () => {
  const ctx = setupTest();
  const flow: AnyFlow = ctx.poemFlow;

  expect(() => buildHistory(flow).message('reject', {})).toThrowWithMessage(
    Error,
    /receives no message "reject"/u,
  );
});
