import { sql } from 'kysely';
import type { Kysely } from 'kysely';
import type { Migration } from 'kysely/migration';

// `return_detail` holds the worker's words for the attempt's return. The three reasons the store
// kept for a worker that could run nothing become `not-now`, with the old reason as the detail.
const statements = [
  sql`ALTER TABLE attempts ADD COLUMN return_detail text`,

  sql`UPDATE attempts SET return_reason = 'not-now', return_detail = return_reason
    WHERE return_reason IN ('capacity', 'host-unavailable', 'usage-limit')`,

  sql`UPDATE outbox SET fact = json_set(
      fact, '$.reason', 'not-now', '$.detail', json_extract(fact, '$.reason')
    )
    WHERE json_extract(fact, '$.type') = 'attempt.returned'
      AND json_extract(fact, '$.reason') IN ('capacity', 'host-unavailable', 'usage-limit')`,

  // The server parses sent facts too, such as for an item's record, and each needs a detail.
  sql`UPDATE outbox SET fact = json_set(fact, '$.detail', NULL)
    WHERE json_extract(fact, '$.type') = 'attempt.returned'
      AND json_type(fact, '$.detail') IS NULL`,
];

export const notNowReturnsMigration: Migration = {
  up: async (db: Kysely<unknown>) => {
    for (const statement of statements) {
      await statement.execute(db);
    }
  },
};
