import { expect, test } from 'bun:test';
import { createSQLiteStore } from '../create-sqlite-store.ts';
import { createTestStoreDatabase } from './create-test-store-database.ts';
import { seedLostAttempt } from './seed-lost-attempt.ts';
import { seedOpenItems } from './seed-open-items.ts';

async function setupTest() {
  const sqlite = await createTestStoreDatabase();

  const store = createSQLiteStore(sqlite);

  return {
    store,
    readReturns: (item: string) =>
      store.withTransaction((transaction) => transaction.readReturns(item)),
  };
}

test('it returns the claimed attempt of an item as lost', async () => {
  const ctx = await setupTest();

  await seedOpenItems(ctx.store, { items: 1, wanted: 1 });
  await seedLostAttempt(ctx.store, 2000);

  const returns = await ctx.readReturns('bx-0');

  expect(returns).toStrictEqual({
    'build/1': { lostCount: 1, lastReason: 'lost', lastDetail: null },
  });
});
