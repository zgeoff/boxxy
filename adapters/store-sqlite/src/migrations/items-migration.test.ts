import { expect, onTestFinished, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import { buildSQLiteDialect } from '@zgeoff/kysely-bun-sqlite';
import { Kysely } from 'kysely';
import { createSQLiteStore } from '../create-sqlite-store.ts';
import { dispatchTablesMigration } from './dispatch-tables-migration.ts';
import { itemsMigration } from './items-migration.ts';
import { outboxMigration } from './outbox-migration.ts';

async function setupTest() {
  const sqlite = new Database(':memory:');
  const db = new Kysely<unknown>({ dialect: buildSQLiteDialect(sqlite) });

  onTestFinished(async () => {
    await db.destroy();

    sqlite.close();
  });

  await dispatchTablesMigration.up(db);
  await outboxMigration.up(db);

  return {
    sqlite,
    migrate: () => itemsMigration.up(db),
    readReturns: (item: string) =>
      createSQLiteStore(sqlite).withTransaction((transaction) => transaction.readReturns(item)),
  };
}

test('it counts the returns of an attempt that returned before the migration', async () => {
  const ctx = await setupTest();

  ctx.sqlite.run(
    `INSERT INTO attempts (attempt_id, item, item_type, flow, "try", key, step, attempt, recipe,
      version, pool, state, input, return_reason, wanted_at, claimed_at, history_at_claim)
    VALUES ('at-1', 'note-1', 'note', 'write', 0, 'draft/1', 'draft', 1, 'draft-v1', 'v-1', 'all',
      'returned', '{}', 'lost', 1000, 2000, 0)`,
  );

  await ctx.migrate();

  const returns = await ctx.readReturns('note-1');

  expect(returns).toStrictEqual({ 'draft/1': { count: 1, lastReason: 'lost' } });
});

test('it counts a return with no recorded reason, and names no reason for it', async () => {
  const ctx = await setupTest();

  ctx.sqlite.run(
    `INSERT INTO attempts (attempt_id, item, item_type, flow, "try", key, step, attempt, recipe,
      version, pool, state, input, wanted_at, claimed_at, history_at_claim)
    VALUES ('at-1', 'note-1', 'note', 'write', 0, 'draft/1', 'draft', 1, 'draft-v1', 'v-1', 'all',
      'returned', '{}', 1000, 2000, 0)`,
  );

  await ctx.migrate();

  const returns = await ctx.readReturns('note-1');

  expect(returns).toStrictEqual({ 'draft/1': { count: 1, lastReason: null } });
});

test('it names no reason for a key whose newest return has none, after a return that has one', async () => {
  const ctx = await setupTest();

  ctx.sqlite.run(
    `INSERT INTO attempts (attempt_id, item, item_type, flow, "try", key, step, attempt, recipe,
      version, pool, state, input, return_reason, wanted_at, claimed_at, history_at_claim)
    VALUES ('at-1', 'note-1', 'note', 'write', 0, 'draft/1', 'draft', 1, 'draft-v1', 'v-1', 'all',
      'returned', '{}', 'lost', 1000, 2000, 0),
      ('at-2', 'note-1', 'note', 'write', 0, 'draft/1', 'draft', 2, 'draft-v1', 'v-1', 'all',
      'returned', '{}', NULL, 3000, 4000, 0)`,
  );

  await ctx.migrate();

  const returns = await ctx.readReturns('note-1');

  expect(returns).toStrictEqual({ 'draft/1': { count: 2, lastReason: null } });
});
