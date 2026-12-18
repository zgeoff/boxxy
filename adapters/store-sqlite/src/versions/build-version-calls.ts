import type { StoreTransaction } from '@boxxy/dispatch';
import type { Kysely } from 'kysely';
import { z } from 'zod';
import { parseJSON } from '../parse-json.ts';
import type { StoreTables } from '../types.ts';

type VersionCalls = Pick<
  StoreTransaction,
  'writeLiveVersion' | 'readKeptVersions' | 'removeUnusedVersions'
>;

// The store's calls on saved versions, inside one transaction.
export function buildVersionCalls(db: Kysely<StoreTables>): VersionCalls {
  return {
    // The one live row moves to the new version in this transaction, so the unique index on `live`
    // holds at every statement.
    writeLiveVersion: async (version) => {
      await db.updateTable('versions').set({ live: 0 }).where('live', '=', 1).execute();

      await db
        .insertInto('versions')
        .values({
          hash: version.hash,
          bundle: version.bundle,
          files: JSON.stringify(Object.fromEntries(version.files)),
          live: 1,
        })
        .onConflict((conflict) => conflict.column('hash').doUpdateSet({ live: 1 }))
        .execute();
    },

    readKeptVersions: async () => {
      const open = openAttemptVersions(db);

      const rows = await db
        .selectFrom('versions')
        .selectAll()
        .where((eb) => eb.or([eb('live', '=', 1), eb('hash', 'in', open)]))
        .orderBy('hash')
        .execute();

      return rows.map((row) => ({
        version: {
          hash: row.hash,
          bundle: row.bundle,
          files: readFiles(row.files),
        },
        live: row.live === 1,
      }));
    },

    removeUnusedVersions: async () => {
      const removed = await db
        .deleteFrom('versions')
        .where('live', '=', 0)
        .where('hash', 'not in', openAttemptVersions(db))
        .returning('hash')
        .execute();

      return removed.map((row) => row.hash).toSorted();
    },
  };
}

const openStates = ['starting', 'reconciling', 'running', 'closing'] as const;

function openAttemptVersions(db: Kysely<StoreTables>) {
  return db.selectFrom('attempts').select('version').where('state', 'in', openStates);
}

const filesSchema = z.record(z.string(), z.string());

function readFiles(text: string): ReadonlyMap<string, string> {
  const files = filesSchema.parse(parseJSON(text));

  return new Map(Object.entries(files));
}
