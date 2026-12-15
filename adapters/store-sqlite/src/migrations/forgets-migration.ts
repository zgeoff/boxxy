import { sql } from 'kysely';
import type { Kysely } from 'kysely';
import type { Migration } from 'kysely/migration';

// `worker` and `function` name the attempt's worker, so dispatch can forget the attempt without the
// version it was claimed under. `forget_failure` holds the error of the latest forget that failed,
// which a later pass tries again until `forgotten_at` is set.
const statements = [
  sql`ALTER TABLE attempts ADD COLUMN worker text`,
  sql`ALTER TABLE attempts ADD COLUMN "function" text`,
  sql`ALTER TABLE attempts ADD COLUMN forgotten_at integer`,
  sql`ALTER TABLE attempts ADD COLUMN forget_failure text`,
  sql`ALTER TABLE attempts ADD COLUMN forget_failed_at integer`,

  // An attempt claimed before this migration takes its worker from its `attempt.claimed` fact.
  sql`UPDATE attempts SET
    worker = (
      SELECT json_extract(outbox.fact, '$.with.worker') FROM outbox
      WHERE json_extract(outbox.fact, '$.item') = attempts.item
        AND json_extract(outbox.fact, '$.type') = 'attempt.claimed'
        AND json_extract(outbox.fact, '$.attempt.attemptId') = attempts.attempt_id
    ),
    "function" = (
      SELECT json_extract(outbox.fact, '$.with.function') FROM outbox
      WHERE json_extract(outbox.fact, '$.item') = attempts.item
        AND json_extract(outbox.fact, '$.type') = 'attempt.claimed'
        AND json_extract(outbox.fact, '$.attempt.attemptId') = attempts.attempt_id
    )`,

  sql`CREATE INDEX attempts_to_forget ON attempts (item, claimed_at) WHERE forgotten_at IS NULL`,

  // finds the items with an open attempt without reading every attempt the store has held
  sql`CREATE INDEX attempts_by_state ON attempts (state, item)`,
];

export const forgetsMigration: Migration = {
  up: async (db: Kysely<unknown>) => {
    for (const statement of statements) {
      await statement.execute(db);
    }
  },
};
