import { sql } from 'kysely';
import type { Kysely } from 'kysely';
import type { StoreTables } from './types.ts';

// Adds 1 to the item's change count, which starts at 1 for an item the store has never counted.
export async function writeChange(db: Kysely<StoreTables>, item: string): Promise<void> {
  await db
    .insertInto('item_evaluations')
    .values({ item, changes: 1, evaluated_changes: 0 })
    .onConflict((conflict) => conflict.column('item').doUpdateSet({ changes: sql`changes + 1` }))
    .execute();
}
