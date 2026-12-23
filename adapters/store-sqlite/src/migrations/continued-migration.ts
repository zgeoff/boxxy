import { sql } from 'kysely';
import type { Kysely } from 'kysely';
import type { Migration } from 'kysely/migration';

// `continued` holds the attempt the claim took as the predecessor under the run's `continues` key,
// or null when it took none. `continued_recorded` is 0 for an attempt with a `continues` key claimed
// before this migration, whose predecessor the store looks up at each read.
const statements = [
  sql`ALTER TABLE attempts ADD COLUMN continued text`,
  sql`ALTER TABLE attempts ADD COLUMN continued_recorded integer NOT NULL DEFAULT 1`,
  sql`UPDATE attempts SET continued_recorded = 0 WHERE continues IS NOT NULL`,
];

export const continuedMigration: Migration = {
  up: async (db: Kysely<unknown>) => {
    for (const statement of statements) {
      await statement.execute(db);
    }
  },
};
