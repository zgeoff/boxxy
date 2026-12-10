import type { Database } from 'bun:sqlite';
import { copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { registerTestCleanup } from '@zgeoff/testing';
import { createTempDir, readTemplate } from '@zgeoff/testing/fs';
import { openStoreDatabase } from '../open-store-database.ts';

const packageRoot = fileURLToPath(new URL('../..', import.meta.url));

// Opens a copy of a migrated template store in the test's own temp folder. The template is migrated
// once for each change to the migrations, and closed before any copy, so the copy holds every
// migration and none of them runs again.
export async function createTestStoreDatabase(): Promise<Database> {
  const template = await readTemplate({
    name: 'boxxy-store',
    root: packageRoot,
    inputs: ['src/migrations/**', 'src/open-store-database.ts'],
    write: async (directory) => {
      const sqlite = await openStoreDatabase(join(directory, 'store.db'));

      sqlite.close();
    },
  });

  const folder = createTempDir('boxxy-test-store');
  const path = join(folder.path, 'store.db');

  copyFileSync(join(template, 'store.db'), path);

  const sqlite = await openStoreDatabase(path);

  registerTestCleanup(() => {
    sqlite.close();
  });

  sqlite.run('PRAGMA synchronous = off;');

  return sqlite;
}
