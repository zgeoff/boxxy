import { Database } from 'bun:sqlite';
import { runStoreMigrations } from './migrations/run-store-migrations.ts';

// Opens the store's file, creating it when missing, and brings its tables up to date.
export async function openStoreDatabase(path: string): Promise<Database> {
  const sqlite = new Database(path, { create: true });

  sqlite.run('PRAGMA journal_mode = WAL;');
  sqlite.run('PRAGMA busy_timeout = 5000;');
  sqlite.run('PRAGMA foreign_keys = ON;');

  await runStoreMigrations(sqlite);

  return sqlite;
}
