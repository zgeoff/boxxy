import { sql } from 'kysely';
import type { Kysely } from 'kysely';
import type { Migration } from 'kysely/migration';

// Adds the columns the resume backoff reads; each existing attempt starts with no drop and no try.
const statements = [
  sql`ALTER TABLE attempts ADD COLUMN dropped_at INTEGER`,
  sql`ALTER TABLE attempts ADD COLUMN drops INTEGER NOT NULL DEFAULT 0`,
  sql`ALTER TABLE attempts ADD COLUMN resume_tried_at INTEGER`,
  sql`ALTER TABLE attempts ADD COLUMN resume_tries INTEGER NOT NULL DEFAULT 0`,
];

export const resumeBackoffMigration: Migration = {
  up: async (db: Kysely<unknown>) => {
    for (const statement of statements) {
      await statement.execute(db);
    }
  },
};
