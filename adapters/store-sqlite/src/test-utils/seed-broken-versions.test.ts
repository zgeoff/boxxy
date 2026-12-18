import { expect, test } from 'bun:test';
import { createSQLiteStore } from '../create-sqlite-store.ts';
import { createTestStoreDatabase } from './create-test-store-database.ts';
import { seedBrokenVersions } from './seed-broken-versions.ts';

async function setupTest() {
  const sqlite = await createTestStoreDatabase();

  const store = createSQLiteStore(sqlite);

  return {
    sqlite,
    writeLiveVersion: (hash: string) =>
      store.withTransaction((transaction) =>
        transaction.writeLiveVersion({
          hash,
          bundle: new TextEncoder().encode(`bundle of ${hash}`),
          files: new Map(),
        }),
      ),
    readBundles: async () => {
      const kept = await store.withTransaction((transaction) => transaction.readKeptVersions([]));

      return kept.map((each) => new TextDecoder().decode(each.version.bundle));
    },
  };
}

test('it replaces the bundle of the version it names, and leaves the live version alone', async () => {
  const ctx = await setupTest();

  await ctx.writeLiveVersion('v-a');
  await ctx.writeLiveVersion('v-b');

  seedBrokenVersions(ctx.sqlite, { hash: 'v-a' });

  const bundles = await ctx.readBundles();

  expect(bundles).toStrictEqual(['bundle of v-b']);
});

test('it replaces the bundle of every saved version when it names none', async () => {
  const ctx = await setupTest();

  await ctx.writeLiveVersion('v-a');

  seedBrokenVersions(ctx.sqlite);

  const bundles = await ctx.readBundles();

  expect(bundles).toStrictEqual(['throw new Error("the plug-in is gone")']);
});
