import { expect, test } from 'bun:test';
import { claimNext, runAttemptTick, writeCancel, writeRetry } from '@boxxy/dispatch';
import { buildMockStartRequest } from '@boxxy/dispatch/test-utils/build-mock-start-request';
import { buildMockStoredEvaluation } from '@boxxy/dispatch/test-utils/build-mock-stored-evaluation';
import { buildMockWantedRun } from '@boxxy/dispatch/test-utils/build-mock-wanted-run';
import type { ScriptedWorker } from '@boxxy/dispatch/test-utils/create-scripted-worker';
import { createScriptedWorker } from '@boxxy/dispatch/test-utils/create-scripted-worker';
import { definePool } from '@boxxy/kit';
import invariant from 'tiny-invariant';
import { createSQLiteStore } from './create-sqlite-store.ts';
import { createTestStoreDatabase } from './test-utils/create-test-store-database.ts';

async function setupTest() {
  const sqlite = await createTestStoreDatabase();

  const store = createSQLiteStore(sqlite);
  const policy = { limits: [], pools: [definePool({ name: 'all', takes: {}, order: () => [] })] };

  const runTick = async (worker: ScriptedWorker, attemptId: string, nowMs = 2000) => {
    const attempt = await store.withTransaction((transaction) =>
      transaction.readAttempt(attemptId),
    );

    invariant(attempt, `the attempt ${attemptId} is not in the store`);

    return runAttemptTick({
      store,
      worker,
      attempt,
      timeoutMinutes: null,
      now: nowMs,
      plugin: 'agents',
      pluginSettings: {},
      readStartRequest: () => Promise.resolve(buildMockStartRequest({ attemptId })),
      parseOutcome: (_attempt, _outcome, value) => Promise.resolve({ ok: true, value }),
    });
  };

  // The item's evaluation wants the key again, so the store holds a wanted run under it.
  const wantKey = (item: string, key: string) =>
    store.withTransaction(async (transaction) => {
      await transaction.addChange(item);

      const changes = await transaction.readChanges(item);

      invariant(changes !== null, `the item ${item} has no change count`);

      await transaction.writeEvaluation({
        item,
        changes,
        evaluation: buildMockStoredEvaluation(),
        waits: 'evaluated',
        wanted: [buildMockWantedRun({ key, pool: 'all' })],
      });
    });

  // The claim takes the wanted key, so the store holds a `starting` attempt under it.
  const claimStarting = async (item: string, key: string, nowMs = 1000) => {
    await wantKey(item, key);

    const claimed = await claimNext({
      store,
      policy,
      readWorkerPlugin: () => ({ plugin: 'agents', settings: {} }),
      now: nowMs,
    });

    invariant(claimed.kind === 'claimed', 'the claim took no run');

    return claimed;
  };

  const claimKey = async (item: string, key: string, nowMs = 1000) => {
    const claimed = await claimStarting(item, key, nowMs);

    await runTick(
      createScriptedWorker({
        starts: [{ kind: 'started', session: null, recorded: { startCommit: '9f3a1c7' } }],
        readings: [],
      }),
      claimed.attemptId,
      nowMs,
    );

    return claimed.attemptId;
  };

  return {
    sqlite,
    store,
    readHistory: (item: string) =>
      store.withTransaction((transaction) => transaction.readHistory(item)),
    readClaimCut: (item: string, key: string) =>
      store.withTransaction((transaction) => transaction.readClaimCut(item, key)),
    writeCopiedHistory: (item: string, from: string, through: number) =>
      store.withTransaction((transaction) =>
        transaction.writeCopiedHistory({ item, from, through, unscope: null }),
      ),
    readReturns: (item: string) =>
      store.withTransaction((transaction) => transaction.readReturns(item)),

    // the worker lost the attempt, so its tick returns it
    runLostTick: (attemptId: string) =>
      runTick(createScriptedWorker({ starts: [], readings: [{ kind: 'gone' }] }), attemptId),
    readFacts: () =>
      store.withTransaction((transaction) =>
        transaction.readFacts({ after: 0, through: null, limit: 100 }),
      ),

    seed: {
      wantedRun: wantKey,

      // an attempt the worker lost, so it returned; claimed at `nowMs` and returned a second later
      returnedAttempt: async (item: string, key: string, nowMs = 1000) => {
        const attemptId = await claimKey(item, key, nowMs);

        await runTick(
          createScriptedWorker({ starts: [], readings: [{ kind: 'gone' }] }),
          attemptId,
          nowMs + 1000,
        );
      },

      // The return backs off the pool, so seed it after every other claim.
      refusedAttempt: async (item: string, key: string, nowMs: number) => {
        const claimed = await claimStarting(item, key, nowMs);

        await runTick(
          createScriptedWorker({
            starts: [{ kind: 'refused', cause: 'not-now', reason: 'the host is down' }],
            readings: [],
          }),
          claimed.attemptId,
          nowMs + 1000,
        );
      },

      // an attempt the worker runs; answers its attempt ID
      runningAttempt: claimKey,

      // an attempt that settled with an outcome
      settledAttempt: async (item: string, key: string, value: unknown) => {
        const attemptId = await claimKey(item, key);

        await runTick(
          createScriptedWorker({
            starts: [],
            readings: [{ kind: 'done', outcome: 'built', value, usage: { kind: 'unavailable' } }],
          }),
          attemptId,
        );
      },
    },
  };
}

test('it counts the lost attempts of each key, with the reason and detail of its own newest return', async () => {
  const ctx = await setupTest();

  await ctx.seed.returnedAttempt('bx-1', 'build/1', 1000);
  await ctx.seed.returnedAttempt('bx-1', 'build/1', 3000);
  await ctx.seed.refusedAttempt('bx-1', 'review/1', 5000);

  const returns = await ctx.readReturns('bx-1');

  expect(returns).toStrictEqual({
    'build/1': { lostCount: 2, lastReason: 'lost', lastDetail: null },
    'review/1': { lostCount: 0, lastReason: 'not-now', lastDetail: 'the host is down' },
  });
});

test('it names the reason of the newest return of a key, and counts only the lost one', async () => {
  const ctx = await setupTest();

  await ctx.seed.returnedAttempt('bx-1', 'build/1', 1000);
  await ctx.seed.refusedAttempt('bx-1', 'build/1', 5000);

  const returns = await ctx.readReturns('bx-1');

  expect(returns).toStrictEqual({
    'build/1': { lostCount: 1, lastReason: 'not-now', lastDetail: 'the host is down' },
  });
});

test('it resets the lost count of a key at its retry', async () => {
  const ctx = await setupTest();

  await ctx.seed.returnedAttempt('bx-1', 'build/1');

  await writeRetry({
    store: ctx.store,
    item: 'bx-1',
    key: 'build/1',
    by: 'owner',
    version: 'v-hash-1',
    try: false,
    now: 5000,
  });

  const returns = await ctx.readReturns('bx-1');

  expect(returns).toStrictEqual({});
});

test('it counts the lost attempts claimed after the latest retry', async () => {
  const ctx = await setupTest();

  await ctx.seed.returnedAttempt('bx-1', 'build/1');

  await writeRetry({
    store: ctx.store,
    item: 'bx-1',
    key: 'build/1',
    by: 'owner',
    version: 'v-hash-1',
    try: false,
    now: 5000,
  });

  await ctx.seed.returnedAttempt('bx-1', 'build/1');

  const returns = await ctx.readReturns('bx-1');

  expect(returns).toStrictEqual({
    'build/1': { lostCount: 1, lastReason: 'lost', lastDetail: null },
  });
});

test('it counts a return after the latest retry of an attempt claimed before it', async () => {
  const ctx = await setupTest();
  const attemptId = await ctx.seed.runningAttempt('bx-1', 'build/1');

  await writeRetry({
    store: ctx.store,
    item: 'bx-1',
    key: 'build/1',
    by: 'owner',
    version: 'v-hash-1',
    try: false,
    now: 5000,
  });

  await ctx.runLostTick(attemptId);

  const returns = await ctx.readReturns('bx-1');

  expect(returns).toStrictEqual({
    'build/1': { lostCount: 1, lastReason: 'lost', lastDetail: null },
  });
});

test('it takes a new wanted time for a key wanted again after its retry', async () => {
  const ctx = await setupTest();

  await ctx.seed.settledAttempt('bx-1', 'build/1', {});

  await writeRetry({
    store: ctx.store,
    item: 'bx-1',
    key: 'build/1',
    by: 'owner',
    version: 'v-hash-1',
    try: false,
    now: 5000,
  });

  const times = await ctx.store.withTransaction((transaction) =>
    transaction.readWantedTimes('bx-1'),
  );

  expect(times).toStrictEqual([]);
});

test('it takes a new wanted time for a key already wanted again at its retry', async () => {
  const ctx = await setupTest();

  await ctx.seed.returnedAttempt('bx-1', 'build/1');
  await ctx.seed.wantedRun('bx-1', 'build/1');

  await writeRetry({
    store: ctx.store,
    item: 'bx-1',
    key: 'build/1',
    by: 'owner',
    version: 'v-hash-1',
    try: false,
    now: 5000,
  });

  const times = await ctx.store.withTransaction((transaction) =>
    transaction.readWantedTimes('bx-1'),
  );

  expect(times).toStrictEqual([]);
});

test('it cuts the history at the first claim under a key', async () => {
  const ctx = await setupTest();

  await writeRetry({
    store: ctx.store,
    item: 'bx-1',
    key: 'build/1',
    by: 'owner',
    version: 'v-hash-1',
    try: false,
    now: 5000,
  });

  await ctx.seed.settledAttempt('bx-1', 'build/1', {});

  await writeCancel({
    store: ctx.store,
    item: 'bx-1',
    itemType: 'bug',
    flow: 'fix',
    key: 'review/1',
    step: 'review',
    version: 'v-1',
    try: false,
    now: 1500,
  });

  const cut = await ctx.readClaimCut('bx-1', 'build/1');

  expect(cut).toStrictEqual({
    through: 1,
    history: [{ kind: 'retry', sequence: 1, key: 'build/1' }],
    recorded: { startCommit: '9f3a1c7' },
  });
});

test('it copies the history up to the cut into another item, and nothing after it', async () => {
  const ctx = await setupTest();

  await writeRetry({
    store: ctx.store,
    item: 'bx-1',
    key: 'review/1',
    by: 'owner',
    version: 'v-hash-1',
    try: false,
    now: 1200,
  });

  await ctx.seed.settledAttempt('bx-1', 'build/1', {});

  await writeRetry({
    store: ctx.store,
    item: 'bx-1',
    key: 'review/2',
    by: 'owner',
    version: 'v-hash-1',
    try: false,
    now: 5000,
  });

  await ctx.writeCopiedHistory('try/t_91c2', 'bx-1', 2);

  const copied = await ctx.readHistory('try/t_91c2');

  expect(copied).toStrictEqual([
    { kind: 'retry', sequence: 1, key: 'review/1' },
    {
      kind: 'attempt',
      sequence: 2,
      key: 'build/1',
      step: 'build',
      recipe: 'build-v1',
      version: 'v-hash-1',
      attemptId: expect.any(String),
      attempt: 1,
      input: { spec: 'Fix the parser' },
      settled: { kind: 'done', outcome: 'built' },
      value: {},
    },
  ]);
});

test('it answers null for the history at the claim of a key with no claim', async () => {
  const ctx = await setupTest();

  await writeRetry({
    store: ctx.store,
    item: 'bx-1',
    key: 'build/1',
    by: 'owner',
    version: 'v-hash-1',
    try: false,
    now: 5000,
  });

  const cut = await ctx.readClaimCut('bx-1', 'build/1');

  expect(cut).toBeNull();
});

test('it reads the history oldest first', async () => {
  const ctx = await setupTest();

  await writeCancel({
    store: ctx.store,
    item: 'bx-1',
    itemType: 'bug',
    flow: 'fix',
    key: 'build/1',
    step: 'build',
    version: 'v-1',
    try: false,
    now: 1500,
  });

  await writeRetry({
    store: ctx.store,
    item: 'bx-1',
    key: 'build/1',
    by: 'owner',
    version: 'v-hash-1',
    try: false,
    now: 5000,
  });

  const history = await ctx.readHistory('bx-1');

  expect(history).toStrictEqual([
    { kind: 'cancel', sequence: 1, key: 'build/1', step: 'build' },
    { kind: 'retry', sequence: 2, key: 'build/1' },
  ]);
});

test('#writeRetry records run.retried with the person who reopened the key', async () => {
  const ctx = await setupTest();

  await ctx.seed.wantedRun('bx-1', 'build/1');

  await writeRetry({
    store: ctx.store,
    item: 'bx-1',
    key: 'build/1',
    by: 'owner',
    version: 'v-hash-1',
    try: false,
    now: Date.UTC(2026, 11, 8, 9, 30),
  });

  const facts = await ctx.readFacts();

  expect(facts).toStrictEqual([
    {
      sequence: 1,
      type: 'run.retried',
      item: 'bx-1',
      at: '2026-12-08T09:30:00.000Z',
      version: 'v-hash-1',
      try: false,
      key: 'build/1',
      by: 'owner',
    },
  ]);
});

test('it reads an outcome with no value as null', async () => {
  const ctx = await setupTest();

  await ctx.seed.settledAttempt('bx-1', 'build/1', undefined);

  const history = await ctx.readHistory('bx-1');

  expect(history).toStrictEqual([
    {
      kind: 'attempt',
      sequence: 1,
      key: 'build/1',
      step: 'build',
      recipe: 'build-v1',
      version: 'v-hash-1',
      attemptId: expect.any(String),
      attempt: 1,
      input: { spec: 'Fix the parser' },
      settled: { kind: 'done', outcome: 'built' },
      value: null,
    },
  ]);
});

test('it reads an outcome that an earlier version stored with no value as null', async () => {
  const ctx = await setupTest();

  await ctx.seed.settledAttempt('bx-1', 'build/1', {});

  ctx.sqlite.run('UPDATE history SET value = NULL');

  const history = await ctx.readHistory('bx-1');

  expect(history).toStrictEqual([
    {
      kind: 'attempt',
      sequence: 1,
      key: 'build/1',
      step: 'build',
      recipe: 'build-v1',
      version: 'v-hash-1',
      attemptId: expect.any(String),
      attempt: 1,
      input: { spec: 'Fix the parser' },
      settled: { kind: 'done', outcome: 'built' },
      value: null,
    },
  ]);
});
