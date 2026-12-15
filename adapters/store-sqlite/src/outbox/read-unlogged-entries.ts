import type { Kysely } from 'kysely';
import { sql } from 'kysely';
import invariant from 'tiny-invariant';
import { match } from 'ts-pattern';
import type { StoreTables } from '../types.ts';

// Each history row written after the row `afterRow` that no fact after the fact `afterFact`
// describes, named for an error. Each fact describes one row at most. A `filed-item-ended` entry
// needs the filed item to have ended, which wrote its `item.ended`, and no fact of its own.
export async function readUnloggedEntries(
  db: Kysely<StoreTables>,
  afterRow: number,
  afterFact: number,
): Promise<string[]> {
  const rows = await db
    .selectFrom('history')
    .select(['item', 'sequence', 'kind', 'key', 'name', 'attempt_id'])
    .where(sql`rowid`, '>', afterRow)

    // a copied entry keeps the past entry's fact
    .where('copied', '=', 0)
    .execute();

  const unlogged: string[] = [];
  const matched: number[] = [];

  for (const row of rows) {
    const fact = pickEntryFact(row);

    if (fact === null) {
      if ((await readEndedItem(db, row)) === undefined) {
        unlogged.push(`the ${row.kind} entry ${row.sequence} of ${row.item}`);
      }

      continue;
    }

    const sequence = await readUnmatchedFact(db, fact, afterFact, matched);

    if (sequence === null) {
      unlogged.push(`the ${row.kind} entry ${row.sequence} of ${row.item}`);
    } else {
      matched.push(sequence);
    }
  }

  return unlogged;
}

interface EntryRow {
  readonly item: string;
  readonly sequence: number;
  readonly kind: string;
  readonly key: string | null;
  readonly name: string | null;
  readonly attempt_id: string | null;
}

interface EntryFact {
  readonly type: string;

  // each JSON path of the fact with the value it must hold
  readonly fields: readonly (readonly [string, string])[];
}

// null for a `filed-item-ended` entry
function pickEntryFact(row: EntryRow): EntryFact | null {
  const keyed = (type: string, keyPath: string): EntryFact => {
    invariant(row.key !== null, `the ${row.kind} entry ${row.sequence} of ${row.item} has no key`);

    return {
      type,
      fields: [
        ['$.item', row.item],
        [keyPath, row.key],
      ],
    };
  };

  return match(row.kind)
    .returnType<EntryFact | null>()
    .with('cancel', () => keyed('run.cancelled', '$.run.key'))
    .with('retry', () => keyed('run.retried', '$.key'))
    .with('report', () => keyed('report.sent', '$.key'))
    .with('message', () => {
      invariant(row.name !== null, `the message entry ${row.sequence} of ${row.item} has no name`);

      return {
        type: 'message.received',
        fields: [
          ['$.item', row.item],
          ['$.name', row.name],
        ],
      };
    })
    .with('close', () => ({
      type: 'item.ended',
      fields: [['$.item', row.item]],
    }))
    .with('attempt', () => {
      invariant(
        row.attempt_id !== null,
        `the attempt entry ${row.sequence} of ${row.item} has no attempt`,
      );

      return {
        type: 'attempt.settled',
        fields: [
          ['$.item', row.item],
          ['$.attempt.attemptId', row.attempt_id],
        ],
      };
    })
    .with('filed-item-ended', () => null)
    .otherwise((kind) => {
      throw new Error(`the store never writes a history entry of kind ${kind}`);
    });
}

function readEndedItem(db: Kysely<StoreTables>, row: EntryRow) {
  invariant(row.key !== null, `the filed-item-ended entry ${row.sequence} has no key`);

  return db
    .selectFrom('items')
    .select('key')
    .where('key', '=', row.key)
    .where('state', '=', 'ended')
    .executeTakeFirst();
}

// the sequence of the first fact after `afterFact` that describes the row and is not in `matched`;
// null for none
async function readUnmatchedFact(
  db: Kysely<StoreTables>,
  fact: EntryFact,
  afterFact: number,
  matched: readonly number[],
): Promise<number | null> {
  let query = db
    .selectFrom('outbox')
    .select('sequence')
    .where('sequence', '>', afterFact)
    .orderBy('sequence')
    .where((eb) => eb.fn('json_extract', ['fact', sql.lit('$.type')]), '=', fact.type);

  for (const [path, value] of fact.fields) {
    query = query.where((eb) => eb.fn('json_extract', ['fact', sql.lit(path)]), '=', value);
  }

  if (matched.length > 0) {
    query = query.where('sequence', 'not in', matched);
  }

  const found = await query.executeTakeFirst();

  return found?.sequence ?? null;
}
