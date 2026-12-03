import { sql } from 'kysely';
import type { Kysely } from 'kysely';
import type { Migration } from 'kysely/migration';

// An attempt stored before boxxy kept atc's exit text has no exit detail.
export const exitDetailMigration: Migration = {
  up: async (db: Kysely<unknown>) => {
    await sql`ALTER TABLE attempts ADD COLUMN exit_detail TEXT`.execute(db);
  },
};
