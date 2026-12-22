import { expect, test } from 'bun:test';
import { join } from 'node:path';
import { defineFlow, defineRecipe, defineStep, defineWorker, end } from '@boxxy/kit';
import { createTempDir } from '@zgeoff/testing/fs';
import { z } from 'zod';
import { evaluate } from './evaluate.ts';
import { historyStates } from './history-states.ts';
import { loadHistory } from './load-history.ts';

function setupTest() {
  const folder = createTempDir('boxxy-testing-load-history');

  const proofread = defineStep({
    name: 'proofread',
    input: z.object({ text: z.string() }),
    outcomes: { corrected: z.object({ text: z.string() }) },
  });

  const publish = defineStep({
    name: 'publish',
    input: z.object({ text: z.string() }),
    outcomes: { published: z.object({ url: z.string() }) },
  });

  const editor = defineWorker({ name: 'editor', settings: z.object({}) });

  // A letter is proofread, then published.
  const letterFlow = defineFlow({
    name: 'letter',
    input: z.object({ text: z.string() }),
    steps: { proofread, publish },
    recipes: {
      proofread: defineRecipe(proofread, {
        name: 'proofread-v1',
        worker: editor,
        settings: {},
        attempts: 1,
        timeoutMinutes: null,
      }),
      publish: defineRecipe(publish, {
        name: 'publish-v1',
        worker: editor,
        settings: {},
        attempts: 1,
        timeoutMinutes: null,
      }),
    },
    async run(item, steps) {
      const corrected = await steps.proofread.start('proofread/1', { text: item.fields.text });
      const published = await steps.publish.start('publish/1', { text: corrected.value.text });

      return end('published', published.value);
    },
  });

  const writeFixture = async (fixture: unknown): Promise<string> => {
    const path = join(folder.path, 'item-7.json');

    await Bun.write(path, JSON.stringify(fixture));

    return path;
  };

  return { letterFlow, writeFixture };
}

test('it reads the item of a pulled history unchanged', async () => {
  const ctx = setupTest();

  const path = await ctx.writeFixture({
    item: { key: 'item-7', type: 'letter', title: 'A letter', body: '', fields: { text: 'Dear.' } },
    entries: [],
  });

  const loaded = await loadHistory(ctx.letterFlow, path);

  expect(loaded.item).toStrictEqual({
    key: 'item-7',
    type: 'letter',
    title: 'A letter',
    body: '',
    fields: { text: 'Dear.' },
  });
});

test('it gives a history whose entries the flow resumes from', async () => {
  const ctx = setupTest();

  const path = await ctx.writeFixture({
    item: { key: 'item-7', type: 'letter', title: 'A letter', body: '', fields: { text: 'Dear.' } },
    entries: [
      {
        kind: 'attempt',
        sequence: 1,
        key: 'proofread/1',
        step: 'proofread',
        recipe: 'proofread-v1',
        version: 'version-a',
        attemptId: 'attempt-a',
        attempt: 1,
        input: { text: 'Dear.' },
        settled: { kind: 'done', outcome: 'corrected' },
        value: { text: 'Dear reader.' },
      },
    ],
  });

  const loaded = await loadHistory(ctx.letterFlow, path);
  const evaluation = await evaluate({ flow: ctx.letterFlow, ...loaded });

  expect(evaluation.intents).toStrictEqual([
    expect.objectContaining({ key: 'publish/1', state: 'wanted', input: { text: 'Dear reader.' } }),
  ]);
});

test('it adds the entries a test builds after the entries of the file', async () => {
  const ctx = setupTest();

  const path = await ctx.writeFixture({
    item: { key: 'item-7', type: 'letter', title: 'A letter', body: '', fields: { text: 'Dear.' } },
    entries: [
      {
        kind: 'attempt',
        sequence: 1,
        key: 'proofread/1',
        step: 'proofread',
        recipe: 'proofread-v1',
        version: 'version-a',
        attemptId: 'attempt-a',
        attempt: 1,
        input: { text: 'Dear.' },
        settled: { kind: 'done', outcome: 'corrected' },
        value: { text: 'Dear reader.' },
      },
    ],
  });

  const loaded = await loadHistory(ctx.letterFlow, path);

  const evaluation = await evaluate({
    flow: ctx.letterFlow,
    item: loaded.item,
    history: loaded.history.done('publish', 'publish/1', 'published', {
      url: 'https://letters.example/7',
    }),
  });

  expect(evaluation.verdict).toStrictEqual({
    kind: 'end',
    reason: 'published',
    value: { url: 'https://letters.example/7' },
  });
});

test('it reads an entry whose value JSON left out', async () => {
  const ctx = setupTest();

  const path = await ctx.writeFixture({
    item: { key: 'item-7', type: 'letter', title: 'A letter', body: '', fields: { text: 'Dear.' } },
    entries: [{ kind: 'filed-item-ended', sequence: 1, key: 'reply/1', reason: 'sent' }],
  });

  await expect(loadHistory(ctx.letterFlow, path)).toResolve();
});

test('it numbers an attempt added to a pulled history after the highest attempt of its key', async () => {
  const ctx = setupTest();

  const path = await ctx.writeFixture({
    item: { key: 'item-7', type: 'letter', title: 'A letter', body: '', fields: { text: 'Dear.' } },
    entries: [
      {
        kind: 'attempt',
        sequence: 1,
        key: 'proofread/1',
        step: 'proofread',
        recipe: 'proofread-v1',
        version: 'version-a',
        attemptId: 'attempt-a',
        attempt: 2,
        input: { text: 'Dear.' },
        settled: { kind: 'failed', cause: 'the editor left' },
        value: null,
      },
    ],
  });

  const loaded = await loadHistory(ctx.letterFlow, path);

  const history = loaded.history.failed('proofread', 'proofread/1');

  expect(historyStates.get(history)?.entries.at(-1)).toMatchObject({
    attempt: 3,
    attemptId: 'proofread/1#3',
  });
});

test('it refuses a file whose entry lacks a field of its kind', async () => {
  const ctx = setupTest();

  const path = await ctx.writeFixture({
    item: { key: 'item-7', type: 'letter', title: 'A letter', body: '', fields: { text: 'Dear.' } },
    entries: [{ kind: 'retry', sequence: 1 }],
  });

  await expect(loadHistory(ctx.letterFlow, path)).rejects.toThrow();
});
