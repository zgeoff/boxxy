import { expect, test } from 'bun:test';
import { claimNext } from '@boxxy/dispatch';
import { definePool } from '@boxxy/kit';
import { createSQLiteStore } from '../create-sqlite-store.ts';
import { createTestStoreDatabase } from './create-test-store-database.ts';
import { seedOpenItems } from './seed-open-items.ts';
import { seedWantedRunAgain } from './seed-wanted-run-again.ts';

async function setupTest() {
  const sqlite = await createTestStoreDatabase();

  const store = createSQLiteStore(sqlite);

  return {
    store,
    claimNext: () =>
      claimNext({
        store,
        policy: { limits: [], pools: [definePool({ name: 'all', takes: {}, order: () => [] })] },
        readWorkerPlugin: () => ({ plugin: 'agents', settings: {} }),
        now: 2000,
      }),
    readWantedRuns: () => store.withTransaction((transaction) => transaction.readWantedRuns()),
  };
}

test('it makes a claimed item want a fresh run again', async () => {
  const ctx = await setupTest();

  await seedOpenItems(ctx.store, { items: 1, wanted: 1 });

  await ctx.claimNext();

  await seedWantedRunAgain(ctx.store, { item: 'bx-0', wantedAt: 3000 });

  const runs = await ctx.readWantedRuns();

  expect(runs).toStrictEqual([
    expect.objectContaining({ item: 'bx-0', key: 'build/1', wantedAt: 3000, stale: false }),
  ]);
});
