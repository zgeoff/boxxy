import { expect, test } from 'bun:test';
import { heapStats } from 'bun:jsc';
import { buildMockStoredItem } from '@boxxy/dispatch/test-utils/build-mock-stored-item';
import { createSQLiteStore } from '@boxxy/store-sqlite';
import { createTestStoreDatabase } from '@boxxy/store-sqlite/test-utils/create-test-store-database';
import { waitFor } from '@zgeoff/testing';
import { createEndedFeed } from './create-ended-feed.ts';

async function setupTest() {
  const sqlite = await createTestStoreDatabase();

  const store = createSQLiteStore(sqlite);
  const reads = { count: 0 };

  const endItem = (key: string) =>
    store.withTransaction(async (transaction) => {
      const { ended: _ended, ...item } = buildMockStoredItem({ key });

      await transaction.writeItem(item);

      await transaction.writeFact({
        fact: {
          type: 'item.ended',
          item: key,
          version: 'v-hash-1',
          try: false,
          reason: 'merged',
          value: null,
        },
        at: 1000,
      });
    });

  // the store with a count of the reads of the record and a head that cannot be read
  const counted = {
    ...store,
    withTransaction: <T>(work: Parameters<typeof store.withTransaction<T>>[0]) =>
      store.withTransaction((transaction) =>
        work({
          ...transaction,
          readFacts: (read) => {
            reads.count += 1;

            return transaction.readFacts(read);
          },
          readFactsHead: () => Promise.reject(new Error('head unavailable')),
        }),
      ),
  };

  return {
    endItem,
    reads,
    feed: createEndedFeed(store),
    countedFeed: createEndedFeed(counted),
  };
}

test('it holds no more promise reactions after many idle polls than before them', async () => {
  const ctx = await setupTest();

  const controller = new AbortController();

  const watch = await ctx.feed.createWatch(controller.signal, 0);

  const pending = watch.next();
  const polls = 3000;

  Bun.gc(true);

  const before = Object.entries(heapStats().objectTypeCounts)
    .filter(([name]) => name.includes('PromiseReaction'))
    .reduce((total, entry) => total + entry[1], 0);

  for (let poll = 0; poll < polls; poll += 1) {
    await ctx.feed.runRead();
  }

  Bun.gc(true);

  const after = Object.entries(heapStats().objectTypeCounts)
    .filter(([name]) => name.includes('PromiseReaction'))
    .reduce((total, entry) => total + entry[1], 0);

  controller.abort();

  const result = await pending;

  expect({ result, grew: after - before < 10 }).toStrictEqual({
    result: { done: true, value: undefined },
    grew: true,
  });
});

test('it yields no buffered ending once the feed closes', async () => {
  const ctx = await setupTest();

  await ctx.endItem('memo-1');
  await ctx.endItem('memo-2');

  const watch = await ctx.feed.createWatch(new AbortController().signal, 0);
  const first = await watch.next();

  ctx.feed.close();

  const second = await watch.next();

  expect([first.done, second]).toStrictEqual([false, { done: true, value: undefined }]);
});

test('it starts a watch that resumes from a sequence without reading the head of the record', async () => {
  const ctx = await setupTest();

  await ctx.endItem('memo-1');

  const watch = await ctx.countedFeed.createWatch(new AbortController().signal, 0);
  const first = await watch.next();

  await waitFor(() => {
    expect(ctx.reads.count).toBeGreaterThan(0);
  });

  expect(first).toStrictEqual({
    done: false,
    value: expect.objectContaining({ kind: 'ended', item: 'memo-1', reason: 'merged' }),
  });
});
