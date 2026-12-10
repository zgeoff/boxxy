import { sql } from 'kysely';
import type { Kysely } from 'kysely';
import type { Migration } from 'kysely/migration';

// AUTOINCREMENT never hands out a sequence again, even once the outbox holds no row, and a rolled
// back insert leaves no gap, since the counter rolls back with it.
const statements = [
  sql`CREATE TABLE outbox (
    sequence integer PRIMARY KEY AUTOINCREMENT,
    fact text NOT NULL
  ) STRICT`,

  sql`CREATE TABLE outbox_cursors (
    kind text NOT NULL,
    name text NOT NULL,
    sequence integer NOT NULL,
    retry_through integer,
    PRIMARY KEY (kind, name)
  ) STRICT`,
];

export const outboxMigration: Migration = {
  up: async (db: Kysely<unknown>) => {
    for (const statement of statements) {
      await statement.execute(db);
    }
  },
};
