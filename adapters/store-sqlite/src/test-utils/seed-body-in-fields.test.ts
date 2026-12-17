import { expect, test } from 'bun:test';
import { buildMockStoredItem } from '@boxxy/dispatch/test-utils/build-mock-stored-item';
import { createSQLiteStore } from '../create-sqlite-store.ts';
import { createTestStoreDatabase } from './create-test-store-database.ts';
import { seedBodyInFields } from './seed-body-in-fields.ts';

async function setupTest() {
  const sqlite = await createTestStoreDatabase();

  const store = createSQLiteStore(sqlite);

  return {
    sqlite,
    writeItem: (key: string) =>
      store.withTransaction((transaction) =>
        transaction.writeItem(buildMockStoredItem({ key, fields: { repo: 'acme/web' } })),
      ),
    readItem: (key: string) => store.withTransaction((transaction) => transaction.readItem(key)),
  };
}

test('it adds a body key to the stored fields of the item, beside its other fields', async () => {
  const ctx = await setupTest();

  await ctx.writeItem('bx-1');

  seedBodyInFields(ctx.sqlite, { item: 'bx-1', body: 'The parser drops a quote.' });

  const item = await ctx.readItem('bx-1');

  expect(item).toStrictEqual(
    buildMockStoredItem({
      key: 'bx-1',
      fields: { repo: 'acme/web', body: 'The parser drops a quote.' },
    }),
  );
});
