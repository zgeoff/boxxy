import { expect, test } from 'bun:test';
import { writeReporterDeliveries, writeSinkBatch } from '@boxxy/dispatch';
import { createScriptedReporter } from '@boxxy/dispatch/test-utils/create-scripted-reporter';
import { createScriptedSink } from '@boxxy/dispatch/test-utils/create-scripted-sink';
import { createSQLiteStore } from '../create-sqlite-store.ts';
import { createTestStoreDatabase } from '../test-utils/create-test-store-database.ts';

interface ReportSentSeed {
  readonly key: string;
  readonly reporter: string;
  readonly try: boolean;
}

async function setupTest() {
  const sqlite = await createTestStoreDatabase();

  const store = createSQLiteStore(sqlite);

  return {
    store,

    readFacts: () =>
      store.withTransaction((transaction) =>
        transaction.readFacts({ after: 0, through: null, limit: 100 }),
      ),

    readFactsHead: () => store.withTransaction((transaction) => transaction.readFactsHead()),

    readItemFacts: (item: string) =>
      store.withTransaction((transaction) => transaction.readItemFacts(item)),

    readCursor: (name: string) =>
      store.withTransaction((transaction) => transaction.readCursor({ kind: 'sink', name })),

    // the flow binds every fact it can to the channel `landed`
    readBindings: () => Promise.resolve([{ itemType: 'bug', settings: { channel: 'landed' } }]),

    seed: {
      // the item `bx-1` ended as merged
      itemEnded: () =>
        store.withTransaction((transaction) =>
          transaction.writeFact({
            fact: {
              type: 'item.ended',
              item: 'bx-1',
              version: 'v-hash-1',
              try: false,
              reason: 'merged',
              value: null,
            },
            at: 1000,
          }),
        ),

      // a person's retry of each key on the item `bx-1`, each in its own transaction
      retries: async (keys: readonly string[], at: number) => {
        for (const key of keys) {
          await store.withTransaction((transaction) =>
            transaction.writeFact({
              fact: {
                type: 'run.retried',
                item: 'bx-1',
                version: 'v-hash-1',
                try: false,
                key,
                by: 'owner',
              },
              at,
            }),
          );
        }
      },

      // the report `landed` that the item `bx-1` sent under each key
      reportsSent: async (reports: readonly ReportSentSeed[]) => {
        for (const report of reports) {
          await store.withTransaction((transaction) =>
            transaction.writeFact({
              fact: {
                type: 'report.sent',
                item: 'bx-1',
                version: 'v-hash-1',
                try: report.try,
                key: report.key,
                report: 'landed',
                value: { commit: '9f2c1ab' },
                reporter: report.reporter,
              },
              at: 1000,
            }),
          );
        }
      },
    },
  };
}

test("it reads an item's own facts, oldest first", async () => {
  const ctx = await setupTest();

  await ctx.seed.retries(['build/1', 'review/1'], 1000);

  await ctx.store.withTransaction((transaction) =>
    transaction.writeFact({
      fact: {
        type: 'run.retried',
        item: 'bx-2',
        version: 'v-hash-1',
        try: false,
        key: 'build/1',
        by: 'owner',
      },
      at: 1000,
    }),
  );

  const facts = await ctx.readItemFacts('bx-1');

  expect(facts.map((fact) => [fact.sequence, fact.item])).toStrictEqual([
    [1, 'bx-1'],
    [2, 'bx-1'],
  ]);
});

test('it reads the sequence of the newest fact, 0 for an empty outbox', async () => {
  const ctx = await setupTest();
  const empty = await ctx.readFactsHead();

  await ctx.seed.itemEnded();

  const second = await ctx.seed.itemEnded();

  expect({ empty, head: await ctx.readFactsHead() }).toStrictEqual({ empty: 0, head: second });
});

test('it reads back each fact with its sequence and its time as text', async () => {
  const ctx = await setupTest();

  await ctx.seed.retries(['build/1'], Date.UTC(2026, 11, 8, 9, 30));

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

test('it gives the next fact the next sequence after a write that rolled back', async () => {
  const ctx = await setupTest();

  await ctx.seed.retries(['build/1'], 1000);

  const rolledBack = ctx.store.withTransaction(async (transaction) => {
    await transaction.writeFact({
      fact: {
        type: 'run.retried',
        item: 'bx-1',
        version: 'v-hash-1',
        try: false,
        key: 'build/2',
        by: 'owner',
      },
      at: 2000,
    });

    throw new Error('the change failed');
  });

  await rolledBack.catch(() => {});

  await expect(rolledBack).rejects.toThrow('the change failed');

  await ctx.seed.retries(['build/3'], 3000);

  const facts = await ctx.readFacts();

  expect(facts).toStrictEqual([
    expect.objectContaining({ sequence: 1, key: 'build/1' }),
    expect.objectContaining({ sequence: 2, key: 'build/3' }),
  ]);
});

test('#writeSinkBatch sends a sink that answered retry the same batch again', async () => {
  const ctx = await setupTest();

  await ctx.seed.retries(['build/1', 'build/2'], 1000);

  const sink = createScriptedSink('telemetry', [{ kind: 'retry', reason: 'timeout' }]);

  await writeSinkBatch({ store: ctx.store, sink, batchSize: 10 });

  await ctx.seed.retries(['build/3'], 2000);

  await writeSinkBatch({ store: ctx.store, sink, batchSize: 10 });

  expect(sink.batches).toStrictEqual([
    [1, 2],
    [1, 2],
  ]);
});

test('#writeSinkBatch sends a batch the sink answered retry to whole after the batch size drops', async () => {
  const ctx = await setupTest();

  await ctx.seed.retries(['build/1', 'build/2'], 1000);

  const sink = createScriptedSink('telemetry', [{ kind: 'retry', reason: 'timeout' }]);

  await writeSinkBatch({ store: ctx.store, sink, batchSize: 10 });
  await writeSinkBatch({ store: ctx.store, sink, batchSize: 1 });

  expect(sink.batches).toStrictEqual([
    [1, 2],
    [1, 2],
  ]);
});

test('#writeSinkBatch moves a sink past the batch it stored', async () => {
  const ctx = await setupTest();

  await ctx.seed.retries(['build/1', 'build/2'], 1000);

  const sink = createScriptedSink('telemetry', [{ kind: 'retry', reason: 'timeout' }]);

  await writeSinkBatch({ store: ctx.store, sink, batchSize: 10 });
  await writeSinkBatch({ store: ctx.store, sink, batchSize: 10 });

  await ctx.seed.retries(['build/3'], 2000);

  const sent = await writeSinkBatch({ store: ctx.store, sink, batchSize: 10 });

  expect({ sent, batches: sink.batches }).toStrictEqual({
    sent: { kind: 'stored', through: 3 },
    batches: [[1, 2], [1, 2], [3]],
  });
});

test('#writeSinkBatch gives every sink the facts in sequence order', async () => {
  const ctx = await setupTest();

  await ctx.seed.retries(['build/1', 'build/2', 'build/3', 'build/4', 'build/5'], 1000);

  const telemetry = createScriptedSink('telemetry', []);
  const traces = createScriptedSink('traces', [{ kind: 'retry', reason: 'busy' }]);

  for (const sink of [telemetry, traces, telemetry, traces, telemetry, traces, traces]) {
    await writeSinkBatch({ store: ctx.store, sink, batchSize: 2 });
  }

  expect({ telemetry: telemetry.batches, traces: traces.batches }).toStrictEqual({
    telemetry: [[1, 2], [3, 4], [5]],
    traces: [[1, 2], [1, 2], [3, 4], [5]],
  });
});

test('#writeSinkBatch answers idle once the sink holds every fact', async () => {
  const ctx = await setupTest();

  await ctx.seed.retries(['build/1'], 1000);

  const sink = createScriptedSink('telemetry', []);

  await writeSinkBatch({ store: ctx.store, sink, batchSize: 10 });

  const sent = await writeSinkBatch({ store: ctx.store, sink, batchSize: 10 });

  expect(sent).toStrictEqual({ kind: 'idle' });
});

test('#writeSinkBatch stops a sink that refused a batch at its first sequence', async () => {
  const ctx = await setupTest();

  await ctx.seed.retries(['build/1'], 1000);

  const sink = createScriptedSink('telemetry', [
    { kind: 'stored' },
    { kind: 'refused-batch', status: 422, reason: 'unknown envelope version' },
  ]);

  await writeSinkBatch({ store: ctx.store, sink, batchSize: 10 });

  await ctx.seed.retries(['build/2', 'build/3'], 2000);

  const sent = await writeSinkBatch({ store: ctx.store, sink, batchSize: 10 });

  expect(sent).toStrictEqual({
    kind: 'stopped',
    sequence: 2,
    status: 422,
    reason: 'unknown envelope version',
  });
});

test('#writeSinkBatch keeps the cursor of a sink that refused a batch', async () => {
  const ctx = await setupTest();

  await ctx.seed.retries(['build/1'], 1000);

  const sink = createScriptedSink('telemetry', [
    { kind: 'stored' },
    { kind: 'refused-sink', status: 401, reason: 'token expired' },
  ]);

  await writeSinkBatch({ store: ctx.store, sink, batchSize: 10 });

  await ctx.seed.retries(['build/2'], 2000);

  await writeSinkBatch({ store: ctx.store, sink, batchSize: 10 });

  const cursor = await ctx.readCursor('telemetry');

  expect(cursor).toStrictEqual({ sequence: 1, retryThrough: null });
});

test('#writeReporterDeliveries delivers each report sent to the reporter, with its binding', async () => {
  const ctx = await setupTest();

  await ctx.seed.retries(['build/1'], 1000);
  await ctx.seed.reportsSent([{ key: 'landed', reporter: 'chat-message', try: false }]);

  const reporter = createScriptedReporter([]);

  const sent = await writeReporterDeliveries({
    store: ctx.store,
    reporter,
    readBindings: ctx.readBindings,
    batchSize: 10,
  });

  expect({ sent, deliveries: reporter.deliveries }).toStrictEqual({
    sent: { kind: 'passed', through: 2 },
    deliveries: [
      {
        delivery: {
          kind: 'report',
          sequence: 2,
          item: 'bx-1',
          itemType: 'bug',
          key: 'landed',
          report: 'landed',
          value: { commit: '9f2c1ab' },
        },
        settings: { channel: 'landed' },
      },
    ],
  });
});

test('#writeReporterDeliveries passes a report of a try, and one sent to another reporter', async () => {
  const ctx = await setupTest();

  await ctx.seed.reportsSent([
    { key: 'landed', reporter: 'chat-message', try: true },
    { key: 'landed', reporter: 'pager', try: false },
  ]);

  const reporter = createScriptedReporter([]);

  const sent = await writeReporterDeliveries({
    store: ctx.store,
    reporter,
    readBindings: ctx.readBindings,
    batchSize: 10,
  });

  expect({ sent, deliveries: reporter.deliveries }).toStrictEqual({
    sent: { kind: 'passed', through: 2 },
    deliveries: [],
  });
});

test('#writeReporterDeliveries delivers a delivery the reporter answered retry to again', async () => {
  const ctx = await setupTest();

  await ctx.seed.reportsSent([
    { key: 'go-ahead/9f2c', reporter: 'chat-message', try: false },
    { key: 'landed', reporter: 'chat-message', try: false },
  ]);

  const reporter = createScriptedReporter([
    { kind: 'delivered' },
    { kind: 'retry', reason: 'rate limited' },
  ]);

  const input = { store: ctx.store, reporter, readBindings: ctx.readBindings, batchSize: 10 };
  const sent = [await writeReporterDeliveries(input), await writeReporterDeliveries(input)];

  expect({ sent, deliveries: reporter.deliveries }).toStrictEqual({
    sent: [
      { kind: 'retry', sequence: 2, reason: 'rate limited' },
      { kind: 'passed', through: 2 },
    ],
    deliveries: [
      expect.objectContaining({ delivery: expect.objectContaining({ key: 'go-ahead/9f2c' }) }),
      expect.objectContaining({ delivery: expect.objectContaining({ key: 'landed' }) }),
      expect.objectContaining({ delivery: expect.objectContaining({ key: 'landed' }) }),
    ],
  });
});

test('#writeReporterDeliveries stops a reporter that refused a delivery at its sequence', async () => {
  const ctx = await setupTest();

  await ctx.seed.reportsSent([{ key: 'landed', reporter: 'chat-message', try: false }]);

  const reporter = createScriptedReporter([{ kind: 'refused', reason: 'channel archived' }]);

  const sent = await writeReporterDeliveries({
    store: ctx.store,
    reporter,
    readBindings: ctx.readBindings,
    batchSize: 10,
  });

  expect(sent).toStrictEqual({ kind: 'stopped', sequence: 1, reason: 'channel archived' });
});

test('#writeReporterDeliveries delivers a fact once for each binding the flow gives the reporter', async () => {
  const ctx = await setupTest();

  await ctx.seed.itemEnded();

  const reporter = createScriptedReporter([]);

  const sent = await writeReporterDeliveries({
    store: ctx.store,
    reporter,
    readBindings: () =>
      Promise.resolve([
        { itemType: 'bug', settings: { channel: 'builds' } },
        { itemType: 'bug', settings: { channel: 'operations' } },
      ]),
    batchSize: 10,
  });

  expect({
    sent,
    settings: reporter.deliveries.map((delivered) => delivered.settings),
  }).toStrictEqual({
    sent: { kind: 'passed', through: 1 },
    settings: [{ channel: 'builds' }, { channel: 'operations' }],
  });
});
