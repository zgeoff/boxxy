import { sql } from 'kysely';
import type { Kysely } from 'kysely';
import type { Migration } from 'kysely/migration';

// Times are ms since the epoch, and every json column holds JSON text.
const statements = [
  sql`CREATE TABLE item_evaluations (
    item text NOT NULL PRIMARY KEY,
    changes integer NOT NULL,
    evaluated_changes integer NOT NULL,
    version text,
    flow text,
    "trigger" integer,
    verdict text,
    reads text,
    awaits text,
    filings text,
    faults text
  ) STRICT`,

  sql`CREATE TABLE wanted_runs (
    item text NOT NULL REFERENCES item_evaluations (item),
    key text NOT NULL,
    step text NOT NULL,
    recipe text NOT NULL,
    input text NOT NULL,
    continues text,
    fields text NOT NULL,
    attempt integer NOT NULL,
    wanted_at integer NOT NULL,
    pool text,
    sort_key text,
    PRIMARY KEY (item, key)
  ) STRICT`,

  sql`CREATE TABLE attempts (
    attempt_id text NOT NULL PRIMARY KEY,
    item text NOT NULL,
    key text NOT NULL,
    step text NOT NULL,
    attempt integer NOT NULL,
    recipe text NOT NULL,
    version text NOT NULL,
    state text NOT NULL,
    session text,
    recorded text,
    input text NOT NULL,
    usage text,
    touched text,
    wanted_at integer NOT NULL,
    claimed_at integer NOT NULL,
    history_at_claim integer,
    started_at integer,
    UNIQUE (item, key, attempt)
  ) STRICT`,

  sql`CREATE TABLE seats (
    "limit" text NOT NULL,
    attempt_id text NOT NULL REFERENCES attempts (attempt_id),
    PRIMARY KEY ("limit", attempt_id)
  ) STRICT`,
];

export const dispatchTablesMigration: Migration = {
  up: async (db: Kysely<unknown>) => {
    for (const statement of statements) {
      await statement.execute(db);
    }
  },
};
