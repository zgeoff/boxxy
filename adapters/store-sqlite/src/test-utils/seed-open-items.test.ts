import { expect, test } from 'bun:test';
import { createSQLiteStore } from '../create-sqlite-store.ts';
import { createTestStoreDatabase } from './create-test-store-database.ts';
import { seedOpenItems } from './seed-open-items.ts';

async function setupTest() {
  const sqlite = await createTestStoreDatabase();

  const store = createSQLiteStore(sqlite);

  return {
    store,
    readWantedRuns: () => store.withTransaction((transaction) => transaction.readWantedRuns()),
    readChanges: (item: string) =>
      store.withTransaction((transaction) => transaction.readChanges(item)),
  };
}

test('it gives the first items one fresh wanted run each', async () => {
  const ctx = await setupTest();

  await seedOpenItems(ctx.store, { items: 3, wanted: 2 });

  const runs = await ctx.readWantedRuns();

  expect(runs.map((run) => [run.item, run.stale])).toIncludeSameMembers([
    ['bx-0', false],
    ['bx-1', false],
  ]);
});

test('it counts every item it files', async () => {
  const ctx = await setupTest();

  await seedOpenItems(ctx.store, { items: 3, wanted: 2 });

  const changes = await ctx.readChanges('bx-2');

  expect(changes).toBe(1);
});
