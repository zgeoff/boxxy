import type { DispatchStore } from '@boxxy/dispatch';
import { createSQLiteStore, openStoreDatabase } from '@boxxy/store-sqlite';

// Opens the store's SQLite file, creating it when missing, and brings its tables up to date. The
// file stays open for the life of the process.
export async function openSQLiteStore(path: string): Promise<DispatchStore> {
  const sqlite = await openStoreDatabase(path);

  return createSQLiteStore(sqlite);
}
