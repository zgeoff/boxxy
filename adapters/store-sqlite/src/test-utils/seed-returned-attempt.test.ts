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

test.each([
  {
    reason: 'not-now' as const,
    returns: { lostCount: 0, lastReason: 'not-now' as const, lastDetail: 'the host is down' },
  },
  {
    reason: 'lost' as const,
    returns: { lostCount: 1, lastReason: 'lost' as const, lastDetail: null },
  },
])('it returns the claimed attempt of an item as $reason', async (row) => {
  const ctx = await setupTest();

  await seedOpenItems(ctx.store, { items: 1, wanted: 1 });
  await seedReturnedAttempt(ctx.store, { nowMs: 2000, reason: row.reason });

  const returns = await ctx.readReturns('bx-0');

  expect(returns).toStrictEqual({ 'build/1': row.returns });
});
