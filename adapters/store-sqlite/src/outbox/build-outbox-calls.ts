import type { StoreTransaction } from '@boxxy/dispatch';
import { factSchema } from '@boxxy/model';
import type { Fact } from '@boxxy/model';
import { isRecord } from '@zgeoff/std';
import { sql } from 'kysely';
import type { Kysely, Selectable } from 'kysely';
import invariant from 'tiny-invariant';
import { parseJSON } from '../parse-json.ts';
import type { StoreTables } from '../types.ts';

type OutboxCalls = Pick<
  StoreTransaction,
  'writeFact' | 'readFacts' | 'readFactsHead' | 'readItemFacts' | 'readCursor' | 'writeCursor'
>;

// The store's calls on the outbox and the cursors of its readers, inside one transaction. A fact is
// stored as JSON text with its time, and takes its sequence from the outbox row.
export function buildOutboxCalls(db: Kysely<StoreTables>): OutboxCalls {
  return {
    writeFact: async (write) => {
      const fact = { ...write.fact, at: new Date(write.at).toISOString() };

      const row = await db
        .insertInto('outbox')
        .values({ fact: JSON.stringify(fact) })
        .returning('sequence')
        .executeTakeFirstOrThrow();

      invariant(row.sequence !== null, 'the outbox gave the fact no sequence');

      return row.sequence;
    },

    readFacts: async (read) => {
      let query = db
        .selectFrom('outbox')
        .selectAll()
        .where('sequence', '>', read.after)
        .orderBy('sequence')
        .limit(read.limit);

      if (read.through !== null) {
        query = query.where('sequence', '<=', read.through);
      }

      const rows = await query.execute();

      return rows.map((row) => toFact(row));
    },

    readFactsHead: async () => {
      const row = await db
        .selectFrom('outbox')
        .select((eb) => eb.fn.max('sequence').as('head'))
        .executeTakeFirst();

      return row?.head ?? 0;
    },

    readItemFacts: async (item) => {
      const rows = await db
        .selectFrom('outbox')
        .selectAll()
        .where((eb) => eb.fn('json_extract', ['fact', sql.lit('$.item')]), '=', item)
        .orderBy('sequence')
        .execute();

      return rows.map((row) => toFact(row));
    },

    readCursor: async (reader) => {
      const row = await db
        .selectFrom('outbox_cursors')
        .select(['sequence', 'retry_through'])
        .where('kind', '=', reader.kind)
        .where('name', '=', reader.name)
        .executeTakeFirst();

      return row === undefined ? null : { sequence: row.sequence, retryThrough: row.retry_through };
    },

    writeCursor: async (reader, cursor) => {
      const values = { sequence: cursor.sequence, retry_through: cursor.retryThrough };

      await db
        .insertInto('outbox_cursors')
        .values({ kind: reader.kind, name: reader.name, ...values })
        .onConflict((conflict) => conflict.columns(['kind', 'name']).doUpdateSet(values))
        .execute();
    },
  };
}

function toFact(row: Selectable<StoreTables['outbox']>): Fact {
  invariant(row.sequence !== null, 'an outbox row has no sequence');

  const fact = parseJSON(row.fact);

  invariant(isRecord(fact), `the fact ${row.sequence} is no JSON object`);

  return factSchema.parse({ ...fact, sequence: row.sequence });
}
