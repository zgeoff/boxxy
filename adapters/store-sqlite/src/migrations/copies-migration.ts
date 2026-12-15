import { sql } from 'kysely';
import type { Kysely } from 'kysely';
import type { Migration } from 'kysely/migration';

// `copy` holds a try item's copy as JSON, or null. A history row with `copied` 1 is an entry a try
// item copied from a past item, which needs no fact of its own. The outbox index finds an item's
// facts.
const statements = [
  sql`ALTER TABLE items ADD COLUMN copy text`,
  sql`ALTER TABLE history ADD COLUMN copied integer NOT NULL DEFAULT 0`,
  sql`CREATE INDEX outbox_by_item ON outbox (json_extract(fact, '$.item'), sequence)`,
];

export const copiesMigration: Migration = {
  up: async (db: Kysely<unknown>) => {
    for (const statement of statements) {
      await statement.execute(db);
    }
  },
};
