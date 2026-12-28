import { expect, test } from 'bun:test';
import { buildMockStoredEvaluation } from '@boxxy/dispatch/test-utils/build-mock-stored-evaluation';
import { buildMockStoredItem } from '@boxxy/dispatch/test-utils/build-mock-stored-item';
import { buildMockStoredWantedRun } from '@boxxy/dispatch/test-utils/build-mock-stored-wanted-run';
import { definePlugin } from '@boxxy/kit';
import { createSQLiteStore } from '@boxxy/store-sqlite';
import { createTestStoreDatabase } from '@boxxy/store-sqlite/test-utils/create-test-store-database';
import { createTryEnds } from './create-try-ends.ts';

async function setupTest() {
  const sqlite = await createTestStoreDatabase();

  const store = createSQLiteStore(sqlite);
  const ended: string[] = [];

  const tryEnds = createTryEnds({
    store,
    plugins: [
      {
        plugin: definePlugin({ name: 'ending' }),
        hosts: {},
        functions: {},
        endTry: (tryID) => {
          ended.push(tryID);

          return Promise.resolve();
        },
      },
    ],
    log: () => {},
  });

  return { store, ended, tryEnds };
}

test('it calls no endTry while the ended try item still has an attempt open', async () => {
  const ctx = await setupTest();

  const run = buildMockStoredWantedRun({ item: 'try/t_1', key: 'build/1' });

  await ctx.store.withTransaction(async (transaction) => {
    const { ended: _ended, ...item } = buildMockStoredItem({ key: 'try/t_1' });

    await transaction.writeItem(item);

    await transaction.writeEvaluation({
      item: 'try/t_1',
      changes: 1,
      evaluation: buildMockStoredEvaluation(),
      waits: 'evaluated',
      wanted: [run],
    });
  });

  await ctx.store.withTransaction(async (transaction) => {
    await transaction.writeClaim({ run, seats: [], claimedAt: 3000 });
    await transaction.writeItemEnd({ key: 'try/t_1', reason: 'Closed.', value: null });
  });

  ctx.tryEnds.add('t_1', 'try/t_1');

  await ctx.tryEnds.runPass();

  expect(ctx.ended).toStrictEqual([]);
});

test('it calls endTry once the ended try item has no attempt open', async () => {
  const ctx = await setupTest();

  const run = buildMockStoredWantedRun({ item: 'try/t_1', key: 'build/1' });

  await ctx.store.withTransaction(async (transaction) => {
    const { ended: _ended, ...item } = buildMockStoredItem({ key: 'try/t_1' });

    await transaction.writeItem(item);

    await transaction.writeEvaluation({
      item: 'try/t_1',
      changes: 1,
      evaluation: buildMockStoredEvaluation(),
      waits: 'evaluated',
      wanted: [run],
    });
  });

  await ctx.store.withTransaction(async (transaction) => {
    const attemptId = await transaction.writeClaim({ run, seats: [], claimedAt: 3000 });

    await transaction.writeItemEnd({ key: 'try/t_1', reason: 'Closed.', value: null });
    await transaction.writeReturn({ attemptId, reason: 'lost', detail: null, usage: null });
  });

  ctx.tryEnds.add('t_1', 'try/t_1');

  await ctx.tryEnds.runPass();

  expect(ctx.ended).toStrictEqual(['t_1']);
});
