import { expect, onTestFinished, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import { buildSQLiteDialect } from '@zgeoff/kysely-bun-sqlite';
import { Kysely } from 'kysely';
import { createSQLiteStore } from '../create-sqlite-store.ts';
import { continuedMigration } from './continued-migration.ts';
import { copiesMigration } from './copies-migration.ts';
import { dispatchTablesMigration } from './dispatch-tables-migration.ts';
import { forgetsMigration } from './forgets-migration.ts';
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
  await itemsMigration.up(db);
  await copiesMigration.up(db);

  return {
    sqlite,

    // the forgettable read reads the continued links of a later migration
    migrate: async () => {
      await forgetsMigration.up(db);
      await continuedMigration.up(db);
    },
    readForgettable: () =>
      createSQLiteStore(sqlite).withTransaction((transaction) => transaction.readForgettable()),
  };
}

test('it takes the worker of an attempt claimed before the migration from its claim fact', async () => {
  const ctx = await setupTest();

  ctx.sqlite.run(
    `INSERT INTO items (key, type, title, fields, version, flow, filed_by, filed_at, state)
    VALUES ('note-1', 'note', 'A note', '{}', '{"kind":"live"}', 'write',
      '{"by":"person","who":"owner"}', 1000, 'ended')`,
  );

  ctx.sqlite.run(
    `INSERT INTO attempts (attempt_id, item, item_type, flow, "try", key, step, attempt, recipe,
      version, pool, state, session, input, wanted_at, claimed_at, history_at_claim)
    VALUES ('at-1', 'note-1', 'note', 'write', 0, 'draft/1', 'draft', 1, 'draft-v1', 'v-1', 'all',
      'cancelled', 'ses_1', '{}', 1000, 2000, 0)`,
  );

  ctx.sqlite.run(`INSERT INTO outbox (fact) VALUES (?)`, [
    JSON.stringify({
      type: 'attempt.claimed',
      item: 'note-1',
      attempt: { attemptId: 'at-1' },
      with: { worker: 'fn', function: 'draft-note' },
    }),
  ]);

  await ctx.migrate();

  const forgettable = await ctx.readForgettable();

  expect(forgettable).toStrictEqual([
    {
      attemptId: 'at-1',
      item: 'note-1',
      session: 'ses_1',
      worker: 'fn',
      function: 'draft-note',
      failure: null,
    },
  ]);
});

test('it leaves the worker of an attempt with no claim fact empty', async () => {
  const ctx = await setupTest();

  ctx.sqlite.run(
    `INSERT INTO items (key, type, title, fields, version, flow, filed_by, filed_at, state)
    VALUES ('note-1', 'note', 'A note', '{}', '{"kind":"live"}', 'write',
      '{"by":"person","who":"owner"}', 1000, 'ended')`,
  );

  ctx.sqlite.run(
    `INSERT INTO attempts (attempt_id, item, item_type, flow, "try", key, step, attempt, recipe,
      version, pool, state, input, wanted_at, claimed_at, history_at_claim)
    VALUES ('at-1', 'note-1', 'note', 'write', 0, 'draft/1', 'draft', 1, 'draft-v1', 'v-1', 'all',
      'failed', '{}', 1000, 2000, 0)`,
  );

  await ctx.migrate();

  const forgettable = await ctx.readForgettable();

  expect(forgettable).toStrictEqual([
    {
      attemptId: 'at-1',
      item: 'note-1',
      session: null,
      worker: null,
      function: null,
      failure: null,
    },
  ]);
});
