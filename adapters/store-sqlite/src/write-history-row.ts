import type { Insertable, Kysely } from 'kysely';
import { z } from 'zod';
import { parseJSON } from './parse-json.ts';
import type { StoreTables } from './types.ts';
import { writeChange } from './write-change.ts';

export type HistoryRow = Omit<Insertable<StoreTables['history']>, 'sequence' | 'copied'>;

// the kinds of entry that change an evaluation only when it read their key
const readKinds = new Set(['cancel', 'retry', 'report']);

// Appends the row as the item's next history entry, counted from 1. A `cancel`, `retry` or `report`
// entry adds 1 to the change count of a stale item, or of one whose stored evaluation read its key
// or that has none; every other entry adds 1 always.
export async function writeHistoryRow(db: Kysely<StoreTables>, row: HistoryRow): Promise<void> {
  const newest = await db
    .selectFrom('history')
    .select((eb) => eb.fn.max('sequence').as('sequence'))
    .where('item', '=', row.item)
    .executeTakeFirst();

  await db
    .insertInto('history')
    .values({ ...row, sequence: (newest?.sequence ?? 0) + 1, copied: 0 })
    .execute();

  const reads = readKinds.has(row.kind) ? await readFreshReads(db, row.item) : null;

  if (reads === null || (row.key !== null && row.key !== undefined && reads.includes(row.key))) {
    await writeChange(db, row.item);
  }
}

const readsSchema = z.array(z.string());

// null for an item with no stored evaluation, or a stale one
async function readFreshReads(db: Kysely<StoreTables>, item: string): Promise<string[] | null> {
  const row = await db
    .selectFrom('item_evaluations')
    .select(['reads', 'changes', 'evaluated_changes'])
    .where('item', '=', item)
    .executeTakeFirst();

  return row?.reads === null || row?.reads === undefined || row.changes !== row.evaluated_changes
    ? null
    : readsSchema.parse(parseJSON(row.reads));
}
