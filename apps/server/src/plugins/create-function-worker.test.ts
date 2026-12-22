import { expect, test } from 'bun:test';
import { claimNext, runAttemptTick } from '@boxxy/dispatch';
import { buildMockStartRequest } from '@boxxy/dispatch/test-utils/build-mock-start-request';
import { defineFunction, definePool, defineStep } from '@boxxy/kit';
import { hostFunction } from '@boxxy/kit/server';
import type { FunctionBody } from '@boxxy/kit/server';
import { createSQLiteStore } from '@boxxy/store-sqlite';
import { createTestStoreDatabase } from '@boxxy/store-sqlite/test-utils/create-test-store-database';
import { seedOpenItems } from '@boxxy/store-sqlite/test-utils/seed-open-items';
import { waitFor } from '@zgeoff/testing';
import { createFakeClock } from '@zgeoff/testing/clock';
import invariant from 'tiny-invariant';
import { z } from 'zod';
import { createFunctionWorker } from './create-function-worker.ts';

async function setupTest() {
  const sqlite = await createTestStoreDatabase();

  const store = createSQLiteStore(sqlite);
  const ran: unknown[] = [];

  const build = defineStep({
    name: 'build',
    input: z.object({ spec: z.string() }),
    outcomes: { built: z.object({ length: z.number() }) },
  });

  const measure = defineFunction({
    name: 'measure',
    step: build,
    settings: z.object({ unit: z.enum(['chars', 'words']) }),
  });

  const body: FunctionBody = hostFunction(measure, (input, context) => {
    ran.push({ input, settings: context.settings });

    return Promise.resolve({
      outcome: 'built',
      value: { length: input.spec.length },
      touched: ['tracker:ticket:42'],
    });
  });

  const crash = defineFunction({ name: 'crash', step: build, settings: z.object({}) });

  // throws a value with no string form
  const crashBody: FunctionBody = hostFunction(crash, () => {
    throw Object.create(null);
  });

  const announce = defineStep({
    name: 'announce',
    input: z.object({ text: z.string().transform((text) => `${text}!`) }),
    outcomes: { announced: z.object({ text: z.string() }) },
  });

  const shout = defineFunction({ name: 'shout', step: announce, settings: z.object({}) });

  const shoutBody: FunctionBody = hostFunction(shout, (input) => {
    ran.push({ input });

    return Promise.resolve({ outcome: 'announced', value: { text: input.text } });
  });

  const worker = createFunctionWorker({
    functions: new Map([
      ['measure', body],
      ['crash', crashBody],
      ['shout', shoutBody],
    ]),
    clock: createFakeClock(),
    readTimeoutMinutes: () => Promise.resolve(null),
  });

  const policy = { limits: [], pools: [definePool({ name: 'all', takes: {}, order: () => [] })] };

  // one tick of the attempt through the `fn` worker, as dispatch runs it
  const runTick = async (attemptId: string, settings: unknown) => {
    const attempt = await store.withTransaction((transaction) =>
      transaction.readAttempt(attemptId),
    );

    invariant(attempt, `the attempt ${attemptId} is not in the store`);

    return runAttemptTick({
      store,
      worker,
      attempt,
      timeoutMinutes: null,
      now: 2000,
      plugin: 'agents',
      pluginSettings: {},
      readStartRequest: () =>
        Promise.resolve(buildMockStartRequest({ attemptId, function: 'measure', settings })),
      parseOutcome: (_attempt, _outcome, value) => Promise.resolve({ ok: true, value }),
    });
  };

  return {
    store,
    ran,
    worker,
    runTick,
    claim: () =>
      claimNext({
        store,
        policy,
        readWorkerPlugin: () => ({ plugin: 'measures', settings: {} }),
        now: 1000,
      }),
    readHistory: (item: string) =>
      store.withTransaction((transaction) => transaction.readHistory(item)),
  };
}

test('it runs a hosted function when dispatch starts its attempt, and settles its outcome', async () => {
  const ctx = await setupTest();

  await seedOpenItems(ctx.store, { items: 1, wanted: 1 });

  const claimed = await ctx.claim();

  invariant(claimed.kind === 'claimed', 'the claim took no run');

  await ctx.runTick(claimed.attemptId, { unit: 'chars' });

  await waitFor(async () => {
    const read = await ctx.worker.read({ attemptId: claimed.attemptId, session: null });

    invariant(read.kind === 'done', 'the function is still going');
  });

  const state = await ctx.runTick(claimed.attemptId, { unit: 'chars' });

  expect({ state, ran: ctx.ran, history: await ctx.readHistory('bx-0') }).toStrictEqual({
    state: 'succeeded',
    ran: [{ input: { spec: 'Fix the parser' }, settings: { unit: 'chars' } }],
    history: [
      expect.objectContaining({
        kind: 'attempt',
        key: 'build/1',
        settled: { kind: 'done', outcome: 'built' },
        value: { length: 14 },
      }),
    ],
  });
});

test('it reads done with the ids the function reports it touched', async () => {
  const ctx = await setupTest();

  await ctx.worker.start(
    buildMockStartRequest({
      attemptId: 'at_9',
      function: 'measure',
      input: { spec: 'Fix the parser' },
      settings: { unit: 'chars' },
    }),
  );

  const reading = await waitFor(async () => {
    const read = await ctx.worker.read({ attemptId: 'at_9', session: 'at_9' });

    invariant(read.kind !== 'going', 'the function is still going');

    return read;
  });

  expect(reading).toStrictEqual({
    kind: 'done',
    outcome: 'built',
    value: { length: 14 },
    usage: { kind: 'unavailable' },
    touched: ['tracker:ticket:42'],
  });
});

test('it fails an attempt whose settings the function schema refuses, and runs nothing', async () => {
  const ctx = await setupTest();

  await ctx.worker.start(
    buildMockStartRequest({ attemptId: 'at_9', function: 'measure', settings: { unit: 'lines' } }),
  );

  const reading = await waitFor(async () => {
    const read = await ctx.worker.read({ attemptId: 'at_9', session: 'at_9' });

    invariant(read.kind !== 'going', 'the function is still going');

    return read;
  });

  expect({ reading, ran: ctx.ran }).toStrictEqual({
    reading: { kind: 'failed', reason: expect.any(String), usage: { kind: 'unavailable' } },
    ran: [],
  });
});

test('it hands the function the input the start request holds, with no second parse', async () => {
  const ctx = await setupTest();

  await ctx.worker.start(
    buildMockStartRequest({
      attemptId: 'at_9',
      step: 'announce',
      function: 'shout',
      input: { text: 'hi!' },
    }),
  );

  const reading = await waitFor(async () => {
    const read = await ctx.worker.read({ attemptId: 'at_9', session: 'at_9' });

    invariant(read.kind !== 'going', 'the function is still going');

    return read;
  });

  expect({ reading, ran: ctx.ran }).toStrictEqual({
    reading: {
      kind: 'done',
      outcome: 'announced',
      value: { text: 'hi!' },
      usage: { kind: 'unavailable' },
      touched: [],
    },
    ran: [{ input: { text: 'hi!' } }],
  });
});

test('it fails an attempt whose function throws a value with no string form', async () => {
  const ctx = await setupTest();

  await ctx.worker.start(buildMockStartRequest({ attemptId: 'at_9', function: 'crash' }));

  const reading = await waitFor(async () => {
    const read = await ctx.worker.read({ attemptId: 'at_9', session: 'at_9' });

    invariant(read.kind !== 'going', 'the function is still going');

    return read;
  });

  expect(reading).toStrictEqual({
    kind: 'failed',
    reason: 'a thrown value with no string form',
    usage: { kind: 'unavailable' },
  });
});

test('it refuses to start a function the plug-ins host none of', async () => {
  const ctx = await setupTest();

  const started = await ctx.worker.start(
    buildMockStartRequest({ attemptId: 'at_9', function: 'summarise' }),
  );

  expect(started).toStrictEqual({
    kind: 'refused',
    cause: 'other',
    reason: 'the server hosts no function summarise',
  });
});

test('it reads gone for an attempt it never started', async () => {
  const ctx = await setupTest();

  await expect(ctx.worker.read({ attemptId: 'at_9', session: null })).resolves.toStrictEqual({
    kind: 'gone',
  });
});
