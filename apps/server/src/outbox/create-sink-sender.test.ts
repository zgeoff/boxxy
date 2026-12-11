import { expect, test } from 'bun:test';
import { createScriptedSink } from '@boxxy/dispatch/test-utils/create-scripted-sink';
import { createSQLiteStore } from '@boxxy/store-sqlite';
import { createTestStoreDatabase } from '@boxxy/store-sqlite/test-utils/create-test-store-database';
import { createFakeClock } from '@zgeoff/testing/clock';
import { writeCallRefused } from '../calls/write-call-refused.ts';
import { createSinkSender } from './create-sink-sender.ts';

async function setupTest() {
  const sqlite = await createTestStoreDatabase();

  const store = createSQLiteStore(sqlite);

  return {
    store,
    writeRefusedCall: () =>
      writeCallRefused({
        store,
        clock: createFakeClock({ startMs: 1000 }),
        version: '',
        refused: {
          name: 'item.send',
          caller: 'lead-agent',
          target: { item: 'item-412' },
          reason: 'only the owner sends messages',
        },
      }),
  };
}

test('it answers retry for a sink that throws, and the other sinks go on', async () => {
  const ctx = await setupTest();

  const throwing = {
    name: 'warehouse',
    send: () => Promise.reject(new Error('the socket closed')),
  };

  const storing = createScriptedSink('jsonl-file', []);

  const sender = createSinkSender({
    store: ctx.store,
    sinks: [throwing, storing],
    batchSize: 10,
  });

  await ctx.writeRefusedCall();

  const sent = await sender.runPass();

  expect(sent).toStrictEqual(
    new Map([
      ['warehouse', { kind: 'retry', reason: 'the socket closed' }],
      ['jsonl-file', { kind: 'stored', through: 1 }],
    ]),
  );
});

test('it sends a refused sink nothing more, and the other sinks go on', async () => {
  const ctx = await setupTest();

  const refusing = createScriptedSink('warehouse', [
    { kind: 'refused-sink', status: 401, reason: 'the token expired' },
  ]);

  const storing = createScriptedSink('jsonl-file', []);

  const sender = createSinkSender({
    store: ctx.store,
    sinks: [refusing, storing],
    batchSize: 10,
  });

  await ctx.writeRefusedCall();
  await sender.runPass();
  await ctx.writeRefusedCall();

  const sent = await sender.runPass();

  expect({ sent, refused: refusing.batches, stored: storing.batches }).toStrictEqual({
    sent: new Map([['jsonl-file', { kind: 'stored', through: 2 }]]),
    refused: [[1]],
    stored: [[1], [2]],
  });
});

test('it answers retry for a sink that throws a value with no string form, and the other sinks go on', async () => {
  const ctx = await setupTest();

  const throwing = {
    name: 'warehouse',
    send: () => {
      throw Object.create(null);
    },
  };

  const storing = createScriptedSink('jsonl-file', []);

  const sender = createSinkSender({
    store: ctx.store,
    sinks: [throwing, storing],
    batchSize: 10,
  });

  await ctx.writeRefusedCall();

  const sent = await sender.runPass();

  expect(sent).toStrictEqual(
    new Map([
      ['warehouse', { kind: 'retry', reason: 'a thrown value with no string form' }],
      ['jsonl-file', { kind: 'stored', through: 1 }],
    ]),
  );
});
