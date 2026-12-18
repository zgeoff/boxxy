import { expect, onTestFinished, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import { buildSQLiteDialect } from '@zgeoff/kysely-bun-sqlite';
import { Kysely } from 'kysely';
import { createSQLiteStore } from '../create-sqlite-store.ts';
import { awaitsThroughMigration } from './awaits-through-migration.ts';
import { copiesMigration } from './copies-migration.ts';
import { dispatchTablesMigration } from './dispatch-tables-migration.ts';
import { forgetsMigration } from './forgets-migration.ts';
import { itemsMigration } from './items-migration.ts';
import { outboxMigration } from './outbox-migration.ts';
import { versionsMigration } from './versions-migration.ts';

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
  await forgetsMigration.up(db);
  await awaitsThroughMigration.up(db);

  sqlite.run(
    `INSERT INTO items (key, type, title, fields, version, flow, filed_by, filed_at, state)
    VALUES ('note-1', 'note', 'A note', '{}', '{"kind":"live"}', 'write',
      '{"by":"person","who":"owner"}', 1000, 'open')`,
  );

  sqlite.run(
    `INSERT INTO attempts (attempt_id, item, item_type, flow, "try", key, step, attempt, recipe,
      version, pool, state, input, wanted_at, claimed_at, history_at_claim)
    VALUES ('at-1', 'note-1', 'note', 'write', 0, 'draft/1', 'draft', 1, 'draft-v1', 'v-old', 'all',
      'running', '{}', 1000, 2000, 0)`,
  );

  return {
    sqlite,
    migrate: () => versionsMigration.up(db),
    readOpenAttempts: () =>
      createSQLiteStore(sqlite).withTransaction((transaction) => transaction.readOpenAttempts()),
    readKeptVersions: () =>
      createSQLiteStore(sqlite).withTransaction((transaction) => transaction.readKeptVersions([])),
    writeLiveVersion: () =>
      createSQLiteStore(sqlite).withTransaction((transaction) =>
        transaction.writeLiveVersion({
          hash: 'v-new',
          bundle: new Uint8Array([1, 2, 3]),
          files: new Map([['a.md', 'text']]),
        }),
      ),
  };
}

test('it adds an empty versions table to a store the earlier migrations made, and keeps its attempts', async () => {
  const ctx = await setupTest();

  await ctx.migrate();

  const attempts = await ctx.readOpenAttempts();

  expect({
    kept: await ctx.readKeptVersions(),
    attempts: attempts.map((attempt) => attempt.attemptId),
  }).toStrictEqual({ kept: [], attempts: ['at-1'] });
});

test('it saves a live version in the migrated table', async () => {
  const ctx = await setupTest();

  await ctx.migrate();
  await ctx.writeLiveVersion();

  const kept = await ctx.readKeptVersions();

  expect(kept).toStrictEqual([
    {
      version: {
        hash: 'v-new',
        bundle: new Uint8Array([1, 2, 3]),
        files: new Map([['a.md', 'text']]),
      },
      live: true,
    },
  ]);
});

test('it refuses a second live version at the table', async () => {
  const ctx = await setupTest();

  await ctx.migrate();

  ctx.sqlite.run(`INSERT INTO versions (hash, bundle, files, live) VALUES ('v-1', x'00', '{}', 1)`);

  expect(() =>
    ctx.sqlite.run(
      `INSERT INTO versions (hash, bundle, files, live) VALUES ('v-2', x'00', '{}', 1)`,
    ),
  ).toThrow(/UNIQUE/u);
});
