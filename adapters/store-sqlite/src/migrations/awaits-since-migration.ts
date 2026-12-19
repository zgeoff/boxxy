import { sql } from 'kysely';
import type { Kysely } from 'kysely';
import type { Migration } from 'kysely/migration';

// `awaits_since` maps each awaited message to the newest outbox sequence before the evaluation that
// began its wait. A row stored before the column takes the sequence before its trigger, since a
// flow awaits a message only once it has read each one of that name, the trigger included.
const statements = [
  sql`ALTER TABLE item_evaluations ADD COLUMN awaits_since text`,
  sql`
    UPDATE item_evaluations
    SET awaits_since = (
      SELECT json_group_object(awaited.value, item_evaluations."trigger" - 1)
      FROM json_each(item_evaluations.awaits) AS awaited
    )
    WHERE awaits IS NOT NULL AND "trigger" IS NOT NULL
  `,
];

export const awaitsSinceMigration: Migration = {
  up: async (db: Kysely<unknown>) => {
    for (const statement of statements) {
      await statement.execute(db);
    }
  },
};
