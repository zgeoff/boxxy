import { expect, test } from 'bun:test';
import {
  claimNext,
  closeItem,
  createEvaluationTimeouts,
  editItem,
  fileCopy,
  fileItem,
  readWhy,
  retryRun,
  runAttemptTick,
  runRefresh,
  writeCancel,
  writeDraftExpiry,
  writeMessage,
  writeRetry,
} from '@boxxy/dispatch';
import type { DispatchStore, FiledBy, StoreTransaction } from '@boxxy/dispatch';
import { buildMockStartRequest } from '@boxxy/dispatch/test-utils/build-mock-start-request';
import { buildMockUsage } from '@boxxy/dispatch/test-utils/build-mock-usage';
import { createScriptedWorker } from '@boxxy/dispatch/test-utils/create-scripted-worker';
import type { ScriptedWorker } from '@boxxy/dispatch/test-utils/create-scripted-worker';
import type { Evaluator, EvaluatorHost, FlowFault, TimedRequest, Version } from '@boxxy/engine';
import { definePool } from '@boxxy/kit';
import type { ItemVersion } from '@boxxy/model';
import { createVersions } from '@boxxy/versions';
import type { NoteDeploymentOptions } from '@boxxy/versions/test-utils/build-note-deployment';
import { buildNoteDeployment } from '@boxxy/versions/test-utils/build-note-deployment';
import { buildSourceBundler } from '@boxxy/versions/test-utils/build-source-bundler';
import { buildSourceFiles } from '@boxxy/versions/test-utils/build-source-files';
import { createInProcessHost } from '@boxxy/versions/test-utils/create-in-process-host';
import { createScriptedEvaluator } from '@boxxy/versions/test-utils/create-scripted-evaluator';
import type { ScriptedAnswer } from '@boxxy/versions/test-utils/create-scripted-evaluator';
import invariant from 'tiny-invariant';
import { createSQLiteStore } from '../create-sqlite-store.ts';
import { createTestStoreDatabase } from '../test-utils/create-test-store-database.ts';
import { seedLostAttempt } from '../test-utils/seed-lost-attempt.ts';
import { seedNotNowAttempt } from '../test-utils/seed-not-now-attempt.ts';

async function setupTest() {
  const sqlite = await createTestStoreDatabase();

  const store = createSQLiteStore(sqlite);
  const inProcessHost = createInProcessHost();

  // the message each evaluate request is answered with as a bundle that failed to load, or null
  let loadFailure: string | null = null;

  const host: EvaluatorHost = {
    start: (load) => {
      const process = inProcessHost.start(load);

      return {
        stop: process.stop,
        request: (request) =>
          request.kind === 'evaluate' && loadFailure !== null
            ? Promise.resolve({ kind: 'load-failed', message: loadFailure })
            : process.request(request),
      };
    },
  };

  const versions = createVersions({
    bundler: buildSourceBundler(),
    host,
    installed: {
      workers: ['writer'],
      functions: [],
      processes: [],
      reporters: ['notify'],
      events: [],
    },
    judges: [],
    acceptsDrafts: false,
    writeLive: () => Promise.resolve(),
  });

  const read = <T>(work: (transaction: StoreTransaction) => Promise<T>) =>
    store.withTransaction(work);

  let transactions = 0;
  const readOpenAttempts = () => read((transaction) => transaction.readOpenAttempts());
  const timeouts = createEvaluationTimeouts();

  const policy = {
    limits: [],
    pools: [definePool({ name: 'all', takes: {}, order: () => [] })],
  };

  const buildRefresh = (live: Version, now: number) => ({
    store,
    evaluator: versions,
    live,
    findVersion: versions.find,
    ranWith: () => ({
      'draft-v1': { recipeHash: 'rh-draft-1', worker: 'writer', function: null, inputs: {} },
    }),
    timeouts,
    runItem: (_key: string, work: () => Promise<void>) => work(),
    now,
  });

  const putLive = async (options: NoteDeploymentOptions) => {
    const put = await versions.put({
      commit: '4be1c0de',
      files: buildSourceFiles({
        'deployment.js': buildNoteDeployment({
          run: "async (item, steps) => { await steps.draft.start('draft/1', { brief: item.fields.brief }); }",
          ...options,
        }),
        'prompts/draft.md': 'Draft the note.',
      }),
    });

    invariant(put.ok, 'the put was refused');

    return put.value;
  };

  // the refresh loop until no item is stale, as the server's loop runs it
  const refreshAll = async (live: Version, now: number) => {
    for (let stale = 1; stale > 0;) {
      stale = await runRefresh(buildRefresh(live, now));
    }
  };

  return {
    store,
    versions,
    timeouts,
    timedOut: { kind: 'timed-out', limitMs: 100, request: 'evaluate' } satisfies FlowFault,
    query: (statement: string) => sqlite.query(statement).all(),

    // a live version whose flow starts `draft/1` and waits, unless `options` gives another `run`
    putLive: (options: NoteDeploymentOptions = {}) => putLive(options),

    // a live version whose `parent` note files one child note and ends with the child's end; the
    // child ends at once
    putFilingLive: () =>
      putLive({
        run: `async (item, steps, tools) => {
          if (item.fields.brief !== 'parent') {
            return kit.end('child done');
          }

          const child = await tools.items.file('note', 'child/1', { title: 'Child', fields: { brief: 'child' } });

          return kit.end('parent done', child);
        }`,
      }),

    // a live version whose `parent` note files one child note and starts `draft/1` in one
    // evaluation, so its refresh routes the child and places the run; the child ends at once
    putFilingDraftingLive: () =>
      putLive({
        run: `async (item, steps, tools) => {
          if (item.fields.brief !== 'parent') {
            return kit.end('child done');
          }

          const child = tools.items.file('note', 'child/1', { title: 'Child', fields: { brief: 'child' } });
          const drafted = steps.draft.start('draft/1', { brief: item.fields.brief });

          await Promise.all([child, drafted]);

          return kit.end('parent done');
        }`,
      }),

    file: (live: Version, item: FiledNote) =>
      fileItem({
        store,
        evaluator: versions,
        item: { key: item.key, type: 'note', title: 'A note', body: null, fields: item.fields },
        version: item.version ?? { kind: 'live' },
        live: live.hash,
        filedBy: item.filedBy ?? { by: 'person', who: 'tester' },
        try: item.try ?? null,
        now: item.now,
      }),

    // from now on, the evaluator host answers each item evaluation as a bundle that failed to load
    failLoads: (message: string) => {
      loadFailure = message;
    },

    refresh: (live: Version, now: number) => runRefresh(buildRefresh(live, now)),

    refreshAll,

    // the refresh loop, with a store that counts each stored evaluation, and an evaluator that runs
    // `during` before it answers the item's first evaluation
    refreshWhile: async (live: Version, now: number, during: () => Promise<unknown>) => {
      const written: string[] = [];
      let isFirst = true;

      const countingStore: DispatchStore = {
        withTransaction: (work) =>
          store.withTransaction((transaction) =>
            work({
              ...transaction,
              writeEvaluation: async (write) => {
                written.push(write.item);

                await transaction.writeEvaluation(write);
              },
            }),
          ),
      };

      const evaluator: Pick<Evaluator, 'evaluate' | 'route' | 'order'> = {
        ...versions,
        evaluate: async (request) => {
          if (isFirst) {
            isFirst = false;

            await during();
          }

          return versions.evaluate(request);
        },
      };

      await runRefresh({ ...buildRefresh(live, now), store: countingStore, evaluator });

      return written;
    },

    // one refresh per fault, in order, where an evaluator answers each item's evaluation with
    // that fault held, and then answers as the versions do; answers each refresh's stale count
    refreshFaulting: async (live: Version, now: number, faults: readonly FlowFault[]) => {
      const pending = [...faults];

      const evaluator: Pick<Evaluator, 'evaluate' | 'route' | 'order'> = {
        ...versions,
        evaluate: (request) => {
          const fault = pending.shift();

          if (fault === undefined) {
            return versions.evaluate(request);
          }

          return Promise.resolve({
            intents: [],
            verdict: { kind: 'hold', reason: 'flow fault', key: null },
            reads: [],
            awaits: [],
            faults: [fault],
            itemFields: null,
          });
        },
      };

      const stale: number[] = [];

      for (let left = faults.length; left > 0; left -= 1) {
        const count = await runRefresh({ ...buildRefresh(live, now), evaluator });

        stale.push(count);
      }

      return stale;
    },

    // one refresh per request, where an evaluator answers the first call of that request in its
    // refresh as timed out, and answers every other call as the versions do
    refreshTimingOutEach: async (
      live: Version,
      nowMs: number,
      requests: readonly TimedRequest[],
    ) => {
      for (const request of requests) {
        let isTimingOut = true;
        const timedOut: FlowFault = { kind: 'timed-out', limitMs: 100, request };

        // true once, for the first call of the request that times out in this refresh
        const isTimedOut = (called: TimedRequest) => {
          if (!isTimingOut || called !== request) {
            return false;
          }

          isTimingOut = false;

          return true;
        };

        const evaluator: Pick<Evaluator, 'evaluate' | 'route' | 'order'> = {
          evaluate: (evaluated) =>
            isTimedOut('evaluate')
              ? Promise.resolve({
                  intents: [],
                  verdict: { kind: 'hold', reason: 'flow fault', key: null },
                  reads: [],
                  awaits: [],
                  faults: [timedOut],
                  itemFields: null,
                })
              : versions.evaluate(evaluated),
          route: (routed) =>
            isTimedOut('route')
              ? Promise.resolve({ ok: false, failure: timedOut })
              : versions.route(routed),
          order: (ordered) =>
            isTimedOut('order')
              ? Promise.resolve({ ok: false, failure: timedOut })
              : versions.order(ordered),
        };

        await runRefresh({ ...buildRefresh(live, nowMs), evaluator });
      }
    },

    // the item's stored evaluation and faults, as `item.why` reads them
    readWhy: async (key: string) => {
      const why = await readWhy({ store, key, policy: { limits: [], pools: [] }, now: 0 });

      invariant(why.kind === 'why', `the store holds no item ${key}`);

      return { verdict: why.evaluation.verdict, faults: why.faults };
    },

    // one refresh, where an evaluator times out on every evaluation and runs `during` before it
    // answers the `at`th; answers how many evaluations ran
    refreshTimingOut: async (
      live: Version,
      now: number,
      at: number,
      during: () => Promise<unknown>,
    ) => {
      let evaluations = 0;

      const evaluator: Pick<Evaluator, 'evaluate' | 'route' | 'order'> = {
        ...versions,
        evaluate: async () => {
          evaluations += 1;

          if (evaluations === at) {
            await during();
          }

          return {
            intents: [],
            verdict: { kind: 'hold', reason: 'flow fault', key: null },
            reads: [],
            awaits: [],
            faults: [{ kind: 'timed-out', limitMs: 100, request: 'evaluate' }],
            itemFields: null,
          };
        },
      };

      await runRefresh({ ...buildRefresh(live, now), evaluator });

      return evaluations;
    },

    // the refresh loop, with an evaluator that runs `during` before it answers the first route
    refreshWhileRouting: async (live: Version, now: number, during: () => Promise<unknown>) => {
      let isFirst = true;

      const evaluator: Pick<Evaluator, 'evaluate' | 'route' | 'order'> = {
        ...versions,
        route: async (request) => {
          if (isFirst) {
            isFirst = false;

            await during();
          }

          return versions.route(request);
        },
      };

      await runRefresh({ ...buildRefresh(live, now), evaluator });
    },

    // the store, but each transaction rolls back once its work has run
    rollingBackStore: {
      withTransaction: (work) =>
        store.withTransaction(async (transaction) => {
          await work(transaction);

          throw new Error('the transaction rolled back');
        }),
    } satisfies DispatchStore,

    // the store, counting each transaction it opens
    countingStore: {
      withTransaction: (work) => {
        transactions += 1;

        return store.withTransaction(work);
      },
    } satisfies DispatchStore,

    readTransactionCount: () => transactions,

    // takes the first wanted run into a `starting` attempt
    claim: (nowMs: number) =>
      claimNext({
        store,
        policy,
        readWorkerPlugin: () => ({ plugin: 'writing', settings: {} }),
        now: nowMs,
      }),

    seed: {
      lostAttempt: (nowMs: number) => seedLostAttempt(store, nowMs),
      notNowAttempt: (nowMs: number) => seedNotNowAttempt(store, nowMs),
    },

    retry: (item: string, key: string, live: Version, nowMs: number) =>
      retryRun({ store, item, key, by: 'owner', live: live.hash, now: nowMs }),

    // the whole why of an item, with runs placed in the one pool
    readPlacedWhy: (item: string, nowMs: number) =>
      readWhy({ store, key: item, policy, now: nowMs }),

    readEvaluation: (item: string) => read((transaction) => transaction.readEvaluation(item)),
    readOpenAttempts,

    tickOpenAttempt: async (worker: ScriptedWorker, nowMs: number) => {
      const [attempt] = await readOpenAttempts();

      invariant(attempt !== undefined, 'the store holds no open attempt');

      await runAttemptTick({
        store,
        worker,
        attempt,
        timeoutMinutes: null,
        now: nowMs,
        plugin: 'writing',
        pluginSettings: {},
        readStartRequest: () =>
          Promise.resolve(buildMockStartRequest({ attemptId: attempt.attemptId })),
        parseOutcome: (_attempt, _outcome, value) => Promise.resolve({ ok: true, value }),
      });
    },
    readItem: (key: string) => read((transaction) => transaction.readItem(key)),
    readItems: () => read((transaction) => transaction.readItems({})),
    readItemsOf: (source: string) =>
      read((transaction) => transaction.readItems({ live: true, source })),
    readHistory: (item: string) => read((transaction) => transaction.readHistory(item)),
    readStaleItems: () => read((transaction) => transaction.readStaleItems()),
    readAwaitingItems: (item?: string) =>
      read((transaction) => transaction.readAwaitingItems(item)),
    readWantedRuns: () => read((transaction) => transaction.readWantedRuns()),
    readFacts: () =>
      read((transaction) => transaction.readFacts({ after: 0, through: null, limit: 100 })),
  };
}

interface FiledNote {
  readonly key: string;
  readonly fields: Readonly<Record<string, unknown>>;
  readonly version?: ItemVersion;
  readonly try?: string;
  readonly filedBy?: FiledBy;
  readonly now: number;
}

test('#fileItem stores the item with the flow its route picked, and writes item.filed', async () => {
  const ctx = await setupTest();
  const live = await ctx.putLive();
  const filed = await ctx.file(live, { key: 'note-1', fields: { brief: 'Say hello' }, now: 1000 });

  expect(filed).toStrictEqual({ kind: 'filed', flow: 'write' });

  const item = await ctx.readItem('note-1');

  expect(item).toStrictEqual({
    key: 'note-1',
    type: 'note',
    title: 'A note',
    body: null,
    fields: { brief: 'Say hello' },
    version: { kind: 'live' },
    flow: 'write',
    filedBy: { by: 'person', who: 'tester' },
    try: null,
    filedAt: 1000,
    copy: null,
    ended: null,
  });

  const facts = await ctx.readFacts();

  expect(facts).toStrictEqual([
    {
      sequence: 1,
      type: 'item.filed',
      item: 'note-1',
      at: '1970-01-01T00:00:01.000Z',
      version: live.hash,
      try: false,
      itemType: 'note',
      flow: 'write',
      filedBy: { by: 'person', who: 'tester' },
      runsOn: 'live',
      copyOf: null,
    },
  ]);
});

test('#fileItem files nothing under a key the store already holds', async () => {
  const ctx = await setupTest();
  const live = await ctx.putLive();

  await ctx.file(live, { key: 'note-1', fields: { brief: 'Say hello' }, now: 1000 });

  const filed = await ctx.file(live, { key: 'note-1', fields: { brief: 'Say bye' }, now: 2000 });

  expect(filed).toStrictEqual({ kind: 'exists' });
});

test('#fileItem files nothing when the item type refuses the fields', async () => {
  const ctx = await setupTest();
  const live = await ctx.putLive();
  const filed = await ctx.file(live, { key: 'note-1', fields: { brief: 3 }, now: 1000 });

  expect(filed).toStrictEqual({
    kind: 'refused',
    fault: {
      kind: 'fields-refused',
      issues: ['fields.brief: Invalid input: expected string, received number'],
    },
  });

  const item = await ctx.readItem('note-1');

  expect(item).toBeNull();
});

test('#fileItem files the item with one item.filed when its route times out twice and then routes', async () => {
  const ctx = await setupTest();
  const live = await ctx.putLive();

  const scripted = createScriptedEvaluator(ctx.versions, { route: ['timed-out', 'timed-out'] });

  const filed = await fileItem({
    store: ctx.store,
    evaluator: scripted,
    item: {
      key: 'note-1',
      type: 'note',
      title: 'A note',
      body: null,
      fields: { brief: 'Say hello' },
    },
    version: { kind: 'live' },
    live: live.hash,
    filedBy: { by: 'person', who: 'tester' },
    try: null,
    now: 1000,
  });

  expect(filed).toStrictEqual({ kind: 'filed', flow: 'write' });

  const item = await ctx.readItem('note-1');

  invariant(item !== null, 'the filing stored no item');

  expect(item.flow).toBe('write');

  const facts = await ctx.readFacts();

  expect(facts).toStrictEqual([
    {
      sequence: 1,
      type: 'item.filed',
      item: 'note-1',
      at: '1970-01-01T00:00:01.000Z',
      version: live.hash,
      try: false,
      itemType: 'note',
      flow: 'write',
      filedBy: { by: 'person', who: 'tester' },
      runsOn: 'live',
      copyOf: null,
    },
  ]);
});

test('#fileItem files nothing and refuses with the timed-out fault when its route times out 3 times', async () => {
  const ctx = await setupTest();
  const live = await ctx.putLive();

  const scripted = createScriptedEvaluator(ctx.versions, {
    route: ['timed-out', 'timed-out', 'timed-out'],
  });

  const filed = await fileItem({
    store: ctx.store,
    evaluator: scripted,
    item: {
      key: 'note-1',
      type: 'note',
      title: 'A note',
      body: null,
      fields: { brief: 'Say hello' },
    },
    version: { kind: 'live' },
    live: live.hash,
    filedBy: { by: 'person', who: 'tester' },
    try: null,
    now: 1000,
  });

  expect({ filed, routes: scripted.readSendCount('route') }).toStrictEqual({
    filed: { kind: 'refused', fault: { kind: 'timed-out', limitMs: 100, request: 'route' } },
    routes: 3,
  });

  const facts = await ctx.readFacts();

  expect(facts).toStrictEqual([]);
});

test.each(['route', 'evaluate'] as const)(
  '#fileCopy files the copy when its %s times out twice and then answers',
  async (request) => {
    const ctx = await setupTest();
    const live = await ctx.putLive();

    await ctx.file(live, { key: 'note-1', fields: { brief: 'Say hello' }, now: 1000 });
    await ctx.refresh(live, 2000);
    await ctx.claim(3000);

    const scripted = createScriptedEvaluator(ctx.versions, {
      [request]: ['timed-out', 'timed-out'],
    });

    const copied = await fileCopy({
      store: ctx.store,
      evaluator: scripted,
      key: 'try/t_1',
      from: 'note-1',
      at: 'draft/1',
      version: live.hash,
      filedBy: { by: 'person', who: 'tester' },
      try: 't_1',
      now: 4000,
    });

    expect(copied).toStrictEqual({ kind: 'filed', flow: 'write' });

    const item = await ctx.readItem('try/t_1');

    invariant(item !== null, 'the copy was not stored');

    expect(item.copy).toStrictEqual({ from: 'note-1', at: 'draft/1', through: 0, rerun: null });
  },
);

test.each(['route', 'evaluate'] as const)(
  '#fileCopy files nothing and refuses with the timed-out fault when its %s times out 3 times',
  async (request) => {
    const ctx = await setupTest();
    const live = await ctx.putLive();

    await ctx.file(live, { key: 'note-1', fields: { brief: 'Say hello' }, now: 1000 });
    await ctx.refresh(live, 2000);
    await ctx.claim(3000);

    const scripted = createScriptedEvaluator(ctx.versions, {
      [request]: ['timed-out', 'timed-out', 'timed-out'],
    });

    const copied = await fileCopy({
      store: ctx.store,
      evaluator: scripted,
      key: 'try/t_1',
      from: 'note-1',
      at: 'draft/1',
      version: live.hash,
      filedBy: { by: 'person', who: 'tester' },
      try: 't_1',
      now: 4000,
    });

    expect({ copied, sends: scripted.readSendCount(request) }).toStrictEqual({
      copied: {
        kind: 'refused',
        itemType: 'note',
        fault: { kind: 'timed-out', limitMs: 100, request },
      },
      sends: 3,
    });

    const item = await ctx.readItem('try/t_1');

    expect(item).toBeNull();
  },
);

test("#fileCopy refuses with the replay's timeout when its route already timed out twice", async () => {
  const ctx = await setupTest();
  const live = await ctx.putLive();

  await ctx.file(live, { key: 'note-1', fields: { brief: 'Say hello' }, now: 1000 });
  await ctx.refresh(live, 2000);
  await ctx.claim(3000);

  const scripted = createScriptedEvaluator(ctx.versions, {
    route: ['timed-out', 'timed-out'],
    evaluate: ['timed-out'],
  });

  const copied = await fileCopy({
    store: ctx.store,
    evaluator: scripted,
    key: 'try/t_1',
    from: 'note-1',
    at: 'draft/1',
    version: live.hash,
    filedBy: { by: 'person', who: 'tester' },
    try: 't_1',
    now: 4000,
  });

  expect({ copied, replays: scripted.readSendCount('evaluate') }).toStrictEqual({
    copied: {
      kind: 'refused',
      itemType: 'note',
      fault: { kind: 'timed-out', limitMs: 100, request: 'evaluate' },
    },
    replays: 1,
  });

  const item = await ctx.readItem('try/t_1');

  expect(item).toBeNull();
});

test('#fileCopy sends a replay that timed out again, stops once it throws, and files nothing', async () => {
  const ctx = await setupTest();
  const live = await ctx.putLive();

  await ctx.file(live, { key: 'note-1', fields: { brief: 'Say hello' }, now: 1000 });
  await ctx.refresh(live, 2000);
  await ctx.claim(3000);

  const scripted = createScriptedEvaluator(ctx.versions, {
    evaluate: ['timed-out', 'threw', 'pass-through'],
  });

  const copied = await fileCopy({
    store: ctx.store,
    evaluator: scripted,
    key: 'try/t_1',
    from: 'note-1',
    at: 'draft/1',
    version: live.hash,
    filedBy: { by: 'person', who: 'tester' },
    try: 't_1',
    now: 4000,
  });

  expect({ copied, replays: scripted.readSendCount('evaluate') }).toStrictEqual({
    copied: { kind: 'not-wanted' },
    replays: 2,
  });

  const item = await ctx.readItem('try/t_1');

  expect(item).toBeNull();
});

test("#fileCopy names the chain's first key when a replay at an earlier run of the chain times out twice and then answers", async () => {
  const ctx = await setupTest();

  const live = await ctx.putLive({
    canContinue: true,
    run: "async (item, steps) => { const one = steps.draft.start('draft/1', { brief: item.fields.brief }); const two = steps.draft.start('draft/2', { brief: 'again' }, { continues: 'draft/1' }); const three = steps.draft.start('draft/3', { brief: 'once more' }, { continues: 'draft/2' }); await Promise.all([one, two, three]); }",
  });

  const worker = createScriptedWorker({
    starts: [
      { kind: 'started', session: 'ses_1', recorded: {} },
      { kind: 'started', session: 'ses_2', recorded: {} },
    ],
    readings: [
      { kind: 'done', outcome: 'drafted', value: { text: 'Hello' }, usage: buildMockUsage() },
      { kind: 'done', outcome: 'drafted', value: { text: 'Hello again' }, usage: buildMockUsage() },
    ],
  });

  await ctx.file(live, { key: 'note-1', fields: { brief: 'Say hello' }, now: 1000 });
  await ctx.refresh(live, 2000);
  await ctx.claim(3000);
  await ctx.tickOpenAttempt(worker, 4000);
  await ctx.tickOpenAttempt(worker, 4000);
  await ctx.refresh(live, 5000);
  await ctx.claim(6000);
  await ctx.tickOpenAttempt(worker, 7000);
  await ctx.tickOpenAttempt(worker, 7000);
  await ctx.refresh(live, 8000);
  await ctx.claim(9000);

  const scripted = createScriptedEvaluator(ctx.versions, {
    evaluate: ['pass-through', 'timed-out', 'timed-out', 'pass-through'],
  });

  const copied = await fileCopy({
    store: ctx.store,
    evaluator: scripted,
    key: 'try/t_1',
    from: 'note-1',
    at: 'draft/3',
    version: live.hash,
    filedBy: { by: 'person', who: 'tester' },
    try: 't_1',
    now: 10_000,
  });

  expect(copied).toStrictEqual({ kind: 'continues', continues: 'draft/2', first: 'draft/1' });
});

test.each<[string, readonly ScriptedAnswer[]]>([
  [
    'a replay at an earlier run of the chain times out 3 times',
    ['pass-through', 'timed-out', 'timed-out', 'timed-out'],
  ],
  [
    'its own replay times out twice and one at an earlier run of the chain times out once',
    ['timed-out', 'timed-out', 'pass-through', 'timed-out'],
  ],
])('#fileCopy refuses with the timed-out fault when %s', async (_case, evaluate) => {
  const ctx = await setupTest();

  const live = await ctx.putLive({
    canContinue: true,
    run: "async (item, steps) => { const one = steps.draft.start('draft/1', { brief: item.fields.brief }); const two = steps.draft.start('draft/2', { brief: 'again' }, { continues: 'draft/1' }); await Promise.all([one, two]); }",
  });

  const worker = createScriptedWorker({
    starts: [{ kind: 'started', session: 'ses_1', recorded: {} }],
    readings: [
      { kind: 'done', outcome: 'drafted', value: { text: 'Hello' }, usage: buildMockUsage() },
    ],
  });

  await ctx.file(live, { key: 'note-1', fields: { brief: 'Say hello' }, now: 1000 });
  await ctx.refresh(live, 2000);
  await ctx.claim(3000);
  await ctx.tickOpenAttempt(worker, 4000);
  await ctx.tickOpenAttempt(worker, 4000);
  await ctx.refresh(live, 5000);
  await ctx.claim(6000);

  const scripted = createScriptedEvaluator(ctx.versions, { evaluate });

  const copied = await fileCopy({
    store: ctx.store,
    evaluator: scripted,
    key: 'try/t_1',
    from: 'note-1',
    at: 'draft/2',
    version: live.hash,
    filedBy: { by: 'person', who: 'tester' },
    try: 't_1',
    now: 7000,
  });

  expect({ copied, replays: scripted.readSendCount('evaluate') }).toStrictEqual({
    copied: {
      kind: 'refused',
      itemType: 'note',
      fault: { kind: 'timed-out', limitMs: 100, request: 'evaluate' },
    },
    replays: 4,
  });

  const item = await ctx.readItem('try/t_1');

  expect(item).toBeNull();
});

test('#runRefresh gives a filed item wanted runs with a pool and sort key from the live version', async () => {
  const ctx = await setupTest();
  const live = await ctx.putLive();

  await ctx.file(live, { key: 'note-1', fields: { brief: 'Say hello' }, now: 1000 });
  await ctx.refresh(live, 2000);

  const wanted = await ctx.readWantedRuns();

  expect(wanted).toStrictEqual([
    {
      item: 'note-1',
      key: 'draft/1',
      step: 'draft',
      recipe: 'draft-v1',
      input: { brief: 'Say hello' },
      continues: null,
      fields: {
        brief: 'Say hello',
        type: 'note',
        step: 'draft',
        recipe: 'draft-v1',
        worker: 'writer',
        version: 'live',
      },
      itemType: 'note',
      try: false,
      ranWith: { recipeHash: 'rh-draft-1', worker: 'writer', function: null, inputs: {} },
      wantedAt: 2000,
      pool: 'all',
      sortKey: [2000],
      attempt: 1,
      version: live.hash,
      flow: 'write',
      stale: false,
    },
  ]);
});

test('#runRefresh evaluates an item on live again under a new live version', async () => {
  const ctx = await setupTest();
  const first = await ctx.putLive();

  await ctx.file(first, { key: 'note-1', fields: { brief: 'Say hello' }, now: 1000 });
  await ctx.refresh(first, 2000);

  const second = await ctx.putLive({
    run: "async (item, steps) => { await steps.draft.start('draft/2', { brief: item.fields.brief }); }",
  });

  await ctx.refresh(second, 3000);

  const wanted = await ctx.readWantedRuns();

  expect(wanted).toStrictEqual([
    expect.objectContaining({ key: 'draft/2', version: second.hash, stale: false }),
  ]);
});

test('#runRefresh stores the fact that caused the evaluation as its trigger', async () => {
  const ctx = await setupTest();
  const live = await ctx.putLive();

  await ctx.file(live, { key: 'note-1', fields: { brief: 'Say hello' }, now: 1000 });
  await ctx.refresh(live, 2000);

  expect(ctx.query('SELECT "trigger" FROM item_evaluations WHERE item = \'note-1\'')).toStrictEqual(
    [{ trigger: 1 }],
  );
});

test('#runRefresh gives each sibling filed in one evaluation its own item.filed as its cause', async () => {
  const ctx = await setupTest();

  const live = await ctx.putLive({
    run: `async (item, steps, tools) => {
      if (item.fields.brief !== 'parent') {
        return;
      }

      tools.items.file('note', 'a', { title: 'A', fields: { brief: 'a' } });
      tools.items.file('note', 'b', { title: 'B', fields: { brief: 'b' } });
    }`,
  });

  await ctx.file(live, { key: 'note-1', fields: { brief: 'parent' }, now: 1000 });
  await ctx.refreshAll(live, 2000);

  const facts = await ctx.readFacts();

  expect(facts.map((fact) => [fact.sequence, fact.type, fact.item])).toStrictEqual([
    [1, 'item.filed', 'note-1'],
    [2, 'item.filed', 'a'],
    [3, 'item.filed', 'b'],
  ]);

  expect(
    ctx.query(
      "SELECT item, \"trigger\" FROM item_evaluations WHERE item IN ('a', 'b') ORDER BY item",
    ),
  ).toStrictEqual([
    { item: 'a', trigger: 2 },
    { item: 'b', trigger: 3 },
  ]);
});

test.each([
  ['a live item', null, 'child/1'],
  ['a try item', 'try-7', 'try-7/child/1'],
] as const)(
  '#runRefresh files the child of %s under %s and ends the parent with it',
  async (_name, tryID, childKey) => {
    const ctx = await setupTest();
    const live = await ctx.putFilingLive();

    await ctx.file(live, {
      key: 'note-1',
      fields: { brief: 'parent' },
      version: tryID === null ? { kind: 'live' } : { kind: 'pinned', version: live.hash },
      ...(tryID !== null && { try: tryID }),
      now: 1000,
    });

    await ctx.refreshAll(live, 2000);

    const items = await ctx.readItems();

    expect(items).toStrictEqual([
      expect.objectContaining({
        key: 'note-1',
        try: tryID,
        ended: { reason: 'parent done', value: { reason: 'child done', value: null } },
      }),
      expect.objectContaining({
        key: childKey,
        try: tryID,
        filedBy: { by: 'flow', parent: 'note-1', trigger: 1 },
        ended: { reason: 'child done', value: null },
      }),
    ]);
  },
);

test('#runRefresh evaluates a try parent again over its open scoped filing with no fault', async () => {
  const ctx = await setupTest();

  const live = await ctx.putLive({
    run: `async (item, steps, tools) => {
      if (item.fields.brief !== 'parent') {
        await steps.draft.start('draft/1', { brief: item.fields.brief });

        return;
      }

      await tools.items.file('note', 'child/1', { title: 'Child', fields: { brief: 'child' } });
    }`,
  });

  await ctx.file(live, {
    key: 'note-1',
    fields: { brief: 'parent' },
    version: { kind: 'pinned', version: live.hash },
    try: 'try-7',
    now: 1000,
  });

  await ctx.refreshAll(live, 2000);

  await writeMessage({
    store: ctx.store,
    item: 'note-1',
    name: 'nudge',
    value: { note: 'Shorter.' },
    by: 'tester',
    live: live.hash,
    now: 3000,
  });

  await ctx.refreshAll(live, 4000);

  expect({
    why: await ctx.readWhy('note-1'),
    filings: ctx.query("SELECT filings FROM item_evaluations WHERE item = 'note-1'"),
  }).toStrictEqual({
    why: { verdict: { kind: 'waiting' }, faults: [] },
    filings: [{ filings: '["try-7/child/1"]' }],
  });
});

test('#runRefresh keeps a try step whose key starts with the try id going after its claim', async () => {
  const ctx = await setupTest();

  const live = await ctx.putLive({
    run: "async (item, steps) => { await steps.draft.start('trial/work', { brief: item.fields.brief }); }",
  });

  await ctx.file(live, {
    key: 'note-1',
    fields: { brief: 'Say hello' },
    version: { kind: 'pinned', version: live.hash },
    try: 'trial',
    now: 1000,
  });

  await ctx.refreshAll(live, 2000);

  await claimNext({
    store: ctx.store,
    policy: { limits: [], pools: [definePool({ name: 'all', takes: {}, order: () => [] })] },
    readWorkerPlugin: () => ({ plugin: 'writing', settings: {} }),
    now: 3000,
  });

  await ctx.refreshAll(live, 4000);

  const wanted = await ctx.readWantedRuns();

  expect(wanted).toStrictEqual([]);
});

test('#runRefresh writes a filed-item-ended entry into the parent in the transaction that ends the child', async () => {
  const ctx = await setupTest();
  const live = await ctx.putFilingLive();

  await ctx.file(live, { key: 'note-1', fields: { brief: 'parent' }, now: 1000 });
  await ctx.refreshAll(live, 2000);

  const history = await ctx.readHistory('note-1');

  expect(history).toStrictEqual([
    {
      kind: 'filed-item-ended',
      sequence: 1,
      key: 'child/1',
      reason: 'child done',
      value: null,
    },
  ]);

  const facts = await ctx.readFacts();

  expect(facts.map((fact) => [fact.type, fact.item])).toStrictEqual([
    ['item.filed', 'note-1'],
    ['item.filed', 'child/1'],
    ['item.ended', 'child/1'],
    ['item.ended', 'note-1'],
  ]);
});

test('#runRefresh writes nothing for an evaluation that ran out of time, and evaluates the item again', async () => {
  const ctx = await setupTest();
  const live = await ctx.putLive();

  await ctx.file(live, { key: 'note-1', fields: { brief: 'Say hello' }, now: 1000 });

  const stale = await ctx.refreshFaulting(live, 2000, [ctx.timedOut]);
  const evaluation = await ctx.readEvaluation('note-1');
  const staleItems = await ctx.readStaleItems();

  expect({ stale, evaluation, staleItems }).toStrictEqual({
    stale: [1],
    evaluation: null,
    staleItems: ['note-1'],
  });

  await ctx.refreshAll(live, 3000);

  const why = await ctx.readWhy('note-1');

  expect(why).toStrictEqual({ verdict: { kind: 'waiting' }, faults: [] });
});

test('#runRefresh holds an item whose evaluation ran out of time 3 times in a row', async () => {
  const ctx = await setupTest();
  const live = await ctx.putLive();

  await ctx.file(live, { key: 'note-1', fields: { brief: 'Say hello' }, now: 1000 });
  await ctx.refreshFaulting(live, 2000, [ctx.timedOut, ctx.timedOut, ctx.timedOut]);

  const why = await ctx.readWhy('note-1');

  expect(why).toStrictEqual({
    verdict: { kind: 'hold', reason: 'flow fault', key: null },
    faults: [{ kind: 'timed-out', limitMs: 100, request: 'evaluate' }],
  });

  const staleItems = await ctx.readStaleItems();

  expect(staleItems).toStrictEqual([]);
});

test('#runRefresh counts only the timeouts in a row, so an evaluation that finishes starts the count again', async () => {
  const ctx = await setupTest();
  const live = await ctx.putLive();

  await ctx.file(live, { key: 'note-1', fields: { brief: 'Say hello' }, now: 1000 });
  await ctx.refreshFaulting(live, 2000, [ctx.timedOut, ctx.timedOut]);
  await ctx.refreshAll(live, 3000);
  await ctx.store.withTransaction((transaction) => transaction.writeLiveChange('other'));
  await ctx.refreshFaulting(live, 4000, [ctx.timedOut, ctx.timedOut]);

  const why = await ctx.readWhy('note-1');

  expect(why).toStrictEqual({ verdict: { kind: 'waiting' }, faults: [] });
});

test('#runRefresh keeps the timeout count when an edit discards the hold it wrote for the third', async () => {
  const ctx = await setupTest();
  const live = await ctx.putLive();

  await ctx.file(live, { key: 'note-1', fields: { brief: 'Say hello' }, now: 1000 });
  await ctx.refreshTimingOut(live, 2000, 99, () => Promise.resolve());
  await ctx.refreshTimingOut(live, 2000, 99, () => Promise.resolve());

  const evaluations = await ctx.refreshTimingOut(live, 2000, 1, () =>
    editItem({
      store: ctx.store,
      key: 'note-1',
      fields: { brief: 'Say bye' },
      live: live.hash,
      now: 3000,
    }),
  );

  expect({
    evaluations,
    evaluation: ctx.query("SELECT verdict FROM item_evaluations WHERE item = 'note-1'"),
  }).toStrictEqual({
    evaluations: 2,
    evaluation: [{ verdict: '{"kind":"hold","reason":"flow fault","key":null}' }],
  });
});

test('#runRefresh forgets the timeouts of an item that closes before its next evaluation', async () => {
  const ctx = await setupTest();
  const live = await ctx.putLive();

  await ctx.file(live, { key: 'note-1', fields: { brief: 'Say hello' }, now: 1000 });
  await ctx.refreshFaulting(live, 2000, [ctx.timedOut]);

  await closeItem({
    store: ctx.store,
    key: 'note-1',
    reason: 'Not needed.',
    live: live.hash,
    now: 3000,
  });

  await ctx.refresh(live, 4000);

  expect(ctx.timeouts.read('note-1')).toBe(0);
});

test.each(['evaluate', 'route', 'order'] as const)(
  '#runRefresh writes nothing when its %s request ran out of time, and evaluates the item again',
  async (request) => {
    const ctx = await setupTest();
    const live = await ctx.putFilingDraftingLive();

    await ctx.file(live, { key: 'note-1', fields: { brief: 'parent' }, now: 1000 });
    await ctx.refreshTimingOutEach(live, 2000, [request]);

    const afterTimeout = {
      evaluation: await ctx.readEvaluation('note-1'),
      staleItems: await ctx.readStaleItems(),
    };

    await ctx.refreshAll(live, 3000);

    expect({
      afterTimeout,
      why: await ctx.readWhy('note-1'),
      staleItems: await ctx.readStaleItems(),
    }).toStrictEqual({
      afterTimeout: { evaluation: null, staleItems: ['note-1'] },
      why: { verdict: { kind: 'waiting' }, faults: [] },
      staleItems: [],
    });
  },
);

test.each(['evaluate', 'route', 'order'] as const)(
  '#runRefresh holds an item whose %s request ran out of time 3 times in a row, and why shows the fault',
  async (request) => {
    const ctx = await setupTest();
    const live = await ctx.putFilingDraftingLive();

    await ctx.file(live, { key: 'note-1', fields: { brief: 'parent' }, now: 1000 });
    await ctx.refreshTimingOutEach(live, 2000, [request, request, request]);

    expect({
      why: await ctx.readWhy('note-1'),
      staleItems: await ctx.readStaleItems(),
    }).toStrictEqual({
      why: {
        verdict: { kind: 'hold', reason: 'flow fault', key: null },
        faults: [{ kind: 'timed-out', limitMs: 100, request }],
      },
      staleItems: [],
    });
  },
);

test('#runRefresh counts the timeouts of different requests in one row, and holds at the third', async () => {
  const ctx = await setupTest();
  const live = await ctx.putFilingDraftingLive();

  await ctx.file(live, { key: 'note-1', fields: { brief: 'parent' }, now: 1000 });
  await ctx.refreshTimingOutEach(live, 2000, ['evaluate', 'route']);

  const afterSecond = {
    evaluation: await ctx.readEvaluation('note-1'),
    staleItems: await ctx.readStaleItems(),
  };

  await ctx.refreshTimingOutEach(live, 3000, ['order']);

  expect({
    afterSecond,
    why: await ctx.readWhy('note-1'),
    staleItems: await ctx.readStaleItems(),
  }).toStrictEqual({
    afterSecond: { evaluation: null, staleItems: ['note-1'] },
    why: {
      verdict: { kind: 'hold', reason: 'flow fault', key: null },
      faults: [{ kind: 'timed-out', limitMs: 100, request: 'order' }],
    },
    staleItems: [],
  });
});

test('#runRefresh holds at once an item whose version fails to load, with the evaluator lost', async () => {
  const ctx = await setupTest();
  const live = await ctx.putLive();

  await ctx.file(live, { key: 'note-1', fields: { brief: 'Say hello' }, now: 1000 });

  ctx.failLoads('the bundle failed to load');

  await ctx.refresh(live, 2000);

  const why = await ctx.readWhy('note-1');

  expect(why).toStrictEqual({
    verdict: { kind: 'hold', reason: 'flow fault', key: null },
    faults: [{ kind: 'evaluator-lost', message: 'the bundle failed to load' }],
  });
});

test('#runRefresh holds a parent whose filing the item type refuses, and files nothing', async () => {
  const ctx = await setupTest();

  const live = await ctx.putLive({
    run: "async (item, steps, tools) => { await tools.items.file('note', 'child/1', { title: 'Child', fields: { brief: 3 } }); }",
  });

  await ctx.file(live, { key: 'note-1', fields: { brief: 'parent' }, now: 1000 });
  await ctx.refreshAll(live, 2000);

  const why = await ctx.readWhy('note-1');

  expect(why).toStrictEqual({
    verdict: { kind: 'hold', reason: 'flow fault', key: null },
    faults: [
      {
        kind: 'filing-refused',
        key: 'child/1',
        issues: ['fields.brief: Invalid input: expected string, received number'],
      },
    ],
  });

  const child = await ctx.readItem('child/1');

  expect(child).toBeNull();
});

test('#runRefresh holds a try parent whose filing key a live item holds, and binds to nothing', async () => {
  const ctx = await setupTest();
  const live = await ctx.putFilingLive();

  await ctx.file(live, { key: 'trial/child/1', fields: { brief: 'live child' }, now: 1000 });

  await ctx.file(live, {
    key: 'note-1',
    fields: { brief: 'parent' },
    version: { kind: 'pinned', version: live.hash },
    try: 'trial',
    now: 1000,
  });

  await ctx.refreshAll(live, 2000);

  expect({
    why: await ctx.readWhy('note-1'),
    filings: ctx.query("SELECT filings FROM item_evaluations WHERE item = 'note-1'"),
  }).toStrictEqual({
    why: {
      verdict: { kind: 'hold', reason: 'flow fault', key: null },
      faults: [
        {
          kind: 'filing-refused',
          key: 'child/1',
          issues: ['the item trial/child/1 runs outside the try of the item that files it'],
        },
      ],
    },
    filings: [{ filings: '[]' }],
  });
});

test('#runRefresh binds a filing to the ended item that holds its key, whatever the filing fields', async () => {
  const ctx = await setupTest();

  const live = await ctx.putLive({
    run: `async (item, steps, tools) => {
      if (item.fields.brief !== 'parent') {
        return;
      }

      const child = await tools.items.file('note', 'child/1', { title: 'Child', fields: { brief: 3 } });

      return kit.end('parent done', child);
    }`,
  });

  await ctx.file(live, { key: 'child/1', fields: { brief: 'child' }, now: 1000 });

  await closeItem({
    store: ctx.store,
    key: 'child/1',
    reason: 'Not needed.',
    live: live.hash,
    now: 1500,
  });

  await ctx.file(live, { key: 'note-1', fields: { brief: 'parent' }, now: 2000 });
  await ctx.refreshAll(live, 3000);

  const parent = await ctx.readItem('note-1');

  expect(parent?.ended).toStrictEqual({
    reason: 'parent done',
    value: { reason: 'Not needed.', value: null },
  });
});

test('#runRefresh binds a filing to an item filed and ended under its key while the filing routed', async () => {
  const ctx = await setupTest();

  const live = await ctx.putLive({
    run: `async (item, steps, tools) => {
      if (item.fields.brief !== 'parent') {
        return;
      }

      const child = await tools.items.file('note', 'child/1', { title: 'Child', fields: { brief: 3 } });

      return kit.end('parent done', child);
    }`,
  });

  await ctx.file(live, { key: 'note-1', fields: { brief: 'parent' }, now: 1000 });

  await ctx.refreshWhileRouting(live, 3000, async () => {
    await ctx.file(live, { key: 'child/1', fields: { brief: 'child' }, now: 2000 });

    await closeItem({
      store: ctx.store,
      key: 'child/1',
      reason: 'Not needed.',
      live: live.hash,
      now: 2500,
    });
  });

  const parent = await ctx.readItem('note-1');

  expect(parent?.ended).toStrictEqual({
    reason: 'parent done',
    value: { reason: 'Not needed.', value: null },
  });
});

test('#runRefresh keeps a filing bound to its key through an evaluation that faults', async () => {
  const ctx = await setupTest();

  const live = await ctx.putLive({
    run: `async (item, steps, tools) => {
      if (item.fields.brief === 'child') {
        return;
      }

      if (item.fields.brief === 'parent') {
        await tools.items.file('note', 'same', { title: 'Child', fields: { brief: 'child' } });

        return;
      }

      await steps.draft.start('same', { brief: item.fields.brief });
    }`,
  });

  await ctx.file(live, { key: 'note-1', fields: { brief: 'parent' }, now: 1000 });
  await ctx.refreshAll(live, 2000);

  await editItem({
    store: ctx.store,
    key: 'note-1',
    fields: { brief: 3 },
    live: live.hash,
    now: 3000,
  });

  await ctx.refreshAll(live, 4000);

  await editItem({
    store: ctx.store,
    key: 'note-1',
    fields: { brief: 'step' },
    live: live.hash,
    now: 5000,
  });

  await ctx.refreshAll(live, 6000);

  const why = await ctx.readWhy('note-1');

  expect({
    faults: why.faults,
    filings: ctx.query("SELECT filings FROM item_evaluations WHERE item = 'note-1'"),
  }).toStrictEqual({
    faults: [{ kind: 'key-reused', key: 'same', held: 'filing', asked: 'step draft' }],
    filings: [{ filings: '["same"]' }],
  });
});

test('#runRefresh writes each report entry with report.sent, and evaluates the item again until it writes none', async () => {
  const ctx = await setupTest();

  const live = await ctx.putLive({
    reports: true,
    run: "async (item, steps, tools) => { tools.reports.status.send('status/1', { text: 'started' }); await steps.draft.start('draft/1', { brief: item.fields.brief }); }",
  });

  await ctx.file(live, { key: 'note-1', fields: { brief: 'Say hello' }, now: 1000 });
  await ctx.refresh(live, 2000);

  const history = await ctx.readHistory('note-1');

  expect(history).toStrictEqual([
    { kind: 'report', sequence: 1, key: 'status/1', report: 'status' },
  ]);

  const stale = await ctx.readStaleItems();

  expect(stale).toStrictEqual([]);

  const facts = await ctx.readFacts();

  expect(facts.filter((fact) => fact.type === 'report.sent')).toStrictEqual([
    {
      sequence: 2,
      type: 'report.sent',
      item: 'note-1',
      at: '1970-01-01T00:00:02.000Z',
      version: live.hash,
      try: false,
      key: 'status/1',
      report: 'status',
      value: { text: 'started' },
      reporter: 'notify',
    },
  ]);
});

test("#readAwaitingItems gives each message an open item awaits with the item's newest report", async () => {
  const ctx = await setupTest();

  const live = await ctx.putLive({
    reports: true,
    run: "async (item, steps, tools) => { tools.reports.status.send('status/1', { text: 'drafted' }); tools.reports.status.send('status/2', { text: 'ready' }); await tools.messages.next('nudge'); return kit.end('done'); }",
  });

  await ctx.file(live, { key: 'note-1', fields: { brief: 'Say hello' }, now: 1000 });
  await ctx.refreshAll(live, 2000);

  const awaiting = await ctx.readAwaitingItems();

  expect(awaiting).toStrictEqual([
    {
      item: 'note-1',
      message: 'nudge',
      report: { key: 'status/2', name: 'status', value: { text: 'ready' } },
    },
  ]);
});

test.each(['nudge', 'constructor', '__proto__'])(
  '#readAwaitingItems keeps the report from when the wait on %s began after later evaluations send others',
  async (message) => {
    const ctx = await setupTest();

    const live = await ctx.putLive({
      reports: true,
      run: `async (item, steps, tools) => { tools.reports.status.send('status/' + item.fields.brief, { text: item.fields.brief }); await tools.messages.next('${message}'); return kit.end('done'); }`,
    });

    await ctx.file(live, { key: 'note-1', fields: { brief: 'asked' }, now: 1000 });
    await ctx.refreshAll(live, 2000);

    for (const [brief, now] of [
      ['later', 3000],
      ['latest', 5000],
    ] as const) {
      await editItem({ store: ctx.store, key: 'note-1', fields: { brief }, live: live.hash, now });

      await ctx.refreshAll(live, now + 1000);
    }

    const awaiting = await ctx.readAwaitingItems();

    expect(awaiting).toStrictEqual([
      {
        item: 'note-1',
        message,
        report: { key: 'status/asked', name: 'status', value: { text: 'asked' } },
      },
    ]);
  },
);

test("#readAwaitingItems keeps a try item's report when its draft expires after a message it never read", async () => {
  const ctx = await setupTest();

  const live = await ctx.putLive({
    reports: true,
    run: "async (item, steps, tools) => { tools.reports.status.send('status/' + item.fields.brief, { text: item.fields.brief }); await tools.messages.next('nudge'); return kit.end('done'); }",
  });

  await ctx.file(live, {
    key: 'note-1',
    fields: { brief: 'asked' },
    version: { kind: 'pinned', version: live.hash },
    try: 'trial',
    now: 1000,
  });

  await ctx.refreshAll(live, 2000);

  await editItem({
    store: ctx.store,
    key: 'note-1',
    fields: { brief: 'later' },
    live: live.hash,
    now: 3000,
  });

  await ctx.refreshAll(live, 4000);

  await writeMessage({
    store: ctx.store,
    item: 'note-1',
    name: 'nudge',
    value: { note: 'go on' },
    by: 'tester',
    live: live.hash,
    now: 5000,
  });

  await writeDraftExpiry({ store: ctx.store, tries: ['trial'], now: 6000 });

  const awaiting = await ctx.readAwaitingItems();

  expect(awaiting).toStrictEqual([
    {
      item: 'note-1',
      message: 'nudge',
      report: { key: 'status/asked', name: 'status', value: { text: 'asked' } },
    },
  ]);
});

test('#readAwaitingItems gives the newest report when the flow reads the message and waits on it again', async () => {
  const ctx = await setupTest();

  const live = await ctx.putLive({
    reports: true,
    run: "async (item, steps, tools) => { tools.reports.status.send('status/1', { text: 'first' }); await tools.messages.next('nudge'); tools.reports.status.send('status/2', { text: 'second' }); await tools.messages.next('nudge'); return kit.end('done'); }",
  });

  await ctx.file(live, { key: 'note-1', fields: { brief: 'Say hello' }, now: 1000 });
  await ctx.refreshAll(live, 2000);

  await writeMessage({
    store: ctx.store,
    item: 'note-1',
    name: 'nudge',
    value: { note: 'go on' },
    by: 'tester',
    live: live.hash,
    now: 3000,
  });

  await ctx.refreshAll(live, 4000);

  const awaiting = await ctx.readAwaitingItems();

  expect(awaiting).toStrictEqual([
    {
      item: 'note-1',
      message: 'nudge',
      report: { key: 'status/2', name: 'status', value: { text: 'second' } },
    },
  ]);
});

test('#readAwaitingItems gives only the messages of the item it names', async () => {
  const ctx = await setupTest();

  const live = await ctx.putLive({
    run: "async (item, steps, tools) => { await tools.messages.next('nudge'); return kit.end('done'); }",
  });

  await ctx.file(live, { key: 'note-1', fields: { brief: 'Say hello' }, now: 1000 });
  await ctx.file(live, { key: 'note-2', fields: { brief: 'Say bye' }, now: 1000 });
  await ctx.refreshAll(live, 2000);

  const awaiting = await ctx.readAwaitingItems('note-2');

  expect(awaiting).toStrictEqual([{ item: 'note-2', message: 'nudge', report: null }]);
});

test('#readAwaitingItems gives a null report for an awaiting item that sent none', async () => {
  const ctx = await setupTest();

  const live = await ctx.putLive({
    run: "async (item, steps, tools) => { await tools.messages.next('nudge'); return kit.end('done'); }",
  });

  await ctx.file(live, { key: 'note-1', fields: { brief: 'Say hello' }, now: 1000 });
  await ctx.refreshAll(live, 2000);

  const awaiting = await ctx.readAwaitingItems();

  expect(awaiting).toStrictEqual([{ item: 'note-1', message: 'nudge', report: null }]);
});

test('#readAwaitingItems leaves out an ended item and an item that awaits no message', async () => {
  const ctx = await setupTest();

  const live = await ctx.putLive({
    run: "async (item, steps, tools) => { if (item.fields.brief === 'wait') { await tools.messages.next('nudge'); } await steps.draft.start('draft/1', { brief: item.fields.brief }); }",
  });

  await ctx.file(live, { key: 'note-1', fields: { brief: 'wait' }, now: 1000 });
  await ctx.file(live, { key: 'note-2', fields: { brief: 'Say hello' }, now: 1000 });
  await ctx.refreshAll(live, 2000);

  await closeItem({
    store: ctx.store,
    key: 'note-1',
    reason: 'Not needed.',
    live: live.hash,
    now: 3000,
  });

  const awaiting = await ctx.readAwaitingItems();

  expect(awaiting).toStrictEqual([]);
});

test('#runRefresh writes nothing and evaluates again when the change count moved during the evaluation', async () => {
  const ctx = await setupTest();

  const live = await ctx.putLive({
    run: "async (item, steps, tools) => { const nudge = await tools.messages.next('nudge'); await steps.draft.start('draft/1', { brief: nudge.value.note }); }",
  });

  await ctx.file(live, { key: 'note-1', fields: { brief: 'Say hello' }, now: 1000 });

  const written = await ctx.refreshWhile(live, 2000, () =>
    writeMessage({
      store: ctx.store,
      item: 'note-1',
      name: 'nudge',
      value: { note: 'Shorter.' },
      by: 'tester',
      live: live.hash,
      now: 1500,
    }),
  );

  expect(written).toStrictEqual(['note-1']);

  const wanted = await ctx.readWantedRuns();

  expect(wanted).toStrictEqual([
    expect.objectContaining({ key: 'draft/1', input: { brief: 'Shorter.' }, stale: false }),
  ]);
});

test('#runRefresh writes one item.ended when a second refresh ends the item during its evaluation', async () => {
  const ctx = await setupTest();
  const live = await ctx.putLive({ run: "async () => kit.end('done')" });

  await ctx.file(live, { key: 'note-1', fields: { brief: 'Say hello' }, now: 1000 });
  await ctx.refreshWhile(live, 2000, () => ctx.refresh(live, 1500));

  const facts = await ctx.readFacts();

  expect(facts.map((fact) => fact.type)).toStrictEqual(['item.filed', 'item.ended']);
});

test('#runRefresh wants no run under a key a person cancelled during the evaluation', async () => {
  const ctx = await setupTest();

  const live = await ctx.putLive({
    run: "async (item, steps, tools) => { const nudge = await tools.messages.next('nudge'); await steps.draft.start('draft/1', { brief: nudge.value.note }); }",
  });

  await ctx.file(live, { key: 'note-1', fields: { brief: 'Say hello' }, now: 1000 });
  await ctx.refreshAll(live, 2000);

  await writeMessage({
    store: ctx.store,
    item: 'note-1',
    name: 'nudge',
    value: { note: 'Shorter.' },
    by: 'tester',
    live: live.hash,
    now: 3000,
  });

  await ctx.refreshWhile(live, 4000, () =>
    writeCancel({
      store: ctx.store,
      item: 'note-1',
      itemType: 'note',
      flow: 'write',
      key: 'draft/1',
      step: 'draft',
      version: live.hash,
      try: false,
      now: 3500,
    }),
  );

  const wanted = await ctx.readWantedRuns();

  expect(wanted).toStrictEqual([]);
});

test('#runRefresh writes nothing over a newer refresh that evaluated the item at the same change count', async () => {
  const ctx = await setupTest();
  const first = await ctx.putLive();

  const second = await ctx.putLive({
    run: "async (item, steps) => { await steps.draft.start('draft/2', { brief: item.fields.brief }); }",
  });

  await ctx.file(second, { key: 'note-1', fields: { brief: 'Say hello' }, now: 1000 });
  await ctx.refreshWhile(first, 2000, () => ctx.refresh(second, 1500));

  const wanted = await ctx.readWantedRuns();

  expect(wanted).toStrictEqual([
    expect.objectContaining({ key: 'draft/2', version: second.hash, stale: false }),
  ]);
});

test('#writeRetry leaves an item fresh when its stored evaluation never read the key', async () => {
  const ctx = await setupTest();
  const live = await ctx.putLive();

  await ctx.file(live, { key: 'note-1', fields: { brief: 'Say hello' }, now: 1000 });
  await ctx.refresh(live, 2000);

  await writeRetry({
    store: ctx.store,
    item: 'note-1',
    key: 'unread',
    by: 'tester',
    version: live.hash,
    try: false,
    now: 3000,
  });

  const stale = await ctx.readStaleItems();

  expect(stale).toStrictEqual([]);
});

test('#runRefresh evaluates an item again over a report entry under a key its last evaluation never read', async () => {
  const ctx = await setupTest();

  const live = await ctx.putLive({
    reports: true,
    run: "async (item, steps, tools) => { const nudge = await tools.messages.next('nudge'); tools.reports.status.send('status/1', { text: nudge.value.note }); }",
  });

  await ctx.file(live, { key: 'note-1', fields: { brief: 'Say hello' }, now: 1000 });
  await ctx.refreshAll(live, 2000);

  await writeMessage({
    store: ctx.store,
    item: 'note-1',
    name: 'nudge',
    value: { note: 'Shorter.' },
    by: 'tester',
    live: live.hash,
    now: 3000,
  });

  const written = await ctx.refreshWhile(live, 4000, () => Promise.resolve());

  expect(written).toStrictEqual(['note-1', 'note-1']);
});

test('#claimNext skips the wanted runs of an item an edit made stale', async () => {
  const ctx = await setupTest();
  const live = await ctx.putLive();

  await ctx.file(live, { key: 'note-1', fields: { brief: 'Say hello' }, now: 1000 });
  await ctx.refresh(live, 2000);

  await editItem({
    store: ctx.store,
    key: 'note-1',
    fields: { brief: 'Say bye' },
    live: live.hash,
    now: 3000,
  });

  const claimed = await claimNext({
    store: ctx.store,
    policy: { limits: [], pools: [definePool({ name: 'all', takes: {}, order: () => [] })] },
    readWorkerPlugin: () => ({ plugin: 'writing', settings: {} }),
    now: 4000,
  });

  expect(claimed).toStrictEqual({ kind: 'none', waiting: 1, blocked: [] });
});

test('#editItem writes the parts it changes with item.edited', async () => {
  const ctx = await setupTest();
  const live = await ctx.putLive();

  await ctx.file(live, { key: 'note-1', fields: { brief: 'Say hello' }, now: 1000 });

  const edited = await editItem({
    store: ctx.store,
    key: 'note-1',
    title: 'A note',
    fields: { brief: 'Say bye' },
    live: live.hash,
    now: 3000,
  });

  expect(edited).toStrictEqual({ kind: 'edited', changed: ['fields'] });

  const facts = await ctx.readFacts();

  expect(facts.at(-1)).toStrictEqual({
    sequence: 2,
    type: 'item.edited',
    item: 'note-1',
    at: '1970-01-01T00:00:03.000Z',
    version: live.hash,
    try: false,
    changed: ['fields'],
  });
});

test('#writeMessage writes the message entry with message.received, and answers its sequence', async () => {
  const ctx = await setupTest();
  const live = await ctx.putLive();

  await ctx.file(live, { key: 'note-1', fields: { brief: 'Say hello' }, now: 1000 });

  const sent = await writeMessage({
    store: ctx.store,
    item: 'note-1',
    name: 'nudge',
    value: { note: 'Shorter.' },
    by: 'tester',
    live: live.hash,
    now: 2000,
  });

  expect(sent).toStrictEqual({ kind: 'received', sequence: 2 });

  const history = await ctx.readHistory('note-1');

  expect(history).toStrictEqual([
    { kind: 'message', sequence: 1, name: 'nudge', value: { note: 'Shorter.' }, by: 'tester' },
  ]);

  const facts = await ctx.readFacts();

  expect(facts.at(-1)).toStrictEqual({
    sequence: 2,
    type: 'message.received',
    item: 'note-1',
    at: '1970-01-01T00:00:02.000Z',
    version: live.hash,
    try: false,
    name: 'nudge',
    by: 'tester',
    value: { note: 'Shorter.' },
  });
});

test('#closeItem writes the close entry, ends the item and writes item.ended', async () => {
  const ctx = await setupTest();
  const live = await ctx.putLive();

  await ctx.file(live, { key: 'note-1', fields: { brief: 'Say hello' }, now: 1000 });
  await ctx.refresh(live, 2000);

  const closed = await closeItem({
    store: ctx.store,
    key: 'note-1',
    reason: 'Not needed.',
    live: live.hash,
    now: 3000,
  });

  expect(closed).toStrictEqual({ kind: 'closed' });

  const history = await ctx.readHistory('note-1');

  expect(history).toStrictEqual([{ kind: 'close', sequence: 1, reason: 'Not needed.' }]);

  const wanted = await ctx.readWantedRuns();

  expect(wanted).toStrictEqual([]);

  const facts = await ctx.readFacts();

  expect(facts.at(-1)).toStrictEqual({
    sequence: 2,
    type: 'item.ended',
    item: 'note-1',
    at: '1970-01-01T00:00:03.000Z',
    version: live.hash,
    try: false,
    reason: 'Not needed.',
    value: null,
  });
});

test.each([
  ['a message', 'message'],
  ['a close', 'close'],
] as const)(
  'it writes neither the entry nor the fact of %s whose transaction rolls back',
  async (_name, kind) => {
    const ctx = await setupTest();
    const live = await ctx.putLive();

    await ctx.file(live, { key: 'note-1', fields: { brief: 'Say hello' }, now: 1000 });

    const write =
      kind === 'message'
        ? writeMessage({
            store: ctx.rollingBackStore,
            item: 'note-1',
            name: 'nudge',
            value: { note: 'Shorter.' },
            by: 'tester',
            live: live.hash,
            now: 2000,
          })
        : closeItem({
            store: ctx.rollingBackStore,
            key: 'note-1',
            reason: 'Not needed.',
            live: live.hash,
            now: 2000,
          });

    await expect(write).rejects.toThrow('the transaction rolled back');

    const history = await ctx.readHistory('note-1');
    const facts = await ctx.readFacts();

    expect({ history, facts: facts.map((fact) => fact.type) }).toStrictEqual({
      history: [],
      facts: ['item.filed'],
    });
  },
);

test('#writeDraftExpiry holds an open item of the expired try, and cancels its attempt going', async () => {
  const ctx = await setupTest();
  const live = await ctx.putLive();

  await ctx.file(live, {
    key: 'try/t_1',
    fields: { brief: 'Say hello' },
    version: { kind: 'pinned', version: live.hash },
    try: 't_1',
    now: 1000,
  });

  await ctx.refreshAll(live, 2000);
  await ctx.claim(3000);

  await writeDraftExpiry({ store: ctx.store, tries: ['t_1'], now: 4000 });

  const facts = await ctx.readFacts();
  const evaluation = await ctx.readEvaluation('try/t_1');
  const wanted = await ctx.readWantedRuns();
  const attempts = await ctx.readOpenAttempts();

  expect(facts.at(-1)).toStrictEqual({
    sequence: expect.any(Number),
    type: 'run.cancelled',
    item: 'try/t_1',
    at: '1970-01-01T00:00:04.000Z',
    version: live.hash,
    try: true,
    run: { itemType: 'note', flow: 'write', step: 'draft', key: 'draft/1' },
    by: 'draft-expired',
  });

  expect({
    verdict: evaluation?.verdict,
    wanted,
    cancelled: attempts.map((attempt) => attempt.cancelled),
  }).toStrictEqual({
    verdict: { kind: 'hold', reason: 'draft expired', key: null },
    wanted: [],
    cancelled: [true],
  });
});

test('#writeDraftExpiry writes neither the cancel nor the hold when its transaction rolls back', async () => {
  const ctx = await setupTest();
  const live = await ctx.putLive();

  await ctx.file(live, {
    key: 'try/t_1',
    fields: { brief: 'Say hello' },
    version: { kind: 'pinned', version: live.hash },
    try: 't_1',
    now: 1000,
  });

  await ctx.refreshAll(live, 2000);
  await ctx.claim(3000);

  const write = writeDraftExpiry({ store: ctx.rollingBackStore, tries: ['t_1'], now: 4000 });

  await expect(write).rejects.toThrow('the transaction rolled back');

  const facts = await ctx.readFacts();
  const evaluation = await ctx.readEvaluation('try/t_1');
  const attempts = await ctx.readOpenAttempts();

  expect({
    cancels: facts.filter((fact) => fact.type === 'run.cancelled'),
    verdict: evaluation?.verdict,
    cancelled: attempts.map((attempt) => attempt.cancelled),
  }).toStrictEqual({ cancels: [], verdict: { kind: 'waiting' }, cancelled: [false] });
});

test('#writeDraftExpiry writes the cancel and the hold in one store transaction', async () => {
  const ctx = await setupTest();
  const live = await ctx.putLive();

  await ctx.file(live, {
    key: 'try/t_1',
    fields: { brief: 'Say hello' },
    version: { kind: 'pinned', version: live.hash },
    try: 't_1',
    now: 1000,
  });

  await ctx.refreshAll(live, 2000);
  await ctx.claim(3000);

  await writeDraftExpiry({ store: ctx.countingStore, tries: ['t_1'], now: 4000 });

  expect(ctx.readTransactionCount()).toBe(1);
});

test('#writeDraftExpiry leaves an item of another try and a live item as they were', async () => {
  const ctx = await setupTest();
  const live = await ctx.putLive();

  await ctx.file(live, {
    key: 'try/t_1',
    fields: { brief: 'Say hello' },
    version: { kind: 'pinned', version: live.hash },
    try: 't_1',
    now: 1000,
  });

  await ctx.file(live, {
    key: 'try/t_2',
    fields: { brief: 'Say hello' },
    version: { kind: 'pinned', version: live.hash },
    try: 't_2',
    now: 1000,
  });

  await ctx.file(live, { key: 'note-1', fields: { brief: 'Say hello' }, now: 1000 });
  await ctx.refreshAll(live, 2000);
  await ctx.claim(3000);
  await ctx.claim(3000);
  await ctx.claim(3000);

  await writeDraftExpiry({ store: ctx.store, tries: ['t_1'], now: 4000 });

  const other = await ctx.readEvaluation('try/t_2');
  const liveItem = await ctx.readEvaluation('note-1');
  const attempts = await ctx.readOpenAttempts();

  expect({
    other: other?.verdict,
    live: liveItem?.verdict,
    cancelled: Object.fromEntries(attempts.map((attempt) => [attempt.item, attempt.cancelled])),
  }).toStrictEqual({
    other: { kind: 'waiting' },
    live: { kind: 'waiting' },
    cancelled: { 'try/t_1': true, 'try/t_2': false, 'note-1': false },
  });
});

test('#runRefresh keeps the draft-expired hold of a try item that a message makes stale', async () => {
  const ctx = await setupTest();
  const live = await ctx.putLive();

  await ctx.file(live, {
    key: 'try/t_1',
    fields: { brief: 'Say hello' },
    version: { kind: 'pinned', version: live.hash },
    try: 't_1',
    now: 1000,
  });

  await ctx.refreshAll(live, 2000);

  await writeDraftExpiry({ store: ctx.store, tries: ['t_1'], now: 3000 });

  await writeMessage({
    store: ctx.store,
    item: 'try/t_1',
    name: 'nudge',
    value: { note: 'Shorter.' },
    by: 'tester',
    live: live.hash,
    now: 4000,
  });

  await ctx.refresh(live, 5000);

  const evaluation = await ctx.readEvaluation('try/t_1');
  const wanted = await ctx.readWantedRuns();

  expect({ verdict: evaluation?.verdict, wanted }).toStrictEqual({
    verdict: { kind: 'hold', reason: 'draft expired', key: null },
    wanted: [],
  });
});

test('#runRefresh keeps a try item held when its draft expires and a message lands during its evaluation', async () => {
  const ctx = await setupTest();
  const live = await ctx.putLive();

  await ctx.file(live, {
    key: 'try/t_1',
    fields: { brief: 'Say hello' },
    version: { kind: 'pinned', version: live.hash },
    try: 't_1',
    now: 1000,
  });

  await ctx.refreshWhile(live, 2000, async () => {
    await writeDraftExpiry({ store: ctx.store, tries: ['t_1'], now: 2000 });

    await writeMessage({
      store: ctx.store,
      item: 'try/t_1',
      name: 'nudge',
      value: { note: 'Shorter.' },
      by: 'tester',
      live: live.hash,
      now: 2000,
    });
  });

  const evaluation = await ctx.readEvaluation('try/t_1');
  const wanted = await ctx.readWantedRuns();

  expect({ verdict: evaluation?.verdict, wanted }).toStrictEqual({
    verdict: { kind: 'hold', reason: 'draft expired', key: null },
    wanted: [],
  });
});

test('#runRefresh holds an item whose worker lost its run as often as the recipe allows', async () => {
  const ctx = await setupTest();
  const live = await ctx.putLive({ returnedMax: 2 });

  await ctx.file(live, { key: 'note-1', fields: { brief: 'Say hello' }, now: 1000 });
  await ctx.refreshAll(live, 1000);
  await ctx.seed.lostAttempt(1000);
  await ctx.refreshAll(live, 1000);
  await ctx.seed.lostAttempt(1_000_000);
  await ctx.refreshAll(live, 1_001_000);

  const evaluation = await ctx.readEvaluation('note-1');

  const stored = { verdict: evaluation?.verdict, wanted: await ctx.readWantedRuns() };

  expect(stored).toStrictEqual({
    verdict: { kind: 'hold', reason: 'returns used up: lost', key: 'draft/1' },
    wanted: [],
  });
});

test('#retryRun reopens a key that used up its returns', async () => {
  const ctx = await setupTest();
  const live = await ctx.putLive({ returnedMax: 2 });

  await ctx.file(live, { key: 'note-1', fields: { brief: 'Say hello' }, now: 1000 });
  await ctx.refreshAll(live, 1000);
  await ctx.seed.lostAttempt(1000);
  await ctx.refreshAll(live, 1000);
  await ctx.seed.lostAttempt(1_000_000);
  await ctx.refreshAll(live, 1_000_000);

  const retried = await ctx.retry('note-1', 'draft/1', live, 5_000_000);

  expect(retried).toStrictEqual({ kind: 'retried' });
});

test('#retryRun reopens a key whose returns ran out again after an earlier retry', async () => {
  const ctx = await setupTest();
  const live = await ctx.putLive({ returnedMax: 2 });

  await ctx.file(live, { key: 'note-1', fields: { brief: 'Say hello' }, now: 1000 });
  await ctx.refreshAll(live, 1000);
  await ctx.seed.lostAttempt(1000);
  await ctx.refreshAll(live, 1000);
  await ctx.seed.lostAttempt(1_000_000);
  await ctx.refreshAll(live, 1_000_000);
  await ctx.retry('note-1', 'draft/1', live, 5_000_000);
  await ctx.refreshAll(live, 5_000_000);
  await ctx.seed.lostAttempt(10_000_000);
  await ctx.refreshAll(live, 10_000_000);
  await ctx.seed.lostAttempt(11_000_000);
  await ctx.refreshAll(live, 11_000_000);

  const retried = await ctx.retry('note-1', 'draft/1', live, 20_000_000);

  expect(retried).toStrictEqual({ kind: 'retried' });
});

test('#claimNext takes the run of a key reopened after its returns ran out again', async () => {
  const ctx = await setupTest();
  const live = await ctx.putLive({ returnedMax: 2 });

  await ctx.file(live, { key: 'note-1', fields: { brief: 'Say hello' }, now: 1000 });
  await ctx.refreshAll(live, 1000);
  await ctx.seed.lostAttempt(1000);
  await ctx.refreshAll(live, 1000);
  await ctx.seed.lostAttempt(1_000_000);
  await ctx.refreshAll(live, 1_000_000);
  await ctx.retry('note-1', 'draft/1', live, 5_000_000);
  await ctx.refreshAll(live, 5_000_000);
  await ctx.seed.lostAttempt(10_000_000);
  await ctx.refreshAll(live, 10_000_000);
  await ctx.seed.lostAttempt(11_000_000);
  await ctx.refreshAll(live, 11_000_000);
  await ctx.retry('note-1', 'draft/1', live, 20_000_000);
  await ctx.refreshAll(live, 20_000_000);

  const claimed = await ctx.claim(20_000_000);

  expect(claimed).toStrictEqual({
    kind: 'claimed',
    attemptId: expect.any(String),
    item: 'note-1',
    key: 'draft/1',
    pool: 'all',
  });
});

test('#runRefresh wants a run again after more not-now returns than the recipe allows', async () => {
  const ctx = await setupTest();
  const live = await ctx.putLive({ returnedMax: 2 });

  await ctx.file(live, { key: 'note-1', fields: { brief: 'Say hello' }, now: 1000 });
  await ctx.refreshAll(live, 1000);
  await ctx.seed.notNowAttempt(1000);
  await ctx.refreshAll(live, 1000);
  await ctx.seed.notNowAttempt(1_000_000);
  await ctx.refreshAll(live, 1_000_000);
  await ctx.seed.notNowAttempt(2_000_000);
  await ctx.refreshAll(live, 2_000_000);

  const evaluation = await ctx.readEvaluation('note-1');
  const wanted = await ctx.readWantedRuns();

  expect({ verdict: evaluation?.verdict, wanted: wanted.map((run) => run.key) }).toStrictEqual({
    verdict: { kind: 'waiting' },
    wanted: ['draft/1'],
  });
});

test('#readWhy names the reason of the newest return and its detail, on a run that waits after it', async () => {
  const ctx = await setupTest();
  const live = await ctx.putLive({ returnedMax: 2 });

  await ctx.file(live, { key: 'note-1', fields: { brief: 'Say hello' }, now: 1000 });
  await ctx.refreshAll(live, 1000);
  await ctx.seed.notNowAttempt(1000);
  await ctx.refreshAll(live, 1000);

  const why = await ctx.readPlacedWhy('note-1', 1000);

  expect(why).toStrictEqual({
    kind: 'why',
    itemVersion: { kind: 'live' },
    evaluation: {
      version: live.hash,
      flow: 'write',
      trigger: expect.any(Number),
      verdict: { kind: 'waiting' },
      reads: ['draft/1'],
      awaits: [],
    },
    awaiting: [],
    wanted: [
      {
        key: 'draft/1',
        state: 'wanted',
        pool: 'all',
        ahead: 0,
        limits: [],
        returned: 'not-now',
        returnedDetail: 'the host is down',
        pausedUntil: 61_000,
      },
    ],
    faults: [],
  });
});

test('#readWhy gives the end of the pool pause that another item caused', async () => {
  const ctx = await setupTest();
  const live = await ctx.putLive();

  await ctx.file(live, { key: 'note-1', fields: { brief: 'Say hello' }, now: 1000 });
  await ctx.file(live, { key: 'note-2', fields: { brief: 'Say bye' }, now: 2000 });
  await ctx.refreshAll(live, 2000);
  await ctx.seed.notNowAttempt(3000);

  const why = await ctx.readPlacedWhy('note-2', 4000);

  expect(why).toMatchObject({
    wanted: [{ key: 'draft/1', ahead: 0, returned: null, pausedUntil: 63_000 }],
  });
});

test('#readWhy names no return for a run with none since its retry', async () => {
  const ctx = await setupTest();
  const live = await ctx.putLive({ returnedMax: 2 });

  await ctx.file(live, { key: 'note-1', fields: { brief: 'Say hello' }, now: 1000 });
  await ctx.refreshAll(live, 1000);
  await ctx.seed.lostAttempt(1000);
  await ctx.refreshAll(live, 1000);
  await ctx.seed.lostAttempt(1_000_000);
  await ctx.refreshAll(live, 1_000_000);
  await ctx.retry('note-1', 'draft/1', live, 5_000_000);
  await ctx.refreshAll(live, 5_000_000);

  const why = await ctx.readPlacedWhy('note-1', 5_000_000);

  expect(why).toStrictEqual({
    kind: 'why',
    itemVersion: { kind: 'live' },
    evaluation: {
      version: live.hash,
      flow: 'write',
      trigger: expect.any(Number),
      verdict: { kind: 'waiting' },
      reads: ['draft/1'],
      awaits: [],
    },
    awaiting: [],
    wanted: [
      {
        key: 'draft/1',
        state: 'wanted',
        pool: 'all',
        ahead: 0,
        limits: [],
        returned: null,
        returnedDetail: null,
        pausedUntil: null,
      },
    ],
    faults: [],
  });
});

test('#readItems with a source reads the open items that source filed, oldest filing first', async () => {
  const ctx = await setupTest();
  const live = await ctx.putLive();

  const mine: FiledBy = { by: 'source', source: 'note-source' };

  await ctx.file(live, { key: 'note/b', fields: { brief: 'b' }, filedBy: mine, now: 2000 });
  await ctx.file(live, { key: 'note/a', fields: { brief: 'a' }, filedBy: mine, now: 1000 });
  await ctx.file(live, { key: 'note/c', fields: { brief: 'c' }, filedBy: mine, now: 3000 });

  await ctx.file(live, {
    key: 'note/other',
    fields: { brief: 'o' },
    filedBy: { by: 'source', source: 'other-source' },
    now: 1500,
  });

  await ctx.file(live, { key: 'note/person', fields: { brief: 'p' }, now: 1600 });

  await closeItem({
    store: ctx.store,
    key: 'note/c',
    reason: 'Not needed.',
    live: live.hash,
    now: 4000,
  });

  const items = await ctx.readItemsOf('note-source');

  expect(items.map((item) => item.key)).toStrictEqual(['note/a', 'note/b']);
});
