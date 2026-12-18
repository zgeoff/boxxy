import { expect, test } from 'bun:test';
import { createSQLiteStore } from '../create-sqlite-store.ts';
import { createTestStoreDatabase } from './create-test-store-database.ts';
import { seedOpenItems } from './seed-open-items.ts';
import { seedReturnedAttempt } from './seed-returned-attempt.ts';

async function setupTest() {
  const sqlite = await createTestStoreDatabase();

  const store = createSQLiteStore(sqlite);

  return {
    store,
    readReturns: (item: string) =>
      store.withTransaction((transaction) => transaction.readReturns(item)),
  };
}

test('it returns the claimed attempt of an item with the reason host-unavailable', async () => {
  const ctx = await setupTest();

  await seedOpenItems(ctx.store, { items: 1, wanted: 1 });
  await seedReturnedAttempt(ctx.store, { nowMs: 2000 });

  const returns = await ctx.readReturns('bx-0');

  expect(returns).toStrictEqual({ 'build/1': { count: 1, lastReason: 'host-unavailable' } });
});
