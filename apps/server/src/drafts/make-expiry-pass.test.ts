import { expect, test } from 'bun:test';
import type { DispatchStore } from '@boxxy/dispatch';
import { buildMockStoredEvaluation } from '@boxxy/dispatch/test-utils/build-mock-stored-evaluation';
import { buildMockStoredItem } from '@boxxy/dispatch/test-utils/build-mock-stored-item';
import { createSQLiteStore } from '@boxxy/store-sqlite';
import { createTestStoreDatabase } from '@boxxy/store-sqlite/test-utils/create-test-store-database';
import { createFakeClock } from '@zgeoff/testing/clock';
import invariant from 'tiny-invariant';
import { createDrafts } from './create-drafts.ts';
import { makeExpiryPass } from './make-expiry-pass.ts';

async function setupTest() {
  const sqlite = await createTestStoreDatabase();

  const store = createSQLiteStore(sqlite);
  const drafts = createDrafts();
  const clock = createFakeClock({ startMs: 0 });

  const failingStore: DispatchStore = {
    withTransaction: () => Promise.reject(new Error('the store is locked')),
  };

  return {
    store,
    drafts,
    clock,
    runPass: makeExpiryPass({ store, drafts, clock }),
    runFailingPass: makeExpiryPass({ store: failingStore, drafts, clock }),

    seed: {
      // an open item of the try, pinned to the version, with a stored evaluation
      tryItem: (key: string, tryID: string, version: string) =>
        store.withTransaction(async (transaction) => {
          const { ended: _ended, ...item } = buildMockStoredItem({
            key,
            version: { kind: 'pinned', version },
            try: tryID,
          });

          await transaction.writeItem(item);

          await transaction.writeEvaluation({
            item: key,
            changes: 1,
            evaluation: buildMockStoredEvaluation({ version }),
            wanted: [],
          });
        }),
    },

    readVerdict: async (item: string) => {
      const evaluation = await store.withTransaction((transaction) =>
        transaction.readEvaluation(item),
      );

      return evaluation?.verdict;
    },
  };
}

test("it holds the items of an expired draft's tries, and then forgets the draft", async () => {
  const ctx = await setupTest();

  const draft = ctx.drafts.put('owner', 'b3a9', 0);

  invariant(draft, 'the put found the server full');

  ctx.drafts.addTry(draft.id, 't_1');

  await ctx.seed.tryItem('try/t_1', 't_1', 'b3a9');

  ctx.clock.advance(86_400_000);

  await ctx.runPass();

  const verdict = await ctx.readVerdict('try/t_1');

  expect({ verdict, held: ctx.drafts.collectExpired(ctx.clock.now()) }).toStrictEqual({
    verdict: { kind: 'hold', reason: 'draft expired', key: null },
    held: [],
  });
});

test('it holds nothing of a draft that has not expired', async () => {
  const ctx = await setupTest();

  const draft = ctx.drafts.put('owner', 'b3a9', 0);

  invariant(draft, 'the put found the server full');

  ctx.drafts.addTry(draft.id, 't_1');

  await ctx.seed.tryItem('try/t_1', 't_1', 'b3a9');

  ctx.clock.advance(1000);

  await ctx.runPass();

  const verdict = await ctx.readVerdict('try/t_1');

  expect(verdict).toStrictEqual({ kind: 'waiting' });
});

test('it keeps an expired draft whose expiry write fails, so the next pass writes it again', async () => {
  const ctx = await setupTest();

  const draft = ctx.drafts.put('owner', 'b3a9', 0);

  invariant(draft, 'the put found the server full');

  ctx.drafts.addTry(draft.id, 't_1');
  ctx.clock.advance(86_400_000);

  const pass = ctx.runFailingPass();

  await pass.catch(() => {});

  expect(pass).rejects.toThrow('the store is locked');
  expect(ctx.drafts.collectExpired(ctx.clock.now())).toStrictEqual([{ draft, tries: ['t_1'] }]);
});
