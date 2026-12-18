import { expect, test } from 'bun:test';
import { buildMockStoredItem } from '@boxxy/dispatch/test-utils/build-mock-stored-item';
import { buildMockStoredWantedRun } from '@boxxy/dispatch/test-utils/build-mock-stored-wanted-run';
import { createSQLiteStore } from '../create-sqlite-store.ts';
import { createTestStoreDatabase } from '../test-utils/create-test-store-database.ts';

async function setupTest() {
  const sqlite = await createTestStoreDatabase();

  const store = createSQLiteStore(sqlite);

  return {
    sqlite,

    // the version as the store keeps it once saved under the hash
    buildVersion: (hash: string) => ({
      hash,
      bundle: new TextEncoder().encode(`bundle of ${hash}`),
      files: new Map([['prompts/draft.md', `prompt of ${hash}`]]),
    }),

    writeLiveVersion: (hash: string) =>
      store.withTransaction((transaction) =>
        transaction.writeLiveVersion({
          hash,
          bundle: new TextEncoder().encode(`bundle of ${hash}`),
          files: new Map([['prompts/draft.md', `prompt of ${hash}`]]),
        }),
      ),
    readKeptVersions: () => store.withTransaction((transaction) => transaction.readKeptVersions()),
    removeUnusedVersions: () =>
      store.withTransaction((transaction) => transaction.removeUnusedVersions()),
    readLiveRows: () =>
      sqlite.query('SELECT hash FROM versions WHERE live = 1 ORDER BY hash').all(),
    readHashes: () => sqlite.query('SELECT hash FROM versions ORDER BY hash').all(),

    seed: {
      // an attempt claimed under the version, which stays open
      openAttempt: (item: string, version: string) =>
        store.withTransaction(async (transaction) => {
          await transaction.writeItem(buildMockStoredItem({ key: item }));

          await transaction.writeClaim({
            run: buildMockStoredWantedRun({ item, version, pool: 'all' }),
            seats: [],
            claimedAt: 1000,
          });
        }),

      // an attempt claimed under the version, which was returned and so is no longer open
      returnedAttempt: (item: string, version: string) =>
        store.withTransaction(async (transaction) => {
          await transaction.writeItem(buildMockStoredItem({ key: item }));

          const attemptId = await transaction.writeClaim({
            run: buildMockStoredWantedRun({ item, version, pool: 'all' }),
            seats: [],
            claimedAt: 1000,
          });

          await transaction.writeReturn({ attemptId, reason: 'lost', usage: null });
        }),
    },
  };
}

test('it reads back the bundle and files of the live version it saved', async () => {
  const ctx = await setupTest();

  await ctx.writeLiveVersion('v-a');

  const kept = await ctx.readKeptVersions();

  expect(kept).toStrictEqual([{ version: ctx.buildVersion('v-a'), live: true }]);
});

test('it moves the live mark to the version saved last, and keeps the version that was live', async () => {
  const ctx = await setupTest();

  await ctx.writeLiveVersion('v-a');
  await ctx.writeLiveVersion('v-b');

  expect({ live: ctx.readLiveRows(), hashes: ctx.readHashes() }).toStrictEqual({
    live: [{ hash: 'v-b' }],
    hashes: [{ hash: 'v-a' }, { hash: 'v-b' }],
  });
});

test('it makes a version saved before live again, with its row kept', async () => {
  const ctx = await setupTest();

  await ctx.writeLiveVersion('v-a');
  await ctx.writeLiveVersion('v-b');
  await ctx.writeLiveVersion('v-a');

  expect({ live: ctx.readLiveRows(), hashes: ctx.readHashes() }).toStrictEqual({
    live: [{ hash: 'v-a' }],
    hashes: [{ hash: 'v-a' }, { hash: 'v-b' }],
  });
});

test('it keeps the live version and the version of an open attempt, and no other', async () => {
  const ctx = await setupTest();

  await ctx.writeLiveVersion('v-open');
  await ctx.writeLiveVersion('v-returned');
  await ctx.writeLiveVersion('v-unused');
  await ctx.writeLiveVersion('v-live');
  await ctx.seed.openAttempt('bx-1', 'v-open');
  await ctx.seed.returnedAttempt('bx-2', 'v-returned');

  const kept = await ctx.readKeptVersions();

  expect(kept.map((each) => ({ hash: each.version.hash, live: each.live }))).toStrictEqual([
    { hash: 'v-live', live: true },
    { hash: 'v-open', live: false },
  ]);
});

test('it removes each version that is not live and that no open attempt uses, and answers their hashes', async () => {
  const ctx = await setupTest();

  await ctx.writeLiveVersion('v-open');
  await ctx.writeLiveVersion('v-returned');
  await ctx.writeLiveVersion('v-unused');
  await ctx.writeLiveVersion('v-live');
  await ctx.seed.openAttempt('bx-1', 'v-open');
  await ctx.seed.returnedAttempt('bx-2', 'v-returned');

  const removed = await ctx.removeUnusedVersions();

  expect({ removed, left: ctx.readHashes() }).toStrictEqual({
    removed: ['v-returned', 'v-unused'],
    left: [{ hash: 'v-live' }, { hash: 'v-open' }],
  });
});
