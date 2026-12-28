import { expect, onTestFinished, spyOn, test } from 'bun:test';
import {
  claimNext,
  closeItem,
  runAttemptTick,
  runForgets,
  runLateStartStop,
  writeCancel,
  writeRetry,
} from '@boxxy/dispatch';
import type { StoredAttempt, WantedRun } from '@boxxy/dispatch';
import { buildMockStartRequest } from '@boxxy/dispatch/test-utils/build-mock-start-request';
import { buildMockStoredEvaluation } from '@boxxy/dispatch/test-utils/build-mock-stored-evaluation';
import { buildMockStoredItem } from '@boxxy/dispatch/test-utils/build-mock-stored-item';
import { buildMockUsage } from '@boxxy/dispatch/test-utils/build-mock-usage';
import { buildMockWantedRun } from '@boxxy/dispatch/test-utils/build-mock-wanted-run';
import type { ScriptedWorker } from '@boxxy/dispatch/test-utils/create-scripted-worker';
import { createScriptedWorker } from '@boxxy/dispatch/test-utils/create-scripted-worker';
import { evaluate } from '@boxxy/engine';
import {
  defineFlow,
  defineLimit,
  definePool,
  defineRecipe,
  defineStep,
  defineWorker,
} from '@boxxy/kit';
import type { Fact, Reading, StartOutcome, WorkerPort } from '@boxxy/model';
import invariant from 'tiny-invariant';
import { z } from 'zod';
import { createSQLiteStore } from './create-sqlite-store.ts';
import { openStoreDatabase } from './open-store-database.ts';
import { createTestStoreDatabase } from './test-utils/create-test-store-database.ts';

async function setupTest() {
  const sqlite = await createTestStoreDatabase();

  const store = createSQLiteStore(sqlite);
  const agent = defineWorker({ name: 'agent', settings: z.object({}) });

  const builtSchema = z.object({
    sha: z.string(),
    bytes: z.string().transform(BigInt).optional(),
  });

  const build = defineStep({
    name: 'build',
    input: z.object({ spec: z.string() }),
    outcomes: { built: builtSchema },
  });

  const buildV1 = defineRecipe(build, {
    name: 'build-v1',
    worker: agent,
    settings: {},
    attempts: 1,
    returnedMax: 2,
    timeoutMinutes: 30,
  });

  const flow = defineFlow({
    name: 'fix',
    input: z.object({}),
    steps: { build },
    recipes: { build: buildV1 },
    async run(_item, steps) {
      await steps.build.start('build/1', { spec: 'Fix the parser' });
    },
  });

  const policy = {
    limits: [defineLimit({ name: 'agent-sessions', max: 2, counts: { worker: agent } })],
    pools: [definePool({ name: 'all', takes: {}, order: (run) => [run.wantedAt] })],
  };

  // the item's evaluation now wants `build/1`, as the refresh loop stores it
  const writeWanted = (item: string, run: Partial<WantedRun> = {}) =>
    store.withTransaction(async (transaction) => {
      await transaction.addChange(item);

      const changes = await transaction.readChanges(item);

      invariant(changes !== null, `the item ${item} has no change count`);

      await transaction.writeEvaluation({
        item,
        changes,
        evaluation: buildMockStoredEvaluation(),
        waits: 'evaluated',
        wanted: [buildMockWantedRun({ pool: 'all', ...run })],
      });
    });

  const claim = async (now: number) => {
    const claimed = await claimNext({
      store,
      policy,
      readWorkerPlugin: () => ({ plugin: 'agents', settings: {} }),
      now,
    });

    invariant(claimed.kind === 'claimed', 'the claim took no run');

    return claimed.attemptId;
  };

  const readAttempt = async (attemptId: string) => {
    const attempt = await store.withTransaction((transaction) =>
      transaction.readAttempt(attemptId),
    );

    invariant(attempt, `the attempt ${attemptId} is not in the store`);

    return attempt;
  };

  const tickAttempt = (worker: ScriptedWorker, attempt: StoredAttempt, now: number) =>
    runAttemptTick({
      store,
      worker,
      attempt,
      timeoutMinutes: buildV1.timeoutMinutes,
      now,
      plugin: 'agents',
      pluginSettings: {},
      readStartRequest: () =>
        Promise.resolve(buildMockStartRequest({ attemptId: attempt.attemptId })),
      parseOutcome: (_attempt, _outcome, value) => {
        const parsed = builtSchema.safeParse(value);

        const result = parsed.success
          ? { ok: true as const, value: parsed.data }
          : { ok: false as const, failure: parsed.error.issues.map((issue) => issue.message) };

        return Promise.resolve(result);
      },
    });

  return {
    sqlite,
    store,
    policy,
    query: (statement: string) => sqlite.query(statement).all(),
    readOpenAttempts: () => store.withTransaction((transaction) => transaction.readOpenAttempts()),
    claim,
    readAttempt,

    tick: async (worker: ScriptedWorker, attemptId: string, now: number) => {
      const attempt = await readAttempt(attemptId);

      return tickAttempt(worker, attempt, now);
    },

    // a tick over the attempt as it read it, before a later write
    tickAttempt,

    readHistory: (item: string) =>
      store.withTransaction((transaction) => transaction.readHistory(item)),

    readFacts: () =>
      store.withTransaction((transaction) =>
        transaction.readFacts({ after: 0, through: null, limit: 100 }),
      ),

    readSeatCounts: () => store.withTransaction((transaction) => transaction.readSeatCounts()),

    readForgettable: () => store.withTransaction((transaction) => transaction.readForgettable()),

    writeForgotten: (attemptId: string, at: number) =>
      store.withTransaction((transaction) => transaction.writeForgotten({ attemptId, at })),

    writeLateSession: (attemptId: string, session: string) =>
      store.withTransaction((transaction) => transaction.writeLateSession({ attemptId, session })),

    writeForgetFailure: (attemptId: string, failure: string, at: number) =>
      store.withTransaction((transaction) =>
        transaction.writeForgetFailure({ attemptId, failure, at }),
      ),

    // forgets with `agent` as the one worker the plug-ins host
    runForgets: (agentWorker: WorkerPort, now: number) =>
      runForgets({
        store,
        findWorker: (worker) => (worker === 'agent' ? agentWorker : null),
        now,
      }),

    cancelRun: (item: string, key: string, now: number) =>
      writeCancel({
        store,
        item,
        itemType: 'bug',
        flow: 'fix',
        key,
        step: 'build',
        version: 'v-1',
        try: false,
        now,
      }),

    closeItem: (item: string, now: number) =>
      closeItem({ store, key: item, reason: 'no longer wanted', live: 'v-1', now }),

    evaluateItem: async (item: string) => {
      const inputs = await store.withTransaction(async (transaction) => ({
        history: await transaction.readHistory(item),
        returned: await transaction.readReturns(item),
      }));

      return evaluate({
        flow,
        itemType: { name: 'bug', schema: z.object({}), flow },
        item: { key: item, type: 'bug', title: 'Fix the parser', body: '', fields: {} },
        history: inputs.history,
        going: [],
        returned: inputs.returned,
        drain: () =>
          new Promise<void>((resolve) => {
            setImmediate(resolve);
          }),
      });
    },

    seed: {
      // an item whose `build/1` run the claim took
      claimedAttempt: async (item: string, now: number) => {
        await writeWanted(item);

        return claim(now);
      },

      // a claimed attempt the worker started
      runningAttempt: async (item: string, now: number) => {
        await writeWanted(item);

        const attemptId = await claim(now);
        const attempt = await readAttempt(attemptId);

        await runAttemptTick({
          store,
          worker: createScriptedWorker({
            starts: [{ kind: 'started', session: 'ses_1', recorded: {} }],
            readings: [],
          }),
          attempt,
          timeoutMinutes: null,
          now,
          plugin: 'agents',
          pluginSettings: {},
          readStartRequest: () => Promise.resolve(buildMockStartRequest({ attemptId })),
          parseOutcome: () => Promise.resolve({ ok: false, failure: [] }),
        });

        return attemptId;
      },

      wantedAgain: writeWanted,

      // an attempt that started the session `ses_1`, and that the worker then returned with `not-now`
      returnedAttempt: async (item: string, run: Partial<WantedRun>, now: number) => {
        await writeWanted(item, run);

        const attemptId = await claim(now);

        const worker = createScriptedWorker({
          starts: [{ kind: 'started', session: 'ses_1', recorded: {} }],
          readings: [{ kind: 'not-now', reason: 'the host is down', usage: buildMockUsage() }],
        });

        const claimed = await readAttempt(attemptId);

        await tickAttempt(worker, claimed, now);

        const running = await readAttempt(attemptId);

        await tickAttempt(worker, running, now);

        return attemptId;
      },

      // an attempt whose start the worker refused with `not-now`
      refusedAttempt: async (item: string, now: number) => {
        await writeWanted(item);

        const attemptId = await claim(now);

        const worker = createScriptedWorker({
          starts: [{ kind: 'refused', cause: 'not-now', reason: 'the host is down' }],
          readings: [],
        });

        const claimed = await readAttempt(attemptId);

        await tickAttempt(worker, claimed, now);

        return attemptId;
      },

      // an attempt whose start gave no answer, and that the worker returned with `not-now` at its timeout
      unansweredAttempt: async (item: string, now: number) => {
        await writeWanted(item);

        const attemptId = await claim(now);

        const worker = createScriptedWorker({
          starts: [{ kind: 'unknown', reason: 'the start gave no answer' }],
          readings: [{ kind: 'not-now', reason: 'the host is down', usage: buildMockUsage() }],
        });

        const claimed = await readAttempt(attemptId);

        await tickAttempt(worker, claimed, now);

        const reconciling = await readAttempt(attemptId);

        await tickAttempt(worker, reconciling, now + 1_800_000);

        return attemptId;
      },

      // an open item, as the store holds it once filed
      openItem: (item: string) =>
        store.withTransaction((transaction) =>
          transaction.writeItem(buildMockStoredItem({ key: item })),
        ),

      // the item now wants the run, and a claim takes it
      claimedRun: async (item: string, run: Partial<WantedRun>, now: number) => {
        await writeWanted(item, run);

        return claim(now);
      },
    },
  };
}

test('it starts a claimed attempt and stores what the worker recorded', async () => {
  const ctx = await setupTest();
  const attemptId = await ctx.seed.claimedAttempt('bx-1', 1000);

  const worker = createScriptedWorker({
    starts: [{ kind: 'started', session: 'ses_9', recorded: { startCommit: '9f2c' } }],
    readings: [],
  });

  await ctx.tick(worker, attemptId, 2000);

  const attempt = await ctx.readAttempt(attemptId);

  expect(attempt).toStrictEqual({
    attemptId,
    item: 'bx-1',
    itemType: 'bug',
    flow: 'fix',
    key: 'build/1',
    step: 'build',
    recipe: 'build-v1',
    try: false,
    version: 'v-hash-1',
    worker: 'agent',
    function: null,
    attempt: 1,
    input: { spec: 'Fix the parser' },
    pool: 'all',
    state: 'running',
    session: 'ses_9',
    recorded: { startCommit: '9f2c' },
    continues: null,
    resumable: null,
    usage: null,
    claimedAt: 1000,
    startedAt: 2000,
    cancelled: false,
  });
});

test.each([
  { reading: { kind: 'gone' } as const },
  {
    reading: { kind: 'not-now', reason: 'the host is down', usage: buildMockUsage() } as const,
  },
])(
  'it returns the attempt on a $reading.kind reading, and spends none of the recipe attempts',
  async (row) => {
    const ctx = await setupTest();
    const attemptId = await ctx.seed.runningAttempt('bx-1', 1000);

    const worker = createScriptedWorker({ starts: [], readings: [row.reading] });

    await ctx.tick(worker, attemptId, 2000);

    const evaluation = await ctx.evaluateItem('bx-1');

    expect(evaluation).toStrictEqual({
      intents: [
        {
          kind: 'start',
          key: 'build/1',
          step: 'build',
          recipe: 'build-v1',
          state: 'wanted',
          input: { spec: 'Fix the parser' },
          continues: null,
          fields: {},
        },
      ],
      verdict: { kind: 'waiting' },
      reads: ['build/1'],
      awaits: [],
      faults: [],
    });
  },
);

test('#runAttemptTick starts an attempt with its worker plug-in settings from the claimed version', async () => {
  const ctx = await setupTest();
  const attemptId = await ctx.seed.claimedAttempt('bx-1', 1000);
  const attempt = await ctx.readAttempt(attemptId);

  const worker = createScriptedWorker({
    starts: [{ kind: 'started', session: 'ses_9', recorded: {} }],
    readings: [],
  });

  await runAttemptTick({
    store: ctx.store,
    worker,
    attempt,
    timeoutMinutes: null,
    now: 2000,
    plugin: 'agents',
    pluginSettings: {
      agents: { skills: { source: 'acme/skills', ref: '4be1c0de' } },
      writing: { tone: 'plain' },
    },
    readStartRequest: () => Promise.resolve(buildMockStartRequest({ attemptId })),
    parseOutcome: () => Promise.resolve({ ok: false, failure: [] }),
  });

  expect(worker.requests).toStrictEqual([
    buildMockStartRequest({
      attemptId,
      pluginSettings: { skills: { source: 'acme/skills', ref: '4be1c0de' } },
    }),
  ]);
});

test('it answers returned for an attempt the worker has no trace of', async () => {
  const ctx = await setupTest();
  const attemptId = await ctx.seed.runningAttempt('bx-1', 1000);

  const worker = createScriptedWorker({ starts: [], readings: [{ kind: 'gone' }] });

  const state = await ctx.tick(worker, attemptId, 2000);

  expect(state).toBe('returned');
});

test('it frees the seats of a returned attempt and writes no history entry', async () => {
  const ctx = await setupTest();
  const attemptId = await ctx.seed.runningAttempt('bx-1', 1000);

  const worker = createScriptedWorker({ starts: [], readings: [{ kind: 'gone' }] });

  await ctx.tick(worker, attemptId, 2000);

  const stored = { seats: await ctx.readSeatCounts(), history: await ctx.readHistory('bx-1') };

  expect(stored).toStrictEqual({ seats: new Map(), history: [] });
});

test('it holds the item once the worker lost its run as often as the recipe allows, with a not-now return between', async () => {
  const ctx = await setupTest();
  const first = await ctx.seed.runningAttempt('bx-1', 1000);

  await ctx.tick(createScriptedWorker({ starts: [], readings: [{ kind: 'gone' }] }), first, 2000);

  const second = await ctx.seed.claimedAttempt('bx-1', 3000);

  await ctx.tick(
    createScriptedWorker({
      starts: [{ kind: 'refused', cause: 'not-now', reason: 'the host is down' }],
      readings: [],
    }),
    second,
    4000,
  );

  const third = await ctx.seed.runningAttempt('bx-1', 100_000);

  await ctx.tick(
    createScriptedWorker({ starts: [], readings: [{ kind: 'gone' }] }),
    third,
    101_000,
  );

  const evaluation = await ctx.evaluateItem('bx-1');

  expect(evaluation.verdict).toStrictEqual({
    kind: 'hold',
    reason: 'returns used up: lost',
    key: 'build/1',
  });
});

test('it returns a start refused as not-now, and claims nothing from its pool for a minute', async () => {
  const ctx = await setupTest();
  const attemptId = await ctx.seed.claimedAttempt('bx-1', 1000);

  const worker = createScriptedWorker({
    starts: [{ kind: 'refused', cause: 'not-now', reason: 'no free slot' }],
    readings: [],
  });

  await ctx.tick(worker, attemptId, 2000);
  await ctx.seed.wantedAgain('bx-1');

  const claimed = await claimNext({
    store: ctx.store,
    policy: ctx.policy,
    readWorkerPlugin: () => ({ plugin: 'agents', settings: {} }),
    now: 61_999,
  });

  expect(claimed).toStrictEqual({
    kind: 'none',
    waiting: 1,
    blocked: [],
  });
});

test('it claims from a backed-off pool once its minute has passed', async () => {
  const ctx = await setupTest();
  const attemptId = await ctx.seed.claimedAttempt('bx-1', 1000);

  const worker = createScriptedWorker({
    starts: [{ kind: 'refused', cause: 'not-now', reason: 'the host is down' }],
    readings: [],
  });

  await ctx.tick(worker, attemptId, 2000);
  await ctx.seed.wantedAgain('bx-1');

  const claimed = await claimNext({
    store: ctx.store,
    policy: ctx.policy,
    readWorkerPlugin: () => ({ plugin: 'agents', settings: {} }),
    now: 62_000,
  });

  expect(claimed).toStrictEqual({
    kind: 'claimed',
    attemptId: expect.any(String),
    item: 'bx-1',
    key: 'build/1',
    pool: 'all',
  });
});

test('it settles a done reading with the value the outcome schema parsed', async () => {
  const ctx = await setupTest();
  const attemptId = await ctx.seed.runningAttempt('bx-1', 1000);

  const worker = createScriptedWorker({
    starts: [],
    readings: [
      {
        kind: 'done',
        outcome: 'built',
        value: { sha: 'abc', extra: 1 },
        usage: buildMockUsage(),
        touched: ['x'],
      },
    ],
  });

  await ctx.tick(worker, attemptId, 2000);

  const history = await ctx.readHistory('bx-1');

  expect(history).toStrictEqual([
    {
      kind: 'attempt',
      sequence: 1,
      key: 'build/1',
      step: 'build',
      recipe: 'build-v1',
      version: 'v-hash-1',
      attemptId,
      attempt: 1,
      input: { spec: 'Fix the parser' },
      settled: { kind: 'done', outcome: 'built' },
      value: { sha: 'abc' },
    },
  ]);
});

test('it fails a done reading whose value the outcome schema refuses', async () => {
  const ctx = await setupTest();
  const attemptId = await ctx.seed.runningAttempt('bx-1', 1000);

  const worker = createScriptedWorker({
    starts: [],
    readings: [{ kind: 'done', outcome: 'built', value: { sha: 7 }, usage: buildMockUsage() }],
  });

  await ctx.tick(worker, attemptId, 2000);

  const history = await ctx.readHistory('bx-1');

  expect(history.map((entry) => entry.kind === 'attempt' && entry.settled)).toStrictEqual([
    { kind: 'failed', cause: expect.stringContaining('string') },
  ]);
});

test.each([
  {
    value: 'the store cannot save once parsed',
    done: { sha: 'abc', bytes: '10' },
    cause: "the deployment gave a value that can't be saved: ",
  },
  {
    value: 'cannot leave its process',
    done: { sha: () => 'abc' },
    cause: "the worker gave a value that can't leave its process: ",
  },
])('it fails a done reading with a value that $value', async (row) => {
  const ctx = await setupTest();
  const attemptId = await ctx.seed.runningAttempt('bx-1', 1000);

  const worker = createScriptedWorker({
    starts: [],
    readings: [{ kind: 'done', outcome: 'built', value: row.done, usage: buildMockUsage() }],
  });

  await ctx.tick(worker, attemptId, 2000);

  const history = await ctx.readHistory('bx-1');

  expect(history).toStrictEqual([
    {
      kind: 'attempt',
      sequence: 1,
      key: 'build/1',
      step: 'build',
      recipe: 'build-v1',
      version: 'v-hash-1',
      attemptId,
      attempt: 1,
      input: { spec: 'Fix the parser' },
      settled: { kind: 'failed', cause: expect.stringContaining(row.cause) },
      value: null,
    },
  ]);
});

test('it stops a running attempt whose key was cancelled, and settles it as cancelled', async () => {
  const ctx = await setupTest();
  const attemptId = await ctx.seed.runningAttempt('bx-1', 1000);

  const worker = createScriptedWorker({
    starts: [],
    readings: [{ kind: 'going', lastActivityAt: 1500, usage: buildMockUsage() }],
  });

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

  const state = await ctx.tick(worker, attemptId, 2000);

  expect({ state, calls: worker.calls }).toStrictEqual({
    state: 'cancelled',
    calls: [`read ${attemptId}`, `stop ${attemptId}`],
  });
});

test('it writes the cancel entry before the cancelled attempt entry', async () => {
  const ctx = await setupTest();
  const attemptId = await ctx.seed.runningAttempt('bx-1', 1000);

  const worker = createScriptedWorker({
    starts: [],
    readings: [{ kind: 'going', lastActivityAt: 1500, usage: buildMockUsage() }],
  });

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

  await ctx.tick(worker, attemptId, 2000);

  const history = await ctx.readHistory('bx-1');

  expect(history).toStrictEqual([
    { kind: 'cancel', sequence: 1, key: 'build/1', step: 'build' },
    {
      kind: 'attempt',
      sequence: 2,
      key: 'build/1',
      step: 'build',
      recipe: 'build-v1',
      version: 'v-hash-1',
      attemptId,
      attempt: 1,
      input: { spec: 'Fix the parser' },
      settled: { kind: 'cancelled' },
      value: null,
    },
  ]);
});

test('it keeps a result that settled before the cancel', async () => {
  const ctx = await setupTest();
  const attemptId = await ctx.seed.runningAttempt('bx-1', 1000);

  const worker = createScriptedWorker({
    starts: [],
    readings: [{ kind: 'done', outcome: 'built', value: { sha: 'abc' }, usage: buildMockUsage() }],
  });

  await ctx.tick(worker, attemptId, 2000);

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

  const attempt = await ctx.readAttempt(attemptId);

  expect(attempt.state).toBe('succeeded');
});

test('it stops a starting attempt whose key was cancelled, since its start may have reached the worker', async () => {
  const ctx = await setupTest();
  const attemptId = await ctx.seed.claimedAttempt('bx-1', 1000);

  const worker = createScriptedWorker({ starts: [], readings: [] });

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

  const state = await ctx.tick(worker, attemptId, 2000);

  expect({ state, calls: worker.calls }).toStrictEqual({
    state: 'cancelled',
    calls: [`stop ${attemptId}`],
  });
});

test('it settles as cancelled, with the reading usage, an attempt whose cancel committed while the worker reported done', async () => {
  const ctx = await setupTest();
  const attemptId = await ctx.seed.runningAttempt('bx-1', 1000);
  const attempt = await ctx.readAttempt(attemptId);

  const worker = createScriptedWorker({
    starts: [],
    readings: [{ kind: 'done', outcome: 'built', value: { sha: 'abc' }, usage: buildMockUsage() }],
  });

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

  const state = await ctx.tickAttempt(worker, attempt, 2000);
  const stored = await ctx.readAttempt(attemptId);

  expect({ state, usage: stored.usage }).toStrictEqual({
    state: 'cancelled',
    usage: buildMockUsage(),
  });
});

test('it stores the start answer of a reconciling attempt the worker reports going', async () => {
  const ctx = await setupTest();
  const attemptId = await ctx.seed.claimedAttempt('bx-1', 1000);

  const worker = createScriptedWorker({
    starts: [
      { kind: 'unknown', reason: 'the call timed out' },
      { kind: 'started', session: 'ses_2', recorded: { startCommit: '9f2c' } },
    ],
    readings: [{ kind: 'going', lastActivityAt: 2500, usage: buildMockUsage() }],
  });

  await ctx.tick(worker, attemptId, 2000);
  await ctx.tick(worker, attemptId, 3000);

  const attempt = await ctx.readAttempt(attemptId);

  expect(attempt).toMatchObject({
    state: 'running',
    session: 'ses_2',
    recorded: { startCommit: '9f2c' },
    startedAt: 3000,
  });
});

test('it writes attempt.started before attempt.settled for a reconciling attempt the worker reports done', async () => {
  const ctx = await setupTest();
  const attemptId = await ctx.seed.claimedAttempt('bx-1', 1000);

  const done: Reading = {
    kind: 'done',
    outcome: 'built',
    value: { sha: 'abc' },
    usage: buildMockUsage(),
  };

  const worker = createScriptedWorker({
    starts: [
      { kind: 'unknown', reason: 'the call timed out' },
      { kind: 'started', session: 'ses_2', recorded: { startCommit: '9f2c' } },
    ],
    readings: [done, done],
  });

  await ctx.tick(worker, attemptId, 2000);
  await ctx.tick(worker, attemptId, 3000);
  await ctx.tick(worker, attemptId, 4000);

  const facts = await ctx.readFacts();

  expect(facts).toStrictEqual([
    expect.objectContaining({ type: 'attempt.claimed' }),
    expect.objectContaining({ type: 'attempt.started', recorded: { startCommit: '9f2c' } }),
    expect.objectContaining({ type: 'attempt.settled', how: { kind: 'done', outcome: 'built' } }),
  ]);
});

test('it settles a reconciling attempt the worker reports done past its timeout', async () => {
  const ctx = await setupTest();
  const attemptId = await ctx.seed.claimedAttempt('bx-1', 1000);

  const worker = createScriptedWorker({
    starts: [
      { kind: 'unknown', reason: 'the call timed out' },
      { kind: 'unknown', reason: 'the call timed out' },
    ],
    readings: [{ kind: 'done', outcome: 'built', value: { sha: 'abc' }, usage: buildMockUsage() }],
  });

  await ctx.tick(worker, attemptId, 2000);

  const state = await ctx.tick(worker, attemptId, 1000 + 31 * 60_000);

  expect(state).toBe('succeeded');
});

test('it times out a reconciling attempt whose start answer stays unknown', async () => {
  const ctx = await setupTest();
  const attemptId = await ctx.seed.claimedAttempt('bx-1', 1000);

  const worker = createScriptedWorker({
    starts: [{ kind: 'unknown', reason: 'the call timed out' }],
    readings: [{ kind: 'gone' }],
  });

  await ctx.tick(worker, attemptId, 2000);

  const state = await ctx.tick(worker, attemptId, 1000 + 30 * 60_000);

  expect({ state, seats: await ctx.readSeatCounts() }).toStrictEqual({
    state: 'failed',
    seats: new Map(),
  });
});

test('it doubles the back-off of a pool whose attempts return as not-now in a row', async () => {
  const ctx = await setupTest();
  const first = await ctx.seed.runningAttempt('bx-1', 1000);

  await ctx.tick(
    createScriptedWorker({
      starts: [],
      readings: [{ kind: 'not-now', reason: 'the host is down', usage: buildMockUsage() }],
    }),
    first,
    2000,
  );

  const second = await ctx.seed.runningAttempt('bx-2', 70_000);

  await ctx.tick(
    createScriptedWorker({
      starts: [],
      readings: [{ kind: 'not-now', reason: 'the host is down', usage: buildMockUsage() }],
    }),
    second,
    80_000,
  );

  const backoffs = await ctx.store.withTransaction((transaction) => transaction.readPoolBackoffs());

  expect(backoffs).toStrictEqual(new Map([['all', { returns: 2, until: 80_000 + 120_000 }]]));
});

test('it removes the wanted run of a key cancelled before any claim', async () => {
  const ctx = await setupTest();

  await ctx.seed.wantedAgain('bx-1');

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

  const runs = await ctx.store.withTransaction((transaction) => transaction.readWantedRuns());

  expect(runs).toStrictEqual([]);
});

test('it starts again an attempt whose start answer was unknown and that the worker has no trace of', async () => {
  const ctx = await setupTest();
  const attemptId = await ctx.seed.claimedAttempt('bx-1', 1000);

  const worker = createScriptedWorker({
    starts: [
      { kind: 'unknown', reason: 'the call timed out' },
      { kind: 'started', session: 'ses_2', recorded: {} },
    ],
    readings: [{ kind: 'gone' }],
  });

  await ctx.tick(worker, attemptId, 2000);

  const state = await ctx.tick(worker, attemptId, 3000);

  expect({ state, calls: worker.calls }).toStrictEqual({
    state: 'running',
    calls: [`start ${attemptId}`, `read ${attemptId}`, `start ${attemptId}`],
  });
});

test('it stops an attempt past its timeout and settles it as timed out', async () => {
  const ctx = await setupTest();
  const attemptId = await ctx.seed.runningAttempt('bx-1', 1000);

  const worker = createScriptedWorker({
    starts: [],
    readings: [{ kind: 'going', lastActivityAt: 1500, usage: buildMockUsage() }],
  });

  await ctx.tick(worker, attemptId, 1000 + 30 * 60_000);

  const history = await ctx.readHistory('bx-1');

  expect(history.map((entry) => entry.kind === 'attempt' && entry.settled)).toStrictEqual([
    { kind: 'timed-out' },
  ]);
});

test('it stores the usage of a going reading', async () => {
  const ctx = await setupTest();
  const attemptId = await ctx.seed.runningAttempt('bx-1', 1000);

  const worker = createScriptedWorker({
    starts: [],
    readings: [{ kind: 'going', lastActivityAt: 1500, usage: buildMockUsage() }],
  });

  await ctx.tick(worker, attemptId, 2000);

  const attempt = await ctx.readAttempt(attemptId);

  expect(attempt.usage).toStrictEqual(buildMockUsage());
});

test('it reads the open attempts oldest claim first, and leaves out the ended ones', async () => {
  const ctx = await setupTest();
  const ended = await ctx.seed.runningAttempt('bx-1', 1000);

  await ctx.tick(createScriptedWorker({ starts: [], readings: [{ kind: 'gone' }] }), ended, 1500);

  const older = await ctx.seed.claimedAttempt('bx-2', 2000);
  const newer = await ctx.seed.claimedAttempt('bx-3', 3000);
  const open = await ctx.readOpenAttempts();

  expect(open.map((attempt) => attempt.attemptId)).toStrictEqual([older, newer]);
});

test("it reads only the item's open attempts when the read names an item", async () => {
  const ctx = await setupTest();

  await ctx.seed.claimedAttempt('bx-1', 1000);

  const named = await ctx.seed.claimedAttempt('bx-2', 2000);

  const open = await ctx.store.withTransaction((transaction) =>
    transaction.readOpenAttempts('bx-2'),
  );

  expect(open.map((attempt) => attempt.attemptId)).toStrictEqual([named]);
});

test('it gives an attempt the newest attempt under the key its run continues', async () => {
  const ctx = await setupTest();
  const first = await ctx.seed.runningAttempt('bx-1', 1000);

  await ctx.tick(createScriptedWorker({ starts: [], readings: [{ kind: 'gone' }] }), first, 1500);

  const continuing = await ctx.seed.claimedRun(
    'bx-1',
    { key: 'review/1', step: 'review', continues: 'build/1' },
    2000,
  );

  const attempt = await ctx.readAttempt(continuing);

  expect(attempt.continues).toStrictEqual({ attemptId: first, session: 'ses_1' });
});

test("it gives an attempt the run's attempt that a not-now return ended with a session", async () => {
  const ctx = await setupTest();
  const returned = await ctx.seed.returnedAttempt('bx-1', {}, 1000);
  const next = await ctx.seed.claimedAttempt('bx-1', 1_000_000);
  const attempt = await ctx.readAttempt(next);

  expect(attempt.resumable).toStrictEqual({ attemptId: returned, session: 'ses_1' });
});

test('it looks past refused starts to the returned attempt with a session, after a store reopen too', async () => {
  const ctx = await setupTest();
  const returned = await ctx.seed.returnedAttempt('bx-1', {}, 1000);

  await ctx.seed.refusedAttempt('bx-1', 1_000_000);
  await ctx.seed.refusedAttempt('bx-1', 2_000_000);

  const next = await ctx.seed.claimedAttempt('bx-1', 3_000_000);
  const attempt = await ctx.readAttempt(next);
  const reopened = await openStoreDatabase(ctx.sqlite.filename);

  onTestFinished(() => {
    reopened.close();
  });

  const reread = await createSQLiteStore(reopened).withTransaction((transaction) =>
    transaction.readAttempt(next),
  );

  expect([attempt.resumable, reread?.resumable]).toStrictEqual([
    { attemptId: returned, session: 'ses_1' },
    { attemptId: returned, session: 'ses_1' },
  ]);
});

test("it gives an attempt the run's not-now return whose start answered with a session only afterwards", async () => {
  const ctx = await setupTest();

  const worker = createScriptedWorker({ starts: [], readings: [] });

  const late = await ctx.seed.unansweredAttempt('bx-1', 1000);

  await runLateStartStop({
    store: ctx.store,
    attemptId: late,
    outcome: { kind: 'started', session: 'ses_late', recorded: {} },
    findWorker: () => worker,
  });

  const next = await ctx.seed.claimedAttempt('bx-1', 3_000_000);
  const attempt = await ctx.readAttempt(next);

  expect(attempt.resumable).toStrictEqual({ attemptId: late, session: 'ses_late' });
});

test("it gives an attempt both its run's returned attempt and the attempt its run continues", async () => {
  const ctx = await setupTest();
  const first = await ctx.seed.runningAttempt('bx-1', 1000);

  await ctx.tick(createScriptedWorker({ starts: [], readings: [{ kind: 'gone' }] }), first, 1500);

  const returned = await ctx.seed.returnedAttempt(
    'bx-1',
    { key: 'build/2', continues: 'build/1' },
    2000,
  );

  const next = await ctx.seed.claimedRun(
    'bx-1',
    { key: 'build/2', continues: 'build/1' },
    1_000_000,
  );

  const attempt = await ctx.readAttempt(next);

  expect({ resumable: attempt.resumable, continues: attempt.continues }).toStrictEqual({
    resumable: { attemptId: returned, session: 'ses_1' },
    continues: { attemptId: first, session: 'ses_1' },
  });
});

test.each([
  { end: 'lost', reading: { kind: 'gone' } as const },
  {
    end: 'failed',
    reading: { kind: 'failed', reason: 'the build broke', usage: buildMockUsage() } as const,
  },
  {
    end: 'settled',
    reading: {
      kind: 'done',
      outcome: 'built',
      value: { sha: '9f2c' },
      usage: buildMockUsage(),
    } as const,
  },
])(
  'it gives an attempt none to resume after one that ended as $end, whatever came before',
  async (row) => {
    const ctx = await setupTest();

    await ctx.seed.returnedAttempt('bx-1', {}, 1000);

    const ended = await ctx.seed.runningAttempt('bx-1', 1_000_000);

    await ctx.tick(createScriptedWorker({ starts: [], readings: [row.reading] }), ended, 1_000_500);

    const next = await ctx.seed.claimedAttempt('bx-1', 2_000_000);
    const attempt = await ctx.readAttempt(next);

    expect(attempt.resumable).toBeNull();
  },
);

test.each([
  { change: 'worker', worker: 'script', function: null },
  { change: 'function', worker: 'agent', function: 'lint' },
])('it gives an attempt none to resume on another $change', async (row) => {
  const ctx = await setupTest();

  await ctx.seed.returnedAttempt('bx-1', {}, 1000);

  const next = await ctx.seed.claimedRun(
    'bx-1',
    {
      ranWith: {
        recipeHash: 'rh-build-2',
        worker: row.worker,
        function: row.function,
        inputs: {},
      },
    },
    1_000_000,
  );

  const attempt = await ctx.readAttempt(next);

  expect(attempt.resumable).toBeNull();
});

test('it gives an attempt none to resume once a person retried the run', async () => {
  const ctx = await setupTest();

  await ctx.seed.returnedAttempt('bx-1', {}, 1000);

  await writeRetry({
    store: ctx.store,
    item: 'bx-1',
    key: 'build/1',
    by: 'owner',
    version: 'v-1',
    try: false,
    now: 2000,
  });

  const next = await ctx.seed.claimedAttempt('bx-1', 1_000_000);
  const attempt = await ctx.readAttempt(next);

  expect(attempt.resumable).toBeNull();
});

test('it stores the reason of a return', async () => {
  const ctx = await setupTest();
  const attemptId = await ctx.seed.runningAttempt('bx-1', 1000);

  const worker = createScriptedWorker({ starts: [], readings: [{ kind: 'gone' }] });

  await ctx.tick(worker, attemptId, 2000);

  expect(ctx.query('SELECT state, return_reason FROM attempts')).toStrictEqual([
    { state: 'returned', return_reason: 'lost' },
  ]);
});

test('it stores the last activity of a going reading', async () => {
  const ctx = await setupTest();
  const attemptId = await ctx.seed.runningAttempt('bx-1', 1000);

  const worker = createScriptedWorker({
    starts: [],
    readings: [{ kind: 'going', lastActivityAt: 1500, usage: buildMockUsage() }],
  });

  await ctx.tick(worker, attemptId, 2000);

  expect(ctx.query('SELECT last_activity_at FROM attempts')).toStrictEqual([
    { last_activity_at: 1500 },
  ]);
});

test('it stores the outside ids a settled attempt touched', async () => {
  const ctx = await setupTest();
  const attemptId = await ctx.seed.runningAttempt('bx-1', 1000);

  const worker = createScriptedWorker({
    starts: [],
    readings: [
      {
        kind: 'failed',
        reason: 'the tests failed',
        usage: buildMockUsage(),
        touched: ['github:pull_request:1'],
      },
    ],
  });

  await ctx.tick(worker, attemptId, 2000);

  expect(ctx.query('SELECT state, touched FROM attempts')).toStrictEqual([
    { state: 'failed', touched: '["github:pull_request:1"]' },
  ]);
});

test('it returns a closing attempt that the worker lost', async () => {
  const ctx = await setupTest();
  const attemptId = await ctx.seed.runningAttempt('bx-1', 1000);

  await ctx.store.withTransaction((transaction) =>
    transaction.writeAttemptState({ attemptId, state: 'closing' }),
  );

  const state = await ctx.tick(
    createScriptedWorker({ starts: [], readings: [{ kind: 'gone' }] }),
    attemptId,
    2000,
  );

  expect(state).toBe('returned');
});

test('it writes attempt.started with what the worker recorded at the start', async () => {
  const ctx = await setupTest();
  const attemptId = await ctx.seed.claimedAttempt('bx-1', 1000);

  const worker = createScriptedWorker({
    starts: [{ kind: 'started', session: 'ses_9', recorded: { startCommit: '9f2c' } }],
    readings: [],
  });

  await ctx.tick(worker, attemptId, Date.UTC(2026, 11, 8, 9, 30));

  const facts = await ctx.readFacts();

  expect(facts.at(-1)).toStrictEqual({
    sequence: 2,
    type: 'attempt.started',
    item: 'bx-1',
    at: '2026-12-08T09:30:00.000Z',
    version: 'v-hash-1',
    try: false,
    attempt: {
      itemType: 'bug',
      flow: 'fix',
      step: 'build',
      key: 'build/1',
      attemptId,
      attempt: 1,
    },
    recorded: { startCommit: '9f2c' },
  });
});

test('it writes attempt.settled with the outcome, its parsed value, the usage and what it touched', async () => {
  const ctx = await setupTest();
  const attemptId = await ctx.seed.runningAttempt('bx-1', 1000);

  const worker = createScriptedWorker({
    starts: [],
    readings: [
      {
        kind: 'done',
        outcome: 'built',
        value: { sha: 'abc', extra: 1 },
        usage: buildMockUsage(),
        touched: ['github:pull_request:412'],
      },
    ],
  });

  await ctx.tick(worker, attemptId, Date.UTC(2026, 11, 8, 9, 30));

  const facts = await ctx.readFacts();

  expect(facts.at(-1)).toStrictEqual({
    sequence: 3,
    type: 'attempt.settled',
    item: 'bx-1',
    at: '2026-12-08T09:30:00.000Z',
    version: 'v-hash-1',
    try: false,
    attempt: {
      itemType: 'bug',
      flow: 'fix',
      step: 'build',
      key: 'build/1',
      attemptId,
      attempt: 1,
    },
    how: { kind: 'done', outcome: 'built' },
    value: { sha: 'abc' },
    usage: buildMockUsage(),
    touched: ['github:pull_request:412'],
  });
});

test('it writes attempt.settled with an unavailable usage for an attempt with no reading', async () => {
  const ctx = await setupTest();
  const attemptId = await ctx.seed.claimedAttempt('bx-1', 1000);

  const worker = createScriptedWorker({
    starts: [{ kind: 'refused', cause: 'other', reason: 'unknown model' }],
    readings: [],
  });

  await ctx.tick(worker, attemptId, 2000);

  const facts = await ctx.readFacts();

  expect(facts.at(-1)).toStrictEqual(
    expect.objectContaining({
      type: 'attempt.settled',
      how: { kind: 'failed', cause: 'unknown model' },
      usage: { kind: 'unavailable' },
    }),
  );
});

test('it writes attempt.returned with the reason, the detail and the usage', async () => {
  const ctx = await setupTest();
  const attemptId = await ctx.seed.runningAttempt('bx-1', 1000);

  const worker = createScriptedWorker({
    starts: [],
    readings: [{ kind: 'not-now', reason: 'the host is down', usage: buildMockUsage() }],
  });

  await ctx.tick(worker, attemptId, Date.UTC(2026, 11, 8, 9, 30));

  const facts = await ctx.readFacts();

  expect(facts.at(-1)).toStrictEqual({
    sequence: 3,
    type: 'attempt.returned',
    item: 'bx-1',
    at: '2026-12-08T09:30:00.000Z',
    version: 'v-hash-1',
    try: false,
    attempt: {
      itemType: 'bug',
      flow: 'fix',
      step: 'build',
      key: 'build/1',
      attemptId,
      attempt: 1,
    },
    reason: 'not-now',
    detail: 'the host is down',
    usage: buildMockUsage(),
  });
});

test.each<{
  name: string;
  start: StartOutcome;
  reading: Reading;
  readAt: number;
  facts: Fact['type'][];
}>([
  {
    name: 'a done reading',
    start: { kind: 'started', session: 'ses_1', recorded: {} },
    reading: { kind: 'done', outcome: 'built', value: { sha: 'abc' }, usage: buildMockUsage() },
    readAt: 3000,
    facts: ['attempt.claimed', 'attempt.started', 'attempt.settled'],
  },
  {
    name: 'a failed reading',
    start: { kind: 'started', session: 'ses_1', recorded: {} },
    reading: { kind: 'failed', reason: 'tests failed', usage: buildMockUsage() },
    readAt: 3000,
    facts: ['attempt.claimed', 'attempt.started', 'attempt.settled'],
  },
  {
    name: 'a reading past the timeout',
    start: { kind: 'started', session: 'ses_1', recorded: {} },
    reading: { kind: 'going', lastActivityAt: 3000, usage: buildMockUsage() },
    readAt: 1000 + 31 * 60_000,
    facts: ['attempt.claimed', 'attempt.started', 'attempt.settled'],
  },
  {
    name: 'a gone reading',
    start: { kind: 'started', session: 'ses_1', recorded: {} },
    reading: { kind: 'gone' },
    readAt: 3000,
    facts: ['attempt.claimed', 'attempt.started', 'attempt.returned'],
  },
  {
    name: 'a not-now reading',
    start: { kind: 'started', session: 'ses_1', recorded: {} },
    reading: { kind: 'not-now', reason: 'the host is down', usage: buildMockUsage() },
    readAt: 3000,
    facts: ['attempt.claimed', 'attempt.started', 'attempt.returned'],
  },
  {
    name: 'a start refused as not-now',
    start: { kind: 'refused', cause: 'not-now', reason: 'no free slot' },
    reading: { kind: 'gone' },
    readAt: 3000,
    facts: ['attempt.claimed', 'attempt.returned'],
  },
  {
    name: 'a start refused for another cause',
    start: { kind: 'refused', cause: 'other', reason: 'unknown model' },
    reading: { kind: 'gone' },
    readAt: 3000,
    facts: ['attempt.claimed', 'attempt.settled'],
  },
])('it follows attempt.claimed with one end fact, and no second one, after $name', async (row) => {
  const ctx = await setupTest();
  const attemptId = await ctx.seed.claimedAttempt('bx-1', 1000);

  const worker = createScriptedWorker({
    starts: [row.start],
    readings: [row.reading, { kind: 'gone' }],
  });

  await ctx.tick(worker, attemptId, 2000);
  await ctx.tick(worker, attemptId, row.readAt);
  await ctx.tick(worker, attemptId, row.readAt + 1);

  const facts = await ctx.readFacts();

  expect(facts.map((fact) => fact.type)).toStrictEqual(row.facts);
});

test('it follows attempt.claimed with one attempt.settled for a cancelled attempt', async () => {
  const ctx = await setupTest();
  const attemptId = await ctx.seed.runningAttempt('bx-1', 1000);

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

  const worker = createScriptedWorker({
    starts: [],
    readings: [{ kind: 'going', lastActivityAt: 2000, usage: buildMockUsage() }, { kind: 'gone' }],
  });

  await ctx.tick(worker, attemptId, 2000);
  await ctx.tick(worker, attemptId, 3000);

  const facts = await ctx.readFacts();

  expect(facts).toStrictEqual([
    expect.objectContaining({ type: 'attempt.claimed' }),
    expect.objectContaining({ type: 'attempt.started' }),
    expect.objectContaining({ type: 'run.cancelled', by: 'person' }),
    expect.objectContaining({ type: 'attempt.settled', how: { kind: 'cancelled' } }),
  ]);
});

test('it writes one attempt.started when a second tick starts an attempt the first already started', async () => {
  const ctx = await setupTest();
  const attemptId = await ctx.seed.claimedAttempt('bx-1', 1000);
  const starting = await ctx.readAttempt(attemptId);

  const worker = createScriptedWorker({
    starts: [
      { kind: 'started', session: 'ses_9', recorded: { startCommit: '9f2c' } },
      { kind: 'started', session: 'ses_9', recorded: { startCommit: '9f2c' } },
    ],
    readings: [],
  });

  await ctx.tickAttempt(worker, starting, 2000);
  await ctx.tickAttempt(worker, starting, 3000);

  const facts = await ctx.readFacts();

  expect(facts.map((fact) => fact.type)).toStrictEqual(['attempt.claimed', 'attempt.started']);
});

test('it reads the attempts of an ended item with none open as forgettable, with the worker the claim named', async () => {
  const ctx = await setupTest();

  const stopper = createScriptedWorker({ starts: [], readings: [] });

  await ctx.seed.openItem('bx-1');

  const first = await ctx.seed.claimedRun('bx-1', { key: 'build/1' }, 1000);
  const second = await ctx.seed.claimedRun('bx-1', { key: 'build/2' }, 1100);

  await ctx.closeItem('bx-1', 1500);
  await ctx.tick(stopper, second, 2000);
  await ctx.tick(stopper, first, 2000);

  const forgettable = await ctx.readForgettable();

  expect(forgettable).toStrictEqual([
    {
      attemptId: first,
      item: 'bx-1',
      session: null,
      worker: 'agent',
      function: null,
      failure: null,
    },
    {
      attemptId: second,
      item: 'bx-1',
      session: null,
      worker: 'agent',
      function: null,
      failure: null,
    },
  ]);
});

test('it reads no attempt of an ended item as forgettable while one of its attempts is open', async () => {
  const ctx = await setupTest();

  const stopper = createScriptedWorker({ starts: [], readings: [] });

  await ctx.seed.openItem('bx-1');

  const first = await ctx.seed.claimedRun('bx-1', { key: 'build/1' }, 1000);

  await ctx.seed.claimedRun('bx-1', { key: 'build/2' }, 1100);
  await ctx.closeItem('bx-1', 1500);
  await ctx.tick(stopper, first, 2000);

  const forgettable = await ctx.readForgettable();

  expect(forgettable).toStrictEqual([]);
});

test("it reads no newest attempt of an open item's run as forgettable", async () => {
  const ctx = await setupTest();

  const stopper = createScriptedWorker({ starts: [], readings: [] });

  await ctx.seed.openItem('bx-1');

  const attemptId = await ctx.seed.claimedAttempt('bx-1', 1000);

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

  await ctx.tick(stopper, attemptId, 2000);

  const forgettable = await ctx.readForgettable();

  expect(forgettable).toStrictEqual([]);
});

test('it reads a closed attempt of an open item as forgettable once a newer attempt of its run is claimed', async () => {
  const ctx = await setupTest();

  const stopper = createScriptedWorker({ starts: [], readings: [] });

  await ctx.seed.openItem('bx-1');

  const first = await ctx.seed.claimedRun('bx-1', { key: 'build/1' }, 1000);

  await ctx.cancelRun('bx-1', 'build/1', 1500);
  await ctx.tick(stopper, first, 2000);
  await ctx.seed.claimedRun('bx-1', { key: 'build/1' }, 2500);

  const forgettable = await ctx.readForgettable();

  expect(forgettable).toStrictEqual([
    {
      attemptId: first,
      item: 'bx-1',
      session: null,
      worker: 'agent',
      function: null,
      failure: null,
    },
  ]);
});

test('it reads no replaced attempt of an open item as forgettable when its run continues another', async () => {
  const ctx = await setupTest();

  const stopper = createScriptedWorker({ starts: [], readings: [] });

  await ctx.seed.openItem('bx-1');

  const first = await ctx.seed.claimedRun('bx-1', { key: 'build/2', continues: 'build/1' }, 1000);

  await ctx.cancelRun('bx-1', 'build/2', 1500);
  await ctx.tick(stopper, first, 2000);
  await ctx.seed.claimedRun('bx-1', { key: 'build/2', continues: 'build/1' }, 2500);

  const forgettable = await ctx.readForgettable();

  expect(forgettable).toStrictEqual([]);
});

test('it reads no replaced attempt of an open item as forgettable when another run continues its run', async () => {
  const ctx = await setupTest();

  const stopper = createScriptedWorker({ starts: [], readings: [] });

  await ctx.seed.openItem('bx-1');

  const first = await ctx.seed.claimedRun('bx-1', { key: 'build/1' }, 1000);

  await ctx.cancelRun('bx-1', 'build/1', 1500);
  await ctx.tick(stopper, first, 2000);
  await ctx.seed.claimedRun('bx-1', { key: 'build/2', continues: 'build/1' }, 2500);
  await ctx.seed.claimedRun('bx-1', { key: 'build/1' }, 3000);

  const forgettable = await ctx.readForgettable();

  expect(forgettable).toStrictEqual([]);
});

test('it reads no not-now return with a session as forgettable while its item is open, before or after the next claim or a reopen', async () => {
  const ctx = await setupTest();

  await ctx.seed.openItem('bx-1');
  await ctx.seed.returnedAttempt('bx-1', {}, 1000);

  const waiting = await ctx.readForgettable();

  await ctx.seed.claimedAttempt('bx-1', 1_000_000);

  const claimed = await ctx.readForgettable();
  const reopened = await openStoreDatabase(ctx.sqlite.filename);

  onTestFinished(() => {
    reopened.close();
  });

  const reread = await createSQLiteStore(reopened).withTransaction((transaction) =>
    transaction.readForgettable(),
  );

  expect({ waiting, claimed, reread }).toStrictEqual({ waiting: [], claimed: [], reread: [] });
});

test('it reads a refused start of an open item as forgettable once a newer attempt of its run is claimed', async () => {
  const ctx = await setupTest();

  await ctx.seed.openItem('bx-1');

  const refused = await ctx.seed.refusedAttempt('bx-1', 1000);

  await ctx.seed.claimedAttempt('bx-1', 1_000_000);

  const forgettable = await ctx.readForgettable();

  expect(forgettable).toStrictEqual([
    {
      attemptId: refused,
      item: 'bx-1',
      session: null,
      worker: 'agent',
      function: null,
      failure: null,
    },
  ]);
});

test('it reads no replaced not-now return of an open item as forgettable while its start may still answer with a session', async () => {
  const ctx = await setupTest();

  await ctx.seed.openItem('bx-1');
  await ctx.seed.unansweredAttempt('bx-1', 1000);
  await ctx.seed.claimedAttempt('bx-1', 3_000_000);

  const forgettable = await ctx.readForgettable();

  expect(forgettable).toStrictEqual([]);
});

test('it reads a forgotten attempt as forgettable no more', async () => {
  const ctx = await setupTest();

  const stopper = createScriptedWorker({ starts: [], readings: [] });

  await ctx.seed.openItem('bx-1');

  const attemptId = await ctx.seed.claimedAttempt('bx-1', 1000);

  await ctx.closeItem('bx-1', 1500);
  await ctx.tick(stopper, attemptId, 2000);
  await ctx.writeForgotten(attemptId, 3000);

  const forgettable = await ctx.readForgettable();

  expect(forgettable).toStrictEqual([]);
});

test('it reads a forgotten attempt as forgettable again, with its session, once its start answered late', async () => {
  const ctx = await setupTest();

  const stopper = createScriptedWorker({ starts: [], readings: [] });

  await ctx.seed.openItem('bx-1');

  const attemptId = await ctx.seed.claimedAttempt('bx-1', 1000);

  await ctx.closeItem('bx-1', 1500);
  await ctx.tick(stopper, attemptId, 2000);
  await ctx.writeForgotten(attemptId, 3000);
  await ctx.writeLateSession(attemptId, 'ses_1');

  const forgettable = await ctx.readForgettable();

  expect(forgettable).toStrictEqual([
    {
      attemptId,
      item: 'bx-1',
      session: 'ses_1',
      worker: 'agent',
      function: null,
      failure: null,
    },
  ]);
});

test('it keeps an attempt whose forget failed forgettable, with the failure', async () => {
  const ctx = await setupTest();

  const stopper = createScriptedWorker({ starts: [], readings: [] });

  await ctx.seed.openItem('bx-1');

  const attemptId = await ctx.seed.claimedAttempt('bx-1', 1000);

  await ctx.closeItem('bx-1', 1500);
  await ctx.tick(stopper, attemptId, 2000);
  await ctx.writeForgetFailure(attemptId, 'the host is down', 3000);

  const forgettable = await ctx.readForgettable();

  expect(forgettable).toStrictEqual([
    {
      attemptId,
      item: 'bx-1',
      session: null,
      worker: 'agent',
      function: null,
      failure: 'the host is down',
    },
  ]);
});

test('it finds the items with an open attempt once per forgettable read, through the state index', async () => {
  const ctx = await setupTest();

  const queries = spyOn(ctx.sqlite, 'query');

  await ctx.readForgettable();

  const statement = queries.mock.calls
    .map(([text]) => text)
    .find((text) => text.includes('forgotten_at'));

  invariant(statement !== undefined, 'the read ran no statement on forgotten_at');

  const plan = z
    .array(z.object({ detail: z.string() }))
    .parse(ctx.sqlite.query(`EXPLAIN QUERY PLAN ${statement}`).all())
    .map((step) => step.detail);

  expect(plan).toIncludeAllMembers([
    'LIST SUBQUERY 1',
    'SEARCH open USING COVERING INDEX attempts_by_state (state=?)',
  ]);
});

test('it reads the items only through the attempts still to forget', async () => {
  const ctx = await setupTest();

  const queries = spyOn(ctx.sqlite, 'query');

  await ctx.readForgettable();

  const statement = queries.mock.calls
    .map(([text]) => text)
    .find((text) => text.includes('forgotten_at'));

  invariant(statement !== undefined, 'the read ran no statement on forgotten_at');

  const plan = z
    .array(z.object({ detail: z.string() }))
    .parse(ctx.sqlite.query(`EXPLAIN QUERY PLAN ${statement}`).all())
    .map((step) => step.detail);

  expect(plan).toIncludeAllMembers([
    'SCAN attempts USING INDEX attempts_to_forget',
    'SEARCH items USING INDEX sqlite_autoindex_items_1 (key=?)',
  ]);
});

test('#runForgets forgets each attempt of an ended item with its session, and leaves none to forget', async () => {
  const ctx = await setupTest();

  await ctx.seed.openItem('bx-1');

  const attemptId = await ctx.seed.runningAttempt('bx-1', 1000);

  const worker = createScriptedWorker({
    starts: [],
    readings: [{ kind: 'going', lastActivityAt: 2000, usage: buildMockUsage() }],
  });

  await ctx.closeItem('bx-1', 1500);
  await ctx.tick(worker, attemptId, 2000);

  const forgotten: string[] = [];

  const failures = await ctx.runForgets(
    {
      ...worker,
      forget: (attempt) => {
        forgotten.push(`${attempt.attemptId} ${attempt.session}`);

        return Promise.resolve('forgotten');
      },
    },
    3000,
  );

  const forgettable = await ctx.readForgettable();

  expect({ failures, forgotten }).toStrictEqual({
    failures: [],
    forgotten: [`${attemptId} ses_1`],
  });

  expect(forgettable).toStrictEqual([]);
});

test('#runForgets marks an attempt the worker has no trace of as forgotten', async () => {
  const ctx = await setupTest();

  const stopper = createScriptedWorker({ starts: [], readings: [], forgets: ['absent'] });

  await ctx.seed.openItem('bx-1');

  const attemptId = await ctx.seed.claimedAttempt('bx-1', 1000);

  await ctx.closeItem('bx-1', 1500);
  await ctx.tick(stopper, attemptId, 2000);
  await ctx.runForgets(stopper, 3000);

  const forgettable = await ctx.readForgettable();

  expect(forgettable).toStrictEqual([]);
});

test('#runForgets returns a failure once, while each later pass tries the forget again', async () => {
  const ctx = await setupTest();

  const worker = createScriptedWorker({
    starts: [],
    readings: [],
    forgets: [new Error('the host is down'), new Error('the host is down')],
  });

  await ctx.seed.openItem('bx-1');

  const attemptId = await ctx.seed.claimedAttempt('bx-1', 1000);

  await ctx.closeItem('bx-1', 1500);
  await ctx.tick(worker, attemptId, 2000);

  const failures = [await ctx.runForgets(worker, 3000), await ctx.runForgets(worker, 4000)];

  expect({ failures, calls: worker.calls }).toStrictEqual({
    failures: [[{ attemptId, item: 'bx-1', failure: 'the host is down' }], []],
    calls: [`stop ${attemptId}`, `forget ${attemptId}`, `forget ${attemptId}`],
  });
});

test('#runForgets stores a failure for an attempt whose worker no plug-in hosts', async () => {
  const ctx = await setupTest();

  const stopper = createScriptedWorker({ starts: [], readings: [] });

  await ctx.seed.openItem('bx-1');

  const attemptId = await ctx.seed.claimedRun(
    'bx-1',
    { ranWith: { recipeHash: 'rh-build-1', worker: 'retired', function: null, inputs: {} } },
    1000,
  );

  await ctx.closeItem('bx-1', 1500);
  await ctx.tick(stopper, attemptId, 2000);

  const failures = await ctx.runForgets(stopper, 3000);

  expect(failures).toStrictEqual([
    { attemptId, item: 'bx-1', failure: 'no plug-in hosts the worker retired' },
  ]);
});
