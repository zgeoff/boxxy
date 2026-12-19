import { expect, onTestFinished, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import { buildSQLiteDialect } from '@zgeoff/kysely-bun-sqlite';
import { Kysely } from 'kysely';
import { awaitsSinceMigration } from './awaits-since-migration.ts';
import { awaitsThroughMigration } from './awaits-through-migration.ts';
import { dispatchTablesMigration } from './dispatch-tables-migration.ts';

async function setupTest() {
  const sqlite = new Database(':memory:');
  const db = new Kysely<unknown>({ dialect: buildSQLiteDialect(sqlite) });

  onTestFinished(async () => {
    await db.destroy();

    sqlite.close();
  });

  await dispatchTablesMigration.up(db);
  await awaitsThroughMigration.up(db);

  return {
    sqlite,
    migrate: () => awaitsSinceMigration.up(db),
    readSince: () =>
      sqlite.query('SELECT item, awaits_since FROM item_evaluations ORDER BY item').all(),
  };
}

test("it starts each wait stored before the migration just before its evaluation's trigger", async () => {
  const ctx = await setupTest();

  ctx.sqlite.run(
    `INSERT INTO item_evaluations (item, changes, evaluated_changes, "trigger", awaits)
    VALUES ('note-1', 1, 1, 7, '["approve","__proto__"]'),
      ('note-2', 1, 1, 9, '[]'),
      ('note-3', 1, 0, NULL, NULL)`,
  );

  await ctx.migrate();

  expect(ctx.readSince()).toStrictEqual([
    { item: 'note-1', awaits_since: '{"approve":6,"__proto__":6}' },
    { item: 'note-2', awaits_since: '{}' },
    { item: 'note-3', awaits_since: null },
  ]);
});
