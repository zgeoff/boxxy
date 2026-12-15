import { expect, test } from 'bun:test';
import { createSQLiteStore } from '@boxxy/store-sqlite';
import { createTestStoreDatabase } from '@boxxy/store-sqlite/test-utils/create-test-store-database';
import { createAwaitingFeed } from './create-awaiting-feed.ts';

async function setupTest() {
  const sqlite = await createTestStoreDatabase();

  return { feed: createAwaitingFeed(createSQLiteStore(sqlite)) };
}

test('it ends a watch that waits for a change once its signal aborts', async () => {
  const ctx = await setupTest();

  const abort = new AbortController();

  const watch = ctx.feed.createWatch(abort.signal);
  const next = watch.next();

  abort.abort();

  const ended = await next;

  expect(ended).toStrictEqual({ done: true, value: undefined });
});

test('it ends a watch that waits for a change once the feed closes', async () => {
  const ctx = await setupTest();

  const watch = ctx.feed.createWatch(new AbortController().signal);
  const next = watch.next();

  ctx.feed.close();

  const ended = await next;

  expect(ended).toStrictEqual({ done: true, value: undefined });
});

test('it ends at once a watch that starts after the feed closes', async () => {
  const ctx = await setupTest();

  ctx.feed.close();

  const watch = ctx.feed.createWatch(new AbortController().signal);

  const ended = await watch.next();

  expect(ended).toStrictEqual({ done: true, value: undefined });
});
