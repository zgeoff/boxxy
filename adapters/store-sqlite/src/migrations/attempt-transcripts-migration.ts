import { sql } from 'kysely';
import type { Kysely } from 'kysely';
import type { Migration } from 'kysely/migration';

// One row per attempt whose session cleanup forgot: the archive file it shares with the other
// attempts of its session, or why the file is missing.
export const attemptTranscriptsMigration: Migration = {
  up: async (db: Kysely<unknown>) => {
    await sql`CREATE TABLE attempt_transcripts (
      attempt TEXT PRIMARY KEY,
      state TEXT NOT NULL,
      path TEXT,
      bytes INTEGER,
      rows INTEGER,
      saved_at INTEGER,
      error TEXT
    ) STRICT`.execute(db);
  },
};
