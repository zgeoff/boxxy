import { expect, test } from 'bun:test';
import { createSQLiteStore } from '../create-sqlite-store.ts';
import { createTestStoreDatabase } from './create-test-store-database.ts';
import { seedOpenItems } from './seed-open-items.ts';
import { seedStartingAttempt } from './seed-starting-attempt.ts';

async function setupTest() {
  const sqlite = await createTestStoreDatabase();

  const store = createSQLiteStore(sqlite);

  return {
    store,
    readOpenAttempts: () => store.withTransaction((transaction) => transaction.readOpenAttempts()),
  };
}

test('it claims the wanted run of an item as a starting attempt', async () => {
  const ctx = await setupTest();

  await seedOpenItems(ctx.store, { items: 1, wanted: 1 });

  const attemptId = await seedStartingAttempt(ctx.store, 2000);
  const attempts = await ctx.readOpenAttempts();

  expect(attempts).toStrictEqual([
    expect.objectContaining({
      attemptId,
      item: 'bx-0',
      key: 'build/1',
      state: 'starting',
      claimedAt: 2000,
    }),
  ]);
});
