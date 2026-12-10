import type { Insertable, Kysely } from 'kysely';
import type { StoreTables } from './types.ts';
import { writeChange } from './write-change.ts';

export type HistoryRow = Omit<Insertable<StoreTables['history']>, 'sequence'>;

// Appends the row as the item's next history entry, counted from 1, and adds 1 to the item's change
// count.
export async function writeHistoryRow(db: Kysely<StoreTables>, row: HistoryRow): Promise<void> {
  const newest = await db
    .selectFrom('history')
    .select((eb) => eb.fn.max('sequence').as('sequence'))
    .where('item', '=', row.item)
    .executeTakeFirst();

  await db
    .insertInto('history')
    .values({ ...row, sequence: (newest?.sequence ?? 0) + 1 })
    .execute();

  await writeChange(db, row.item);
}
