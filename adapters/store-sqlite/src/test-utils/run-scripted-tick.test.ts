import { expect, test } from 'bun:test';
import { createSQLiteStore } from '../create-sqlite-store.ts';
import { createTestStoreDatabase } from './create-test-store-database.ts';
import { runScriptedTick } from './run-scripted-tick.ts';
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

test('it moves the attempt by what the script answers', async () => {
  const ctx = await setupTest();

  await seedOpenItems(ctx.store, { items: 1, wanted: 1 });

  const attemptId = await seedStartingAttempt(ctx.store, 2000);

  await runScriptedTick(ctx.store, {
    attemptId,
    nowMs: 3000,
    script: { starts: [{ kind: 'started', session: 'ses_1', recorded: {} }], readings: [] },
  });

  const attempts = await ctx.readOpenAttempts();

  expect(attempts).toStrictEqual([
    expect.objectContaining({ attemptId, state: 'running', session: 'ses_1', startedAt: 3000 }),
  ]);
});
