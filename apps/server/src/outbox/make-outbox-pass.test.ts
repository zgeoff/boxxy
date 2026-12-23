import { expect, test } from 'bun:test';
import { buildMockStoredItem } from '@boxxy/dispatch/test-utils/build-mock-stored-item';
import { buildMockVersion } from '@boxxy/dispatch/test-utils/build-mock-version';
import { createScriptedReporter } from '@boxxy/dispatch/test-utils/create-scripted-reporter';
import { createSQLiteStore } from '@boxxy/store-sqlite';
import { createTestStoreDatabase } from '@boxxy/store-sqlite/test-utils/create-test-store-database';
import { makeBindingsReader } from './make-bindings-reader.ts';
import { makeOutboxPass } from './make-outbox-pass.ts';

async function setupTest() {
  const sqlite = await createTestStoreDatabase();

  const store = createSQLiteStore(sqlite);
  const mockVersion = buildMockVersion();
  const reporter = createScriptedReporter([]);
  const logs: string[] = [];

  const log = (line: string): void => {
    logs.push(line);
  };

  // the one version the server has loaded, whose flow tells the reporter of each item that ends
  const loaded = {
    ...mockVersion,
    hash: 'v-loaded',
    manifest: {
      ...mockVersion.manifest,
      reporters: [
        {
          flow: 'fix',
          report: 'item.ended',
          reporter: 'chat-message',
          settings: { channel: 'bugs' },
        },
      ],
    },
  };

  const runPass = makeOutboxPass({
    store,
    sinks: [],
    reporters: [reporter],
    readBindings: makeBindingsReader({
      store,
      findVersion: (hash) => (hash === loaded.hash ? loaded : null),
      log,
    }),
    batchSize: 10,
    log,
  });

  return {
    reporter,
    logs,
    runPass,
    writeVersion: (hash: string) =>
      store.withTransaction((transaction) =>
        transaction.writeLiveVersion({ hash, bundle: new Uint8Array(), files: new Map() }),
      ),
    seed: {
      // an item that ended under the version
      endedItem: (key: string, version: string) =>
        store.withTransaction(async (transaction) => {
          await transaction.writeItem(buildMockStoredItem({ key }));

          await transaction.writeFact({
            fact: {
              type: 'item.ended',
              item: key,
              version,
              try: false,
              reason: 'merged',
              value: null,
            },
            at: 1000,
          });
        }),
    },
  };
}

test('it passes the facts of a version the server no longer keeps, and delivers the next one', async () => {
  const ctx = await setupTest();

  await ctx.seed.endedItem('bx-1', 'v-removed');
  await ctx.seed.endedItem('bx-2', 'v-removed');
  await ctx.seed.endedItem('bx-3', 'v-loaded');
  await ctx.runPass();

  expect({
    delivered: ctx.reporter.deliveries,
    logs: ctx.logs,
  }).toStrictEqual({
    delivered: [
      {
        delivery: {
          kind: 'fact',
          fact: {
            type: 'item.ended',
            item: 'bx-3',
            version: 'v-loaded',
            try: false,
            reason: 'merged',
            value: null,
            sequence: 3,
            at: '1970-01-01T00:00:01.000Z',
          },
        },
        settings: { channel: 'bugs' },
      },
    ],
    logs: [
      "the server no longer keeps the version v-removed, so it sends the reporter chat-message no more of that version's facts",
    ],
  });
});

test('it waits before a fact of a saved version that did not load', async () => {
  const ctx = await setupTest();

  await ctx.writeVersion('v-broken');
  await ctx.seed.endedItem('bx-1', 'v-broken');
  await ctx.seed.endedItem('bx-2', 'v-loaded');
  await ctx.runPass();

  expect({ delivered: ctx.reporter.deliveries, logs: ctx.logs }).toStrictEqual({
    delivered: [],
    logs: [
      "the server couldn't read what to deliver to the reporter chat-message: the server has not loaded the version v-broken; it tries again each pass",
    ],
  });
});
