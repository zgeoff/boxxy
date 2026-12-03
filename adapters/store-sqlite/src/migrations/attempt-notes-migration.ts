import { sql } from 'kysely';
import type { Kysely } from 'kysely';
import type { Migration } from 'kysely/migration';

// The progress notes that a session writes on its attempt, numbered 1, 2, 3… per attempt.
export const attemptNotesMigration: Migration = {
  up: async (db: Kysely<unknown>) => {
    await sql`CREATE TABLE attempt_notes (
      attempt TEXT NOT NULL,
      seq INTEGER NOT NULL,
      at INTEGER NOT NULL,
      text TEXT NOT NULL,
      PRIMARY KEY (attempt, seq)
    ) STRICT`.execute(db);
  },
};
