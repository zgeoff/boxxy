import { expect, test } from 'bun:test';
import { buildMockStoredEvaluation } from '@boxxy/dispatch/test-utils/build-mock-stored-evaluation';
import { buildMockStoredItem } from '@boxxy/dispatch/test-utils/build-mock-stored-item';
import { createSQLiteStore } from '@boxxy/store-sqlite';
import { createTestStoreDatabase } from '@boxxy/store-sqlite/test-utils/create-test-store-database';
import { createAwaitingFeed } from './create-awaiting-feed.ts';

async function setupTest() {
  const sqlite = await createTestStoreDatabase();

  const store = createSQLiteStore(sqlite);

  return { store, createFeed: () => createAwaitingFeed(store) };
}

test('it streams waiting then stopped to a watch started before any pass for a wait that ends before the first pass', async () => {
  const ctx = await setupTest();

  await ctx.store.withTransaction(async (transaction) => {
    const { ended: _ended, ...item } = buildMockStoredItem({ key: 'memo-1' });

    await transaction.writeItem(item);

    await transaction.writeEvaluation({
      item: 'memo-1',
      changes: 1,
      evaluation: buildMockStoredEvaluation({ awaits: ['approve'] }),
      waits: 'evaluated',
      wanted: [],
    });
  });

  const feed = await ctx.createFeed();

  const watch = feed.createWatch(new AbortController().signal);

  await ctx.store.withTransaction((transaction) =>
    transaction.writeItemEnd({ key: 'memo-1', reason: 'Closed.', value: null }),
  );

  await feed.runRead();

  const events = [await watch.next(), await watch.next()];

  expect(events).toStrictEqual([
    {
      done: false,
      value: { kind: 'waiting', item: 'memo-1', message: 'approve', report: null },
    },
    { done: false, value: { kind: 'stopped', item: 'memo-1', message: 'approve' } },
  ]);
});

test('it hands a watch that fell behind the net change since its last read, with no wait that began and ended meanwhile', async () => {
  const ctx = await setupTest();
  const feed = await ctx.createFeed();

  const watch = feed.createWatch(new AbortController().signal);

  await ctx.store.withTransaction(async (transaction) => {
    const { ended: _ended, ...item } = buildMockStoredItem({ key: 'memo-1' });

    await transaction.writeItem(item);

    await transaction.writeEvaluation({
      item: 'memo-1',
      changes: 1,
      evaluation: buildMockStoredEvaluation({ awaits: ['approve'] }),
      waits: 'evaluated',
      wanted: [],
    });
  });

  await feed.runRead();

  await ctx.store.withTransaction((transaction) =>
    transaction.writeItemEnd({ key: 'memo-1', reason: 'Closed.', value: null }),
  );

  await feed.runRead();

  await ctx.store.withTransaction(async (transaction) => {
    const { ended: _ended, ...item } = buildMockStoredItem({ key: 'memo-2' });

    await transaction.writeItem(item);

    await transaction.writeEvaluation({
      item: 'memo-2',
      changes: 1,
      evaluation: buildMockStoredEvaluation({ awaits: ['approve'] }),
      waits: 'evaluated',
      wanted: [],
    });
  });

  await feed.runRead();

  const event = await watch.next();

  expect(event).toStrictEqual({
    done: false,
    value: { kind: 'waiting', item: 'memo-2', message: 'approve', report: null },
  });
});

test('it ends a watch that waits for a change once its signal aborts', async () => {
  const ctx = await setupTest();
  const feed = await ctx.createFeed();

  const abort = new AbortController();

  const watch = feed.createWatch(abort.signal);
  const next = watch.next();

  abort.abort();

  const ended = await next;

  expect(ended).toStrictEqual({ done: true, value: undefined });
});

test('it ends a watch that waits for a change once the feed closes', async () => {
  const ctx = await setupTest();
  const feed = await ctx.createFeed();

  const watch = feed.createWatch(new AbortController().signal);
  const next = watch.next();

  feed.close();

  const ended = await next;

  expect(ended).toStrictEqual({ done: true, value: undefined });
});

test('it ends at once a watch that starts after the feed closes', async () => {
  const ctx = await setupTest();
  const feed = await ctx.createFeed();

  feed.close();

  const watch = feed.createWatch(new AbortController().signal);

  const ended = await watch.next();

  expect(ended).toStrictEqual({ done: true, value: undefined });
});
