import { expect, test } from 'bun:test';
import { createSQLiteStore } from '../create-sqlite-store.ts';
import { createTestStoreDatabase } from './create-test-store-database.ts';

test('it opens a store that holds the migrated tables', async () => {
  const sqlite = await createTestStoreDatabase();

  const tables = sqlite
    .query(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'kysely_%' AND name NOT LIKE 'sqlite_%'",
    )
    .all();

  expect(tables).toIncludeSameMembers([
    { name: 'item_evaluations' },
    { name: 'wanted_runs' },
    { name: 'attempts' },
    { name: 'seats' },
    { name: 'history' },
    { name: 'pool_backoffs' },
    { name: 'outbox' },
    { name: 'outbox_cursors' },
    { name: 'items' },
    { name: 'versions' },
  ]);
});

test('it gives each call a store of its own', async () => {
  const first = await createTestStoreDatabase();
  const second = await createTestStoreDatabase();

  await createSQLiteStore(first).withTransaction((transaction) => transaction.addChange('bx-1'));

  expect(second.query('SELECT item FROM item_evaluations').all()).toStrictEqual([]);
});
