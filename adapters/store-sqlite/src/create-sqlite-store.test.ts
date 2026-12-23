import { expect, spyOn, test } from 'bun:test';
import { claimNext, collectWantedRuns, writeEvaluation } from '@boxxy/dispatch';
import type { DispatchStore, WantedRun } from '@boxxy/dispatch';
import { buildMockStoredEvaluation } from '@boxxy/dispatch/test-utils/build-mock-stored-evaluation';
import { buildMockStoredWantedRun } from '@boxxy/dispatch/test-utils/build-mock-stored-wanted-run';
import { buildMockWantedRun } from '@boxxy/dispatch/test-utils/build-mock-wanted-run';
import { collectPlaces } from '@boxxy/engine';
import type { FlowFault } from '@boxxy/engine';
import { defineLimit, definePool, defineStep, defineWorker } from '@boxxy/kit';
import invariant from 'tiny-invariant';
import { z } from 'zod';
import { createSQLiteStore } from './create-sqlite-store.ts';
import { createTestStoreDatabase } from './test-utils/create-test-store-database.ts';

async function setupTest() {
  const sqlite = await createTestStoreDatabase();

  const store = createSQLiteStore(sqlite);
  const agent = defineWorker({ name: 'agent', settings: z.object({}) });

  const build = defineStep({
    name: 'build',
    input: z.object({ spec: z.string() }),
    outcomes: { built: z.object({}) },
  });

  const review = defineStep({
    name: 'review',
    input: z.object({}),
    outcomes: { passed: z.object({}) },
  });

  const policy = {
    limits: [defineLimit({ name: 'agent-sessions', max: 1, counts: { worker: agent } })],
    pools: [
      definePool({ name: 'reviews', takes: { step: review }, order: (run) => [run.wantedAt] }),
      definePool({
        name: 'builds',
        takes: { step: build },
        order: (run) => [run.item['urgent'] === true ? 0 : 1, run.wantedAt],
      }),
    ],
  };

  // what the refresh loop writes for an item that wants one run: its pool and sort key come from
  // the item's fields as `urgent` gives them
  const collectRun = (input: RunInput): WantedRun[] => {
    const runs = collectWantedRuns({
      item: { type: 'bug', fields: { urgent: input.urgent } },
      runsOn: 'live',
      intents: [
        {
          kind: 'start',
          key: input.key,
          step: input.step,
          recipe: input.recipe,
          state: 'wanted',
          input: { spec: 'Fix the parser' },
          continues: null,
          fields: {},
        },
      ],
      recipes: [
        { name: 'build-agent', worker: 'agent' },
        { name: 'build-script', worker: 'script' },
        { name: 'review-agent', worker: 'agent' },
      ],
      ranWith: {
        'build-agent': { recipeHash: 'rh-1', worker: 'agent', function: null, inputs: {} },
        'build-script': { recipeHash: 'rh-2', worker: 'script', function: null, inputs: {} },
        'review-agent': { recipeHash: 'rh-3', worker: 'agent', function: null, inputs: {} },
      },
      wantedTimes: input.wantedTimes,
      now: input.now,
    });

    const places = collectPlaces(
      policy.pools,
      runs.map((run) => ({
        fields: run.fields,
        view: {
          item: { urgent: input.urgent },
          step: run.step,
          recipe: run.recipe,
          wantedAt: run.wantedAt,
          filedAt: 100,
        },
      })),
    );

    invariant(places.ok, 'a pool order threw');

    return runs.map((run, index) => {
      const place = places.value[index];

      invariant(place, `no place for ${run.key}`);

      return Object.assign(run, place);
    });
  };

  return {
    sqlite,
    store,
    policy,
    query: (statement: string) => sqlite.query(statement).all(),
    collectRun,

    readFacts: () =>
      store.withTransaction((transaction) =>
        transaction.readFacts({ after: 0, through: null, limit: 100 }),
      ),

    // the store, but each transaction rolls back once its work has run
    rollingBackStore: {
      withTransaction: (work) =>
        store.withTransaction(async (transaction) => {
          await work(transaction);

          throw new Error('the transaction rolled back');
        }),
    } satisfies DispatchStore,
    seed: {
      // an item filed and evaluated once, wanting one run
      wantedRun: async (input: Omit<RunInput, 'wantedTimes'>) => {
        await store.withTransaction((transaction) => transaction.addChange(input.item));

        await writeEvaluation({
          store,
          item: input.item,
          changes: 1,
          evaluation: buildMockStoredEvaluation(),
          waits: 'evaluated',
          wanted: collectRun({ ...input, wantedTimes: [] }),
        });
      },
    },
  };
}

interface RunInput {
  readonly item: string;
  readonly key: string;
  readonly step: string;
  readonly recipe: string;
  readonly urgent: boolean;
  readonly wantedTimes: Parameters<typeof collectWantedRuns>[0]['wantedTimes'];
  readonly now: number;
}

test('it reads back the wanted runs an evaluation wrote', async () => {
  const ctx = await setupTest();

  const run = buildMockWantedRun({ sortKey: [1, 1000, null, true, 'a'], fields: { lane: 'fast' } });

  await ctx.store.withTransaction(async (transaction) => {
    await transaction.addChange('bx-1');

    await transaction.writeEvaluation({
      item: 'bx-1',
      changes: 1,
      evaluation: buildMockStoredEvaluation({ version: 'v-hash-2' }),
      waits: 'evaluated',
      wanted: [run],
    });
  });

  const runs = await ctx.store.withTransaction((transaction) => transaction.readWantedRuns());

  expect(runs).toStrictEqual([
    { ...run, item: 'bx-1', attempt: 1, version: 'v-hash-2', flow: 'fix', stale: false },
  ]);
});

test("it reads only the item's wanted runs when the read names an item", async () => {
  const ctx = await setupTest();

  await ctx.seed.wantedRun({
    item: 'bx-1',
    key: 'build/1',
    step: 'build',
    recipe: 'build-agent',
    urgent: false,
    now: 1000,
  });

  await ctx.seed.wantedRun({
    item: 'bx-2',
    key: 'build/1',
    step: 'build',
    recipe: 'build-agent',
    urgent: false,
    now: 2000,
  });

  const runs = await ctx.store.withTransaction((transaction) => transaction.readWantedRuns('bx-2'));

  expect(runs.map((run) => [run.item, run.key])).toStrictEqual([['bx-2', 'build/1']]);
});

test('it reads back a field named like an object property', async () => {
  const ctx = await setupTest();

  await ctx.store.withTransaction(async (transaction) => {
    await transaction.addChange('bx-1');

    await transaction.writeEvaluation({
      item: 'bx-1',
      changes: 1,
      evaluation: buildMockStoredEvaluation(),
      waits: 'evaluated',
      wanted: [buildMockWantedRun({ fields: Object.fromEntries([['__proto__', 'fast']]) })],
    });
  });

  const runs = await ctx.store.withTransaction((transaction) => transaction.readWantedRuns());

  expect(runs.map((run) => Object.entries(run.fields))).toStrictEqual([[['__proto__', 'fast']]]);
});

test('it stores the evaluation at the change count it was computed at', async () => {
  const ctx = await setupTest();

  await ctx.store.withTransaction(async (transaction) => {
    await transaction.addChange('bx-1');
    await transaction.addChange('bx-1');

    await transaction.writeEvaluation({
      item: 'bx-1',
      changes: 2,
      evaluation: buildMockStoredEvaluation({
        version: 'v-hash-2',
        flow: 'triage',
        trigger: 7,
        verdict: { kind: 'hold', reason: 'attempts used up', key: 'build/1' },
        reads: ['build/1'],
        awaits: ['approval'],
        filings: ['child/1'],
        faults: [{ kind: 'foreign-await' }],
      }),
      waits: 'evaluated',
      wanted: [],
    });
  });

  expect(ctx.query('SELECT * FROM item_evaluations')).toStrictEqual([
    {
      item: 'bx-1',
      changes: 2,
      evaluated_changes: 2,
      version: 'v-hash-2',
      flow: 'triage',
      trigger: 7,
      verdict: '{"kind":"hold","reason":"attempts used up","key":"build/1"}',
      reads: '["build/1"]',
      awaits: '["approval"]',
      awaits_through: '{}',
      awaits_since: expect.stringMatching(/^\{"approval":\d+\}$/u),
      filings: '["child/1"]',
      faults: '{"version":2,"faults":[{"kind":"foreign-await"}]}',
      cause: null,
      cause_pending: 0,
    },
  ]);
});

test('it reads back the stored evaluation without its filings and faults, and its faults apart', async () => {
  const ctx = await setupTest();

  await ctx.store.withTransaction(async (transaction) => {
    await transaction.addChange('bx-1');

    await transaction.writeEvaluation({
      item: 'bx-1',
      changes: 1,
      evaluation: buildMockStoredEvaluation({
        version: 'v-hash-2',
        flow: 'triage',
        trigger: 7,
        verdict: { kind: 'hold', reason: 'attempts used up', key: 'build/1' },
        reads: ['build/1'],
        awaits: ['approval'],
        filings: ['child/1'],
        faults: [{ kind: 'foreign-await' }],
      }),
      waits: 'evaluated',
      wanted: [],
    });
  });

  const read = await ctx.store.withTransaction((transaction) => transaction.readEvaluation('bx-1'));

  expect(read).toStrictEqual({
    version: 'v-hash-2',
    flow: 'triage',
    trigger: 7,
    verdict: { kind: 'hold', reason: 'attempts used up', key: 'build/1' },
    reads: ['build/1'],
    awaits: ['approval'],
  });

  const faults = await ctx.store.withTransaction((transaction) => transaction.readFaults('bx-1'));

  expect(faults).toStrictEqual([{ kind: 'foreign-await' }]);
});

test.each<[string, unknown, FlowFault]>([
  [
    'a timeout that names no request',
    { kind: 'timed-out', limitMs: 100 },
    { kind: 'timed-out', limitMs: 100, request: null },
  ],
  ['a thrown number', { kind: 'threw', message: 42 }, { kind: 'threw', message: '42' }],
  [
    'a thrown object with no string form',
    { kind: 'threw', message: { toString: null } },
    { kind: 'threw', message: '{"toString":null}' },
  ],
  [
    'a filing refused with an issue that is not text',
    { kind: 'filing-refused', key: 'child/1', issues: [42] },
    { kind: 'filing-refused', key: 'child/1', issues: ['42'] },
  ],
])(
  'it reads %s stored in a bare array, with no version, as the current shape',
  async (_, stored, read) => {
    const ctx = await setupTest();

    await ctx.store.withTransaction(async (transaction) => {
      await transaction.addChange('bx-1');

      await transaction.writeEvaluation({
        item: 'bx-1',
        changes: 1,
        evaluation: buildMockStoredEvaluation(),
        waits: 'evaluated',
        wanted: [],
      });
    });

    ctx.query(
      `UPDATE item_evaluations SET faults = '${JSON.stringify([stored])}' WHERE item = 'bx-1'`,
    );

    const faults = await ctx.store.withTransaction((transaction) => transaction.readFaults('bx-1'));

    expect(faults).toStrictEqual([read]);
  },
);

test('it reads no faults for an item it never counted, and for one counted but never evaluated', async () => {
  const ctx = await setupTest();

  await ctx.store.withTransaction((transaction) => transaction.addChange('bx-1'));

  const faults = await ctx.store.withTransaction(async (transaction) => ({
    neverCounted: await transaction.readFaults('bx-2'),
    neverEvaluated: await transaction.readFaults('bx-1'),
  }));

  expect({
    faults,
    rows: ctx.query("SELECT item FROM item_evaluations WHERE item IN ('bx-1', 'bx-2')"),
  }).toStrictEqual({
    faults: { neverCounted: [], neverEvaluated: [] },
    rows: [{ item: 'bx-1' }],
  });
});

test('it reads no evaluation for an item counted but never evaluated', async () => {
  const ctx = await setupTest();

  await ctx.store.withTransaction((transaction) => transaction.addChange('bx-1'));

  const read = await ctx.store.withTransaction((transaction) => transaction.readEvaluation('bx-1'));

  expect(read).toBeNull();
});

test('it reads no change count for an item it never counted', async () => {
  const ctx = await setupTest();
  const changes = await ctx.store.withTransaction((transaction) => transaction.readChanges('bx-9'));

  expect(changes).toBeNull();
});

test('it marks the wanted runs of an item stale once a change is counted', async () => {
  const ctx = await setupTest();

  await ctx.store.withTransaction(async (transaction) => {
    await transaction.addChange('bx-1');

    await transaction.writeEvaluation({
      item: 'bx-1',
      changes: 1,
      evaluation: buildMockStoredEvaluation(),
      waits: 'evaluated',
      wanted: [buildMockWantedRun()],
    });

    await transaction.addChange('bx-1');
  });

  const runs = await ctx.store.withTransaction((transaction) => transaction.readWantedRuns());

  expect(runs).toStrictEqual([expect.objectContaining({ item: 'bx-1', stale: true })]);
});

test('it writes a claim as a starting attempt with its seats, and removes the wanted run', async () => {
  const ctx = await setupTest();

  const run = buildMockStoredWantedRun({ item: 'bx-1', key: 'build/1', recipe: 'build-script' });

  await ctx.store.withTransaction(async (transaction) => {
    await transaction.addChange('bx-1');

    await transaction.writeEvaluation({
      item: 'bx-1',
      changes: 1,
      evaluation: buildMockStoredEvaluation(),
      waits: 'evaluated',
      wanted: [run],
    });
  });

  const attemptId = await ctx.store.withTransaction((transaction) =>
    transaction.writeClaim({ run, seats: ['agent-sessions', 'everything'], claimedAt: 3000 }),
  );

  expect({
    attempts: ctx.query('SELECT * FROM attempts'),
    seats: ctx.query('SELECT * FROM seats ORDER BY "limit"'),
    wanted: ctx.query('SELECT * FROM wanted_runs'),
    changes: ctx.query('SELECT changes FROM item_evaluations'),
  }).toStrictEqual({
    attempts: [
      {
        attempt_id: attemptId,
        item: 'bx-1',
        item_type: 'bug',
        flow: 'fix',
        try: 0,
        key: 'build/1',
        step: run.step,
        attempt: 1,
        recipe: 'build-script',
        version: run.version,
        pool: 'all',
        continues: null,
        state: 'starting',
        session: null,
        recorded: null,
        input: JSON.stringify(run.input),
        usage: null,
        touched: null,
        return_reason: null,
        wanted_at: run.wantedAt,
        claimed_at: 3000,
        history_at_claim: 0,
        history_at_return: null,
        started_at: null,
        last_activity_at: null,
        worker: run.ranWith.worker,
        function: run.ranWith.function,
        forgotten_at: null,
        forget_failure: null,
        forget_failed_at: null,
        continued: null,
        continued_recorded: 1,
      },
    ],
    seats: [
      { limit: 'agent-sessions', attempt_id: attemptId },
      { limit: 'everything', attempt_id: attemptId },
    ],
    wanted: [],
    changes: [{ changes: 2 }],
  });
});

test('it counts the seats each limit holds', async () => {
  const ctx = await setupTest();

  await ctx.seed.wantedRun({
    item: 'bx-1',
    key: 'review/1',
    step: 'review',
    recipe: 'review-agent',
    urgent: false,
    now: 1000,
  });

  await claimNext({
    store: ctx.store,
    policy: ctx.policy,
    readWorkerPlugin: () => ({ plugin: 'agents', settings: {} }),
    now: 2000,
  });

  const seatCounts = await ctx.store.withTransaction((transaction) => transaction.readSeatCounts());

  expect(seatCounts).toStrictEqual(new Map([['agent-sessions', 1]]));
});

test('it gives a key wanted again the display number after its newest attempt', async () => {
  const ctx = await setupTest();

  await ctx.seed.wantedRun({
    item: 'bx-1',
    key: 'build/1',
    step: 'build',
    recipe: 'build-script',
    urgent: false,
    now: 1000,
  });

  await claimNext({
    store: ctx.store,
    policy: ctx.policy,
    readWorkerPlugin: () => ({ plugin: 'agents', settings: {} }),
    now: 2000,
  });

  await ctx.store.withTransaction((transaction) =>
    transaction.writeEvaluation({
      item: 'bx-1',
      changes: 2,
      evaluation: buildMockStoredEvaluation(),
      waits: 'evaluated',
      wanted: [buildMockWantedRun({ key: 'build/1' })],
    }),
  );

  const runs = await ctx.store.withTransaction((transaction) => transaction.readWantedRuns());

  expect(runs).toStrictEqual([expect.objectContaining({ key: 'build/1', attempt: 2 })]);
});

test('it finds the items whose cause is still to set through their own index', async () => {
  const ctx = await setupTest();

  const queries = spyOn(ctx.sqlite, 'query');

  await ctx.store.withTransaction(() => Promise.resolve());

  const statement = queries.mock.calls
    .map(([text]) => text)
    .find((text) => text.includes('cause_pending'));

  invariant(statement !== undefined, 'the transaction ran no statement on cause_pending');

  const plan = z
    .array(z.object({ detail: z.string() }))
    .parse(ctx.sqlite.query(`EXPLAIN QUERY PLAN ${statement}`).all(0, null, 0, 1))
    .map((step) => step.detail);

  expect(plan).toIncludeAllMembers([
    'SCAN item_evaluations USING INDEX item_evaluations_cause_pending',
  ]);
});

test('it writes nothing from a transaction whose work rejects', async () => {
  const ctx = await setupTest();

  const written = ctx.store.withTransaction(async (transaction) => {
    await transaction.addChange('bx-1');

    throw new Error('the evaluator timed out');
  });

  await expect(written).rejects.toThrow('the evaluator timed out');

  expect(ctx.query('SELECT * FROM item_evaluations')).toStrictEqual([]);
});

test('it rolls back a transaction that writes a history entry with no fact', async () => {
  const ctx = await setupTest();

  const written = ctx.store.withTransaction((transaction) =>
    transaction.writeHistoryEntry({
      kind: 'message',
      item: 'bx-1',
      name: 'nudge',
      value: { note: 'Shorter.' },
      by: 'tester',
    }),
  );

  await expect(written).rejects.toThrow('the transaction wrote history with no fact');

  expect(ctx.query('SELECT * FROM history')).toStrictEqual([]);
});

test('it rolls back a transaction that writes two history entries with one fact between them', async () => {
  const ctx = await setupTest();

  const written = ctx.store.withTransaction(async (transaction) => {
    await transaction.writeFact({
      fact: {
        type: 'message.received',
        item: 'bx-1',
        version: 'v-1',
        try: false,
        name: 'nudge',
        by: 'tester',
        value: { note: 'Shorter.' },
      },
      at: 1000,
    });

    for (const note of ['Shorter.', 'Longer.']) {
      await transaction.writeHistoryEntry({
        kind: 'message',
        item: 'bx-1',
        name: 'nudge',
        value: { note },
        by: 'tester',
      });
    }
  });

  await expect(written).rejects.toThrow('the transaction wrote history with no fact');

  expect(ctx.query('SELECT * FROM history')).toStrictEqual([]);
});

test('#claimNext takes the run with the lowest sort key that fits under the limit', async () => {
  const ctx = await setupTest();

  await ctx.seed.wantedRun({
    item: 'bx-1',
    key: 'review/1',
    step: 'review',
    recipe: 'review-agent',
    urgent: false,
    now: 1000,
  });

  await claimNext({
    store: ctx.store,
    policy: ctx.policy,
    readWorkerPlugin: () => ({ plugin: 'agents', settings: {} }),
    now: 1500,
  });

  await ctx.seed.wantedRun({
    item: 'bx-2',
    key: 'build/1',
    step: 'build',
    recipe: 'build-agent',
    urgent: true,
    now: 2000,
  });

  await ctx.seed.wantedRun({
    item: 'bx-3',
    key: 'build/1',
    step: 'build',
    recipe: 'build-script',
    urgent: false,
    now: 4000,
  });

  await ctx.seed.wantedRun({
    item: 'bx-4',
    key: 'build/1',
    step: 'build',
    recipe: 'build-script',
    urgent: false,
    now: 3000,
  });

  const claimed = await claimNext({
    store: ctx.store,
    policy: ctx.policy,
    readWorkerPlugin: () => ({ plugin: 'agents', settings: {} }),
    now: 5000,
  });

  expect(claimed).toStrictEqual({
    kind: 'claimed',
    attemptId: expect.stringMatching(/^at_/u),
    item: 'bx-4',
    key: 'build/1',
    pool: 'builds',
  });
});

test('#claimNext writes attempt.claimed in its transaction', async () => {
  const ctx = await setupTest();

  await ctx.seed.wantedRun({
    item: 'bx-1',
    key: 'build/1',
    step: 'build',
    recipe: 'build-agent',
    urgent: true,
    now: 1000,
  });

  await claimNext({
    store: ctx.store,
    policy: ctx.policy,
    readWorkerPlugin: () => ({ plugin: 'agents', settings: {} }),
    now: Date.UTC(2026, 11, 8, 9, 30),
  });

  const facts = await ctx.readFacts();

  expect(facts).toStrictEqual([
    {
      sequence: 1,
      type: 'attempt.claimed',
      item: 'bx-1',
      at: '2026-12-08T09:30:00.000Z',
      version: 'v-hash-1',
      try: false,
      attempt: {
        itemType: 'bug',
        flow: 'fix',
        step: 'build',
        key: 'build/1',
        attemptId: expect.stringMatching(/^at_/u),
        attempt: 1,
      },
      with: {
        recipe: 'build-agent',
        recipeHash: 'rh-1',
        worker: 'agent',
        function: null,
        inputs: {},
        input: { spec: 'Fix the parser' },
      },
      seats: ['agent-sessions'],
      pool: 'builds',
    },
  ]);
});

test.each([
  {
    name: 'the worker plug-in settings as canonical JSON',
    settings: {
      'worker-agent-sdk': { skills: { source: 'acme/skills', ref: '4be1c0de' } },
      writing: { tone: 'plain' },
    },
    inputs: { 'worker-agent-sdk': '{"skills":{"ref":"4be1c0de","source":"acme/skills"}}' },
  },
  { name: 'nothing for a worker plug-in with no settings', settings: {}, inputs: {} },
])('#claimNext writes into the inputs of attempt.claimed $name', async (row) => {
  const ctx = await setupTest();

  await ctx.seed.wantedRun({
    item: 'bx-1',
    key: 'build/1',
    step: 'build',
    recipe: 'build-agent',
    urgent: true,
    now: 1000,
  });

  await claimNext({
    store: ctx.store,
    policy: ctx.policy,
    readWorkerPlugin: () => ({ plugin: 'worker-agent-sdk', settings: row.settings }),
    now: 2000,
  });

  const facts = await ctx.readFacts();

  expect(facts).toStrictEqual([
    expect.objectContaining({
      type: 'attempt.claimed',
      with: {
        recipe: 'build-agent',
        recipeHash: 'rh-1',
        worker: 'agent',
        function: null,
        inputs: row.inputs,
        input: { spec: 'Fix the parser' },
      },
    }),
  ]);
});

test('#claimNext writes no fact and no attempt when its transaction rolls back', async () => {
  const ctx = await setupTest();

  await ctx.seed.wantedRun({
    item: 'bx-1',
    key: 'build/1',
    step: 'build',
    recipe: 'build-agent',
    urgent: true,
    now: 1000,
  });

  const claimed = claimNext({
    store: ctx.rollingBackStore,
    policy: ctx.policy,
    readWorkerPlugin: () => ({ plugin: 'agents', settings: {} }),
    now: 2000,
  });

  await expect(claimed).rejects.toThrow('the transaction rolled back');

  expect({
    facts: await ctx.readFacts(),
    attempts: ctx.query('SELECT attempt_id FROM attempts'),
  }).toStrictEqual({ facts: [], attempts: [] });
});

test('#claimNext claims nothing while the limit blocks every waiting run', async () => {
  const ctx = await setupTest();

  await ctx.seed.wantedRun({
    item: 'bx-1',
    key: 'review/1',
    step: 'review',
    recipe: 'review-agent',
    urgent: false,
    now: 1000,
  });

  await claimNext({
    store: ctx.store,
    policy: ctx.policy,
    readWorkerPlugin: () => ({ plugin: 'agents', settings: {} }),
    now: 1500,
  });

  await ctx.seed.wantedRun({
    item: 'bx-2',
    key: 'build/1',
    step: 'build',
    recipe: 'build-agent',
    urgent: true,
    now: 2000,
  });

  const claimed = await claimNext({
    store: ctx.store,
    policy: ctx.policy,
    readWorkerPlugin: () => ({ plugin: 'agents', settings: {} }),
    now: 5000,
  });

  expect(claimed).toStrictEqual({
    kind: 'none',
    waiting: 1,
    blocked: [{ limit: 'agent-sessions', waiting: 1 }],
  });
});

test('#claimNext takes a waiting run first once an edit of its item lowers its sort key', async () => {
  const ctx = await setupTest();

  await ctx.seed.wantedRun({
    item: 'bx-1',
    key: 'build/1',
    step: 'build',
    recipe: 'build-script',
    urgent: false,
    now: 1000,
  });

  await ctx.seed.wantedRun({
    item: 'bx-2',
    key: 'build/1',
    step: 'build',
    recipe: 'build-script',
    urgent: false,
    now: 2000,
  });

  await ctx.store.withTransaction((transaction) => transaction.addChange('bx-2'));

  const wantedTimes = await ctx.store.withTransaction((transaction) =>
    transaction.readWantedTimes('bx-2'),
  );

  await writeEvaluation({
    store: ctx.store,
    item: 'bx-2',
    changes: 2,
    evaluation: buildMockStoredEvaluation(),
    waits: 'evaluated',
    wanted: ctx.collectRun({
      item: 'bx-2',
      key: 'build/1',
      step: 'build',
      recipe: 'build-script',
      urgent: true,
      wantedTimes,
      now: 3000,
    }),
  });

  const claimed = await claimNext({
    store: ctx.store,
    policy: ctx.policy,
    readWorkerPlugin: () => ({ plugin: 'agents', settings: {} }),
    now: 4000,
  });

  expect(claimed).toStrictEqual({
    kind: 'claimed',
    attemptId: expect.stringMatching(/^at_/u),
    item: 'bx-2',
    key: 'build/1',
    pool: 'builds',
  });
});

test('#collectWantedRuns keeps the first wanted time of a key wanted again after a claim', async () => {
  const ctx = await setupTest();

  await ctx.seed.wantedRun({
    item: 'bx-1',
    key: 'build/1',
    step: 'build',
    recipe: 'build-script',
    urgent: false,
    now: 10,
  });

  await claimNext({
    store: ctx.store,
    policy: ctx.policy,
    readWorkerPlugin: () => ({ plugin: 'agents', settings: {} }),
    now: 20,
  });

  const wantedTimes = await ctx.store.withTransaction((transaction) =>
    transaction.readWantedTimes('bx-1'),
  );

  const runs = ctx.collectRun({
    item: 'bx-1',
    key: 'build/1',
    step: 'build',
    recipe: 'build-script',
    urgent: false,
    wantedTimes,
    now: 30,
  });

  expect(runs).toStrictEqual([expect.objectContaining({ wantedAt: 10, sortKey: [1, 10] })]);
});

test('#writeEvaluation stores no wanted run for an item whose verdict is end', async () => {
  const ctx = await setupTest();

  await ctx.store.withTransaction((transaction) => transaction.addChange('bx-1'));

  await writeEvaluation({
    store: ctx.store,
    item: 'bx-1',
    changes: 1,
    evaluation: buildMockStoredEvaluation({ verdict: { kind: 'end', reason: 'done' } }),
    waits: 'evaluated',
    wanted: [buildMockWantedRun()],
  });

  const claimed = await claimNext({
    store: ctx.store,
    policy: ctx.policy,
    readWorkerPlugin: () => ({ plugin: 'agents', settings: {} }),
    now: 2000,
  });

  expect(claimed).toStrictEqual({ kind: 'none', waiting: 0, blocked: [] });
});

test('#writeEvaluation writes nothing when the change count moved', async () => {
  const ctx = await setupTest();

  await ctx.store.withTransaction(async (transaction) => {
    await transaction.addChange('bx-1');
    await transaction.addChange('bx-1');
  });

  const written = await writeEvaluation({
    store: ctx.store,
    item: 'bx-1',
    changes: 1,
    evaluation: buildMockStoredEvaluation(),
    waits: 'evaluated',
    wanted: [buildMockWantedRun()],
  });

  expect(written).toBe('changed');
});
