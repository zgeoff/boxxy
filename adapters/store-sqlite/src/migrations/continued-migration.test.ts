import { expect, onTestFinished, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import { buildSQLiteDialect } from '@zgeoff/kysely-bun-sqlite';
import { Kysely } from 'kysely';
import { createSQLiteStore } from '../create-sqlite-store.ts';
import { awaitsSinceMigration } from './awaits-since-migration.ts';
import { awaitsThroughMigration } from './awaits-through-migration.ts';
import { causePendingMigration } from './cause-pending-migration.ts';
import { continuedMigration } from './continued-migration.ts';
import { copiesMigration } from './copies-migration.ts';
import { dispatchTablesMigration } from './dispatch-tables-migration.ts';
import { forgetsMigration } from './forgets-migration.ts';
import { itemsMigration } from './items-migration.ts';
import { outboxMigration } from './outbox-migration.ts';
import { versionsMigration } from './versions-migration.ts';

interface OldAttempt {
  readonly attemptId: string;
  readonly key: string;
  readonly attempt: number;
  readonly continues: string | null;
  readonly session: string;
}

async function setupTest() {
  const sqlite = new Database(':memory:');
  const db = new Kysely<unknown>({ dialect: buildSQLiteDialect(sqlite) });

  onTestFinished(async () => {
    await db.destroy();

    sqlite.close();
  });

  for (const migration of [
    dispatchTablesMigration,
    outboxMigration,
    itemsMigration,
    copiesMigration,
    forgetsMigration,
    awaitsThroughMigration,
    awaitsSinceMigration,
    versionsMigration,
    causePendingMigration,
  ]) {
    await migration.up(db);
  }

  const store = createSQLiteStore(sqlite);

  return {
    sqlite,
    store,
    migrate: () => continuedMigration.up(db),
    readForgettable: () => store.withTransaction((transaction) => transaction.readForgettable()),
    readAttempt: (attemptId: string) =>
      store.withTransaction((transaction) => transaction.readAttempt(attemptId)),

    // an attempt of the open item `note-1`, claimed before the migration
    insertAttempt: (attempt: OldAttempt) =>
      sqlite.run(
        `INSERT INTO attempts (attempt_id, item, item_type, flow, "try", key, step, attempt, recipe,
          version, pool, continues, state, session, input, wanted_at, claimed_at, history_at_claim,
          worker)
        VALUES (?, 'note-1', 'note', 'write', 0, ?, 'draft', ?, 'draft-v1', 'v-1', 'all', ?,
          'failed', ?, '{}', 1000, 2000, 0, 'agent')`,
        [attempt.attemptId, attempt.key, attempt.attempt, attempt.continues, attempt.session],
      ),
  };
}

test('it forgets no attempt of an open item with a continuation claimed before the migration', async () => {
  const ctx = await setupTest();

  ctx.sqlite.run(
    `INSERT INTO items (key, type, title, fields, version, flow, filed_by, filed_at, state)
    VALUES ('note-1', 'note', 'A note', '{}', '{"kind":"live"}', 'write',
      '{"by":"person","who":"owner"}', 1000, 'open')`,
  );

  ctx.insertAttempt({
    attemptId: 'at-1',
    key: 'draft/1',
    attempt: 1,
    continues: null,
    session: 'ses_1',
  });

  ctx.insertAttempt({
    attemptId: 'at-2',
    key: 'draft/1',
    attempt: 2,
    continues: null,
    session: 'ses_2',
  });

  ctx.insertAttempt({
    attemptId: 'at-3',
    key: 'review/1',
    attempt: 1,
    continues: 'draft/1',
    session: 'ses_2',
  });

  await ctx.migrate();

  const forgettable = await ctx.readForgettable();
  const continuing = await ctx.readAttempt('at-3');

  expect({ forgettable, continues: continuing?.continues }).toStrictEqual({
    forgettable: [],
    continues: { attemptId: 'at-2', session: 'ses_2' },
  });
});

test('it keeps the attempts of an open item whose continuation claimed before the migration starts fresh', async () => {
  const ctx = await setupTest();

  ctx.sqlite.run(
    `INSERT INTO items (key, type, title, fields, version, flow, filed_by, filed_at, state)
    VALUES ('note-1', 'note', 'A note', '{}', '{"kind":"live"}', 'write',
      '{"by":"person","who":"owner"}', 1000, 'open')`,
  );

  ctx.insertAttempt({
    attemptId: 'at-1',
    key: 'draft/1',
    attempt: 1,
    continues: null,
    session: 'ses_1',
  });

  ctx.insertAttempt({
    attemptId: 'at-2',
    key: 'draft/1',
    attempt: 2,
    continues: null,
    session: 'ses_2',
  });

  ctx.insertAttempt({
    attemptId: 'at-3',
    key: 'review/1',
    attempt: 1,
    continues: 'draft/1',
    session: 'ses_3',
  });

  await ctx.migrate();

  await ctx.store.withTransaction((transaction) =>
    transaction.writeAttemptState({
      attemptId: 'at-3',
      state: 'running',
      started: { session: 'ses_3', recorded: { fresh: 'true' }, fresh: true, startedAt: 3000 },
    }),
  );

  const forgettable = await ctx.readForgettable();

  expect(forgettable).toStrictEqual([]);
});

test('it reads a superseded attempt of an open item as forgettable when no attempt claimed before the migration continued one', async () => {
  const ctx = await setupTest();

  ctx.sqlite.run(
    `INSERT INTO items (key, type, title, fields, version, flow, filed_by, filed_at, state)
    VALUES ('note-1', 'note', 'A note', '{}', '{"kind":"live"}', 'write',
      '{"by":"person","who":"owner"}', 1000, 'open')`,
  );

  ctx.insertAttempt({
    attemptId: 'at-1',
    key: 'draft/1',
    attempt: 1,
    continues: null,
    session: 'ses_1',
  });

  ctx.insertAttempt({
    attemptId: 'at-2',
    key: 'draft/1',
    attempt: 2,
    continues: null,
    session: 'ses_2',
  });

  await ctx.migrate();

  const forgettable = await ctx.readForgettable();

  expect(forgettable.map((attempt) => attempt.attemptId)).toStrictEqual(['at-1']);
});
