import type { Database } from 'bun:sqlite';
import { buildSQLiteDialect } from '@zgeoff/kysely-bun-sqlite';
import { Kysely, sql } from 'kysely';
import { Migrator } from 'kysely/migration';
import { awaitsSinceMigration } from './awaits-since-migration.ts';
import { awaitsThroughMigration } from './awaits-through-migration.ts';
import { causePendingMigration } from './cause-pending-migration.ts';
import { copiesMigration } from './copies-migration.ts';
import { dispatchTablesMigration } from './dispatch-tables-migration.ts';
import { forgetsMigration } from './forgets-migration.ts';
import { itemsMigration } from './items-migration.ts';
import { notNowReturnsMigration } from './not-now-returns-migration.ts';
import { outboxMigration } from './outbox-migration.ts';
import { versionsMigration } from './versions-migration.ts';

// Kysely's SQLite adapter reports no transactional DDL, so its Migrator opens no transaction; the
// runner opens one itself, around every migration and its record.
export async function runStoreMigrations(sqlite: Database): Promise<void> {
  const db = new Kysely<unknown>({ dialect: buildSQLiteDialect(sqlite) });

  try {
    await db.connection().execute(async (connection) => {
      await sql`BEGIN IMMEDIATE`.execute(connection);

      try {
        await runMigrator(connection);

        await sql`COMMIT`.execute(connection);
      } catch (error) {
        await sql`ROLLBACK`.execute(connection);

        throw error;
      }
    });
  } finally {
    await db.destroy();
  }
}

// Kysely runs the migrations in the order of their names, and skips each one the file has run.
const migrations = {
  '0001-dispatch-tables': dispatchTablesMigration,
  '0002-outbox': outboxMigration,
  '0003-items': itemsMigration,
  '0004-copies': copiesMigration,
  '0005-forgets': forgetsMigration,
  '0006-awaits-through': awaitsThroughMigration,
  '0007-awaits-since': awaitsSinceMigration,
  '0008-versions': versionsMigration,
  '0009-cause-pending': causePendingMigration,
  '0010-not-now-returns': notNowReturnsMigration,
};

async function runMigrator(db: Kysely<unknown>): Promise<void> {
  const migrator = new Migrator({
    db,
    provider: { getMigrations: () => Promise.resolve(migrations) },
    disableTransactions: true,
  });

  const outcome = await migrator.migrateToLatest();

  if (outcome.error !== undefined) {
    throw new Error('the store database migrations failed', { cause: outcome.error });
  }
}
