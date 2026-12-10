import { sql } from 'kysely';
import type { Kysely } from 'kysely';
import type { Migration } from 'kysely/migration';

// `version` holds the item's version as JSON, and `state` is `open` or `ended`. `cause_pending` is 1
// from a change until the end of the transaction that counted it, which then sets `cause`. A returned
// attempt keeps the item's newest history sequence at its return in `history_at_return`.
const statements = [
  sql`CREATE TABLE items (
    key text NOT NULL PRIMARY KEY,
    type text NOT NULL,
    title text NOT NULL,
    body text,
    fields text NOT NULL,
    version text NOT NULL,
    flow text NOT NULL,
    filed_by text NOT NULL,
    "try" text,
    filed_at integer NOT NULL,
    state text NOT NULL,
    end_reason text,
    end_value text
  ) STRICT`,

  sql`CREATE INDEX items_by_state ON items (state, filed_at)`,

  sql`ALTER TABLE item_evaluations ADD COLUMN cause integer`,
  sql`ALTER TABLE item_evaluations ADD COLUMN cause_pending integer NOT NULL DEFAULT 0`,

  sql`ALTER TABLE attempts ADD COLUMN history_at_return integer`,

  // An attempt that returned before this migration counted its return from its claim.
  sql`UPDATE attempts SET history_at_return = history_at_claim WHERE state = 'returned'`,

  sql`ALTER TABLE history ADD COLUMN name text`,
  sql`ALTER TABLE history ADD COLUMN sender text`,
  sql`ALTER TABLE history ADD COLUMN reason text`,
];

export const itemsMigration: Migration = {
  up: async (db: Kysely<unknown>) => {
    for (const statement of statements) {
      await statement.execute(db);
    }
  },
};
