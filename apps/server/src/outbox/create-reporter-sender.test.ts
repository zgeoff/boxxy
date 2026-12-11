import { expect, test } from 'bun:test';
import { createScriptedReporter } from '@boxxy/dispatch/test-utils/create-scripted-reporter';
import { createSQLiteStore } from '@boxxy/store-sqlite';
import { createTestStoreDatabase } from '@boxxy/store-sqlite/test-utils/create-test-store-database';
import { createReporterSender } from './create-reporter-sender.ts';

async function setupTest() {
  const sqlite = await createTestStoreDatabase();

  const store = createSQLiteStore(sqlite);

  return {
    store,
    writeReportSent: () =>
      store.withTransaction((transaction) =>
        transaction.writeFact({
          fact: {
            type: 'report.sent',
            item: 'memo/1',
            version: 'v-hash-1',
            try: false,
            key: 'status/1',
            report: 'status',
            value: { text: 'Stamped.' },
            reporter: 'chat-message',
          },
          at: 1000,
        }),
      ),
  };
}

test('it offers a refused reporter nothing more', async () => {
  const ctx = await setupTest();

  const reporter = createScriptedReporter([{ kind: 'refused', reason: 'the channel is gone' }]);

  const sender = createReporterSender({
    store: ctx.store,
    reporters: [reporter],
    readBindings: () => Promise.resolve([{ itemType: 'memo', settings: { channel: 'memos' } }]),
    batchSize: 10,
  });

  await ctx.writeReportSent();

  const first = await sender.runPass();
  const second = await sender.runPass();

  expect({ first, second, offered: reporter.deliveries.length }).toStrictEqual({
    first: new Map([
      ['chat-message', { kind: 'stopped', sequence: 1, reason: 'the channel is gone' }],
    ]),
    second: new Map(),
    offered: 1,
  });
});

test("it answers failed when it can't read the bindings, and offers the fact again next pass", async () => {
  const ctx = await setupTest();

  const reporter = createScriptedReporter([]);
  const reads = [Promise.reject(new Error('the server no longer keeps the version v-hash-1'))];

  const sender = createReporterSender({
    store: ctx.store,
    reporters: [reporter],
    readBindings: () =>
      reads.shift() ?? Promise.resolve([{ itemType: 'memo', settings: { channel: 'memos' } }]),
    batchSize: 10,
  });

  await ctx.writeReportSent();

  const first = await sender.runPass();
  const second = await sender.runPass();

  expect({ first, second }).toStrictEqual({
    first: new Map([
      [
        'chat-message',
        { kind: 'failed', reason: 'the server no longer keeps the version v-hash-1' },
      ],
    ]),
    second: new Map([['chat-message', { kind: 'passed', through: 1 }]]),
  });
});

test('it answers failed when reading the bindings throws a value with no string form', async () => {
  const ctx = await setupTest();

  const reporter = createScriptedReporter([]);

  const sender = createReporterSender({
    store: ctx.store,
    reporters: [reporter],
    readBindings: () => {
      throw Object.create(null);
    },
    batchSize: 10,
  });

  await ctx.writeReportSent();

  const sent = await sender.runPass();

  expect(sent).toStrictEqual(
    new Map([['chat-message', { kind: 'failed', reason: 'a thrown value with no string form' }]]),
  );
});
