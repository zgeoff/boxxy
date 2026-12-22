import { sql } from 'kysely';
import type { Kysely } from 'kysely';
import type { Migration } from 'kysely/migration';

// Every transaction ends by looking for the changes whose cause is still to set, so the index holds
// only those rows, and the look reads none of the items without one.
export const causePendingMigration: Migration = {
  up: async (db: Kysely<unknown>) => {
    await sql`CREATE INDEX item_evaluations_cause_pending ON item_evaluations (item)
      WHERE cause_pending = 1`.execute(db);
  },
};
