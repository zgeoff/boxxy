import { expect, test } from 'bun:test';
import { buildMockStoredItem } from '@boxxy/dispatch/test-utils/build-mock-stored-item';
import { buildMockStoredWantedRun } from '@boxxy/dispatch/test-utils/build-mock-stored-wanted-run';
import { createSQLiteStore } from '../create-sqlite-store.ts';
import { createTestStoreDatabase } from '../test-utils/create-test-store-database.ts';

interface SeededFact {
  readonly type: 'item.ended' | 'report.sent';
  readonly version: string;
  readonly tried?: boolean;
  readonly reporter?: string;
}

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

    // saves the version under the hash, with the bundle text `bundle of <hash>` unless given
    writeLiveVersion: (hash: string, bundleText = `bundle of ${hash}`) =>
      store.withTransaction((transaction) =>
        transaction.writeLiveVersion({
          hash,
          bundle: new TextEncoder().encode(bundleText),
          files: new Map([['prompts/draft.md', `prompt of ${hash}`]]),
        }),
      ),
    readKeptVersions: (reporters: readonly string[] = []) =>
      store.withTransaction((transaction) => transaction.readKeptVersions(reporters)),
    readVersionSaved: (hash: string) =>
      store.withTransaction((transaction) => transaction.readVersionSaved(hash)),
    removeUnusedVersions: (reporters: readonly string[] = []) =>
      store.withTransaction((transaction) => transaction.removeUnusedVersions(reporters)),
    readLiveRows: () =>
      sqlite.query('SELECT hash FROM versions WHERE live = 1 ORDER BY hash').all(),
    readHashes: () => sqlite.query('SELECT hash FROM versions ORDER BY hash').all(),

    seed: {
      // the fact `item.ended` or `report.sent`, decided under the version
      fact: async (input: SeededFact) => {
        const envelope = { item: 'bx-1', version: input.version, try: input.tried ?? false };

        await store.withTransaction((transaction) =>
          transaction.writeFact({
            fact:
              input.type === 'item.ended'
                ? { ...envelope, type: 'item.ended', reason: 'merged', value: null }
                : {
                    ...envelope,
                    type: 'report.sent',
                    key: 'k',
                    report: 'landed',
                    value: null,
                    reporter: input.reporter ?? 'chat',
                  },
            at: 1000,
          }),
        );
      },

      // the reporter's cursor, which has passed the facts through the sequence
      cursor: (name: string, sequence: number) =>
        store.withTransaction((transaction) =>
          transaction.writeCursor({ kind: 'reporter', name }, { sequence, retryThrough: null }),
        ),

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

          await transaction.writeReturn({ attemptId, reason: 'lost', detail: null, usage: null });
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

test('it keeps the bundle of the newest save of a version saved again', async () => {
  const ctx = await setupTest();

  await ctx.writeLiveVersion('v-a', 'a damaged bundle');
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

test('it removes each version that is not live and that no open attempt uses', async () => {
  const ctx = await setupTest();

  await ctx.writeLiveVersion('v-open');
  await ctx.writeLiveVersion('v-returned');
  await ctx.writeLiveVersion('v-unused');
  await ctx.writeLiveVersion('v-live');
  await ctx.seed.openAttempt('bx-1', 'v-open');
  await ctx.seed.returnedAttempt('bx-2', 'v-returned');
  await ctx.removeUnusedVersions();

  expect(ctx.readHashes()).toStrictEqual([{ hash: 'v-live' }, { hash: 'v-open' }]);
});

test('it keeps the version of each fact that a hosted reporter has yet to be offered, and no other', async () => {
  const ctx = await setupTest();

  await ctx.writeLiveVersion('v-passed');
  await ctx.writeLiveVersion('v-waiting');
  await ctx.writeLiveVersion('v-try');
  await ctx.writeLiveVersion('v-other-reporter');
  await ctx.writeLiveVersion('v-unhosted');
  await ctx.writeLiveVersion('v-live');
  await ctx.seed.fact({ type: 'item.ended', version: 'v-passed' });
  await ctx.seed.fact({ type: 'item.ended', version: 'v-waiting' });
  await ctx.seed.fact({ type: 'item.ended', version: 'v-try', tried: true });
  await ctx.seed.fact({ type: 'report.sent', version: 'v-other-reporter', reporter: 'mail' });
  await ctx.seed.fact({ type: 'report.sent', version: 'v-unhosted', reporter: 'gone' });
  await ctx.seed.cursor('chat', 1);
  await ctx.seed.cursor('gone', 0);

  const kept = await ctx.readKeptVersions(['chat']);

  await ctx.removeUnusedVersions(['chat']);

  expect({ kept: kept.map((each) => each.version.hash), left: ctx.readHashes() }).toStrictEqual({
    kept: ['v-live', 'v-waiting'],
    left: [{ hash: 'v-live' }, { hash: 'v-waiting' }],
  });
});

test.each([
  { version: 'v-saved', saved: true },
  { version: 'v-removed', saved: false },
])('it answers $saved when asked whether it holds the version $version', async (row) => {
  const ctx = await setupTest();

  await ctx.writeLiveVersion('v-removed');
  await ctx.writeLiveVersion('v-saved');
  await ctx.removeUnusedVersions();

  const saved = await ctx.readVersionSaved(row.version);

  expect(saved).toBe(row.saved);
});
