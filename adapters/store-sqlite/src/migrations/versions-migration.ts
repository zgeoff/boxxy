import { sql } from 'kysely';
import type { Kysely } from 'kysely';
import type { Migration } from 'kysely/migration';

// One row per saved version. `bundle` is the built bundle, never the source, because a rebuild after
// a plug-in upgrade can give another hash. `files` is a JSON object from path to text. At most one
// row is live.
const statements = [
  sql`CREATE TABLE versions (
    hash text PRIMARY KEY,
    bundle blob NOT NULL,
    files text NOT NULL,
    live integer NOT NULL DEFAULT 0
  ) STRICT`,

  sql`CREATE UNIQUE INDEX versions_one_live ON versions (live) WHERE live = 1`,
];

export const versionsMigration: Migration = {
  up: async (db: Kysely<unknown>) => {
    for (const statement of statements) {
      await statement.execute(db);
    }
  },
};
