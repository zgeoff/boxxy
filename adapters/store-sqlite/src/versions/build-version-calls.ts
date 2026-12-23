import type { StoreTransaction } from '@boxxy/dispatch';
import { sql } from 'kysely';
import type { ExpressionBuilder, Kysely } from 'kysely';
import { z } from 'zod';
import { openAttemptStates } from '../constants.ts';
import { parseJSON } from '../parse-json.ts';
import type { StoreTables } from '../types.ts';

type VersionCalls = Pick<
  StoreTransaction,
  'writeLiveVersion' | 'readKeptVersions' | 'readVersionSaved' | 'removeUnusedVersions'
>;

// The store's calls on saved versions, inside one transaction.
export function buildVersionCalls(db: Kysely<StoreTables>): VersionCalls {
  return {
    // The one live row moves to the new version in this transaction, so the unique index on `live`
    // holds at every statement.
    writeLiveVersion: async (version) => {
      await db.updateTable('versions').set({ live: 0 }).where('live', '=', 1).execute();

      const files = JSON.stringify(Object.fromEntries(version.files));

      await db
        .insertInto('versions')
        .values({ hash: version.hash, bundle: version.bundle, files, live: 1 })
        .onConflict((conflict) =>
          conflict.column('hash').doUpdateSet({ bundle: version.bundle, files, live: 1 }),
        )
        .execute();
    },

    readKeptVersions: async (reporters) => {
      const open = openAttemptVersions(db);

      const undelivered = await readUndeliveredVersions(db, reporters);

      const rows = await db
        .selectFrom('versions')
        .selectAll()
        .where((eb) =>
          eb.or([eb('live', '=', 1), eb('hash', 'in', open), eb('hash', 'in', undelivered)]),
        )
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

    readVersionSaved: async (hash) => {
      const row = await db
        .selectFrom('versions')
        .select('hash')
        .where('hash', '=', hash)
        .executeTakeFirst();

      return row !== undefined;
    },

    removeUnusedVersions: async (reporters) => {
      const undelivered = await readUndeliveredVersions(db, reporters);

      await db
        .deleteFrom('versions')
        .where('live', '=', 0)
        .where('hash', 'not in', openAttemptVersions(db))
        .where('hash', 'not in', undelivered)
        .execute();
    },
  };
}

function openAttemptVersions(db: Kysely<StoreTables>) {
  return db.selectFrom('attempts').select('version').where('state', 'in', openAttemptStates);
}

// The versions of the facts that a reporter would still be offered: each fact after the reporter's
// cursor that is not a try's and that the reporter may be offered. A reporter without a cursor is
// offered every fact.
async function readUndeliveredVersions(
  db: Kysely<StoreTables>,
  reporters: readonly string[],
): Promise<readonly string[]> {
  const hashes = new Set<string>();

  for (const reporter of reporters) {
    const cursor = await db
      .selectFrom('outbox_cursors')
      .select('sequence')
      .where('kind', '=', 'reporter')
      .where('name', '=', reporter)
      .executeTakeFirst();

    const rows = await db
      .selectFrom('outbox')
      .select((eb) => eb.fn('json_extract', ['fact', sql.lit('$.version')]).as('version'))
      .distinct()
      .where('sequence', '>', cursor?.sequence ?? 0)
      .where((eb) => eb(readFactField(eb, 'try'), '=', 0))
      .where((eb) => eb.or([offeredToAll(eb), sentTo(eb, reporter)]))
      .execute();

    for (const row of rows) {
      hashes.add(z.string().parse(row.version));
    }
  }

  return [...hashes];
}

function readFactField(eb: ExpressionBuilder<StoreTables, 'outbox'>, field: string) {
  return eb.fn('json_extract', ['fact', sql.lit(`$.${field}`)]);
}

function offeredToAll(eb: ExpressionBuilder<StoreTables, 'outbox'>) {
  return eb(readFactField(eb, 'type'), 'in', ['item.held', 'item.ended']);
}

function sentTo(eb: ExpressionBuilder<StoreTables, 'outbox'>, reporter: string) {
  return eb.and([
    eb(readFactField(eb, 'type'), '=', 'report.sent'),
    eb(readFactField(eb, 'reporter'), '=', reporter),
  ]);
}

const filesSchema = z.record(z.string(), z.string());

function readFiles(text: string): ReadonlyMap<string, string> {
  const files = filesSchema.parse(parseJSON(text));

  return new Map(Object.entries(files));
}
