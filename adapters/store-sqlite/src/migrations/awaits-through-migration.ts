import { sql } from 'kysely';
import type { Kysely } from 'kysely';
import type { Migration } from 'kysely/migration';

// `awaits_through` maps each awaited message whose wait an earlier evaluation began to the newest
// outbox sequence that wait's report can come from, so a report sent later during the same wait
// doesn't replace it. A message it leaves out takes the item's newest report.
const statements = [sql`ALTER TABLE item_evaluations ADD COLUMN awaits_through text`];

export const awaitsThroughMigration: Migration = {
  up: async (db: Kysely<unknown>) => {
    for (const statement of statements) {
      await statement.execute(db);
    }
  },
};
