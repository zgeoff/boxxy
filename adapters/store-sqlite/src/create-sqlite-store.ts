import type { Database } from 'bun:sqlite';
import type {
  ClaimWrite,
  DispatchStore,
  EvaluationWrite,
  FieldBag,
  StoreTransaction,
  StoredWantedRun,
} from '@boxxy/dispatch';
import { buildSQLiteDialect } from '@zgeoff/kysely-bun-sqlite';
import { isRecord } from '@zgeoff/std';
import { Kysely, sql } from 'kysely';
import type { Selectable } from 'kysely';
import invariant from 'tiny-invariant';
import { z } from 'zod';
import type { StoreTables } from './types.ts';

// The opener owns the handle: the store neither migrates nor closes it.
export function createSQLiteStore(sqlite: Database): DispatchStore {
  const db = new Kysely<StoreTables>({ dialect: buildSQLiteDialect(sqlite) });

  return {
    // IMMEDIATE takes the write lock at the start, so a transaction that reads and then writes
    // never fails on a lock another writer took after its read.
    withTransaction: (work) =>
      db.connection().execute(async (connection) => {
        await sql`BEGIN IMMEDIATE`.execute(connection);

        try {
          const result = await work(buildTransaction(connection));

          await sql`COMMIT`.execute(connection);

          return result;
        } catch (error) {
          await sql`ROLLBACK`.execute(connection);

          throw error;
        }
      }),
  };
}

function buildTransaction(db: Kysely<StoreTables>): StoreTransaction {
  return {
    readWantedRuns: async () => {
      const rows = await db
        .selectFrom('wanted_runs')
        .innerJoin('item_evaluations', 'item_evaluations.item', 'wanted_runs.item')
        .selectAll('wanted_runs')
        .select([
          'item_evaluations.changes',
          'item_evaluations.evaluated_changes',
          'item_evaluations.version',
        ])
        .execute();

      return rows.map((row) => toStoredWantedRun(row));
    },

    readWantedTimes: async (item) => {
      const wanted = await db
        .selectFrom('wanted_runs')
        .select(['key', 'wanted_at'])
        .where('item', '=', item)
        .execute();

      const attempts = await db
        .selectFrom('attempts')
        .select(['key', 'wanted_at'])
        .where('item', '=', item)
        .orderBy('attempt')
        .execute();

      // A later row of a key overwrites an earlier one, so the wanted run wins over every attempt,
      // and the newest attempt over older ones.
      const times = new Map([...attempts, ...wanted].map((row) => [row.key, row.wanted_at]));

      return [...times].map(([key, wantedAt]) => ({ key, wantedAt }));
    },

    readSeatCounts: async () => {
      const rows = await db
        .selectFrom('seats')
        .select(['limit', (eb) => eb.fn.countAll<number>().as('held')])
        .groupBy('limit')
        .execute();

      return new Map(rows.map((row) => [row.limit, row.held]));
    },

    readChanges: async (item) => {
      const row = await db
        .selectFrom('item_evaluations')
        .select('changes')
        .where('item', '=', item)
        .executeTakeFirst();

      return row?.changes ?? null;
    },

    addChange: async (item) => {
      await db
        .insertInto('item_evaluations')
        .values({ item, changes: 1, evaluated_changes: 0 })
        .onConflict((conflict) =>
          conflict.column('item').doUpdateSet({ changes: sql`changes + 1` }),
        )
        .execute();
    },

    writeClaim: (claim) => writeClaim(db, claim),

    writeEvaluation: (write) => writeEvaluation(db, write),
  };
}

type WantedRunRow = Selectable<StoreTables['wanted_runs']> & {
  readonly changes: number;
  readonly evaluated_changes: number;
  readonly version: string | null;
};

const sortKeySchema = z.array(z.union([z.string(), z.number(), z.boolean(), z.null()])).readonly();

function toStoredWantedRun(row: WantedRunRow): StoredWantedRun {
  invariant(
    row.version !== null,
    `the wanted run ${row.key} of ${row.item} has no stored evaluation`,
  );

  return {
    item: row.item,
    key: row.key,
    step: row.step,
    recipe: row.recipe,
    input: parseJSON(row.input),
    continues: row.continues,
    fields: parseFieldBag(row.fields),
    wantedAt: row.wanted_at,
    pool: row.pool,
    sortKey: row.sort_key === null ? null : sortKeySchema.parse(parseJSON(row.sort_key)),
    attempt: row.attempt,
    version: row.version,
    stale: row.changes !== row.evaluated_changes,
  };
}

function parseJSON(text: string): unknown {
  const value: unknown = JSON.parse(text);

  return value;
}

// zod's record parse assigns each key, so a field named `__proto__` would set the prototype and
// vanish. Parsing the entries keeps every field as an own property.
const fieldEntriesSchema = z.array(z.tuple([z.string(), z.string()]));

function parseFieldBag(text: string): FieldBag {
  const bag = parseJSON(text);

  invariant(isRecord(bag), 'a stored field bag is no JSON object');

  return Object.fromEntries(fieldEntriesSchema.parse(Object.entries(bag)));
}

async function writeClaim(db: Kysely<StoreTables>, claim: ClaimWrite): Promise<string> {
  const attemptId = `at_${crypto.randomUUID()}`;

  await db
    .insertInto('attempts')
    .values({
      attempt_id: attemptId,
      item: claim.run.item,
      key: claim.run.key,
      step: claim.run.step,
      attempt: claim.run.attempt,
      recipe: claim.run.recipe,
      version: claim.run.version,
      state: 'starting',
      input: JSON.stringify(claim.run.input),
      wanted_at: claim.run.wantedAt,
      claimed_at: claim.claimedAt,
    })
    .execute();

  for (const limit of claim.seats) {
    await db.insertInto('seats').values({ limit, attempt_id: attemptId }).execute();
  }

  await db
    .deleteFrom('wanted_runs')
    .where('item', '=', claim.run.item)
    .where('key', '=', claim.run.key)
    .execute();

  await db
    .updateTable('item_evaluations')
    .set({ changes: sql`changes + 1` })
    .where('item', '=', claim.run.item)
    .execute();

  return attemptId;
}

async function writeEvaluation(db: Kysely<StoreTables>, write: EvaluationWrite): Promise<void> {
  await db
    .updateTable('item_evaluations')
    .set({
      evaluated_changes: write.changes,
      version: write.evaluation.version,
      flow: write.evaluation.flow,
      trigger: write.evaluation.trigger,
      verdict: JSON.stringify(write.evaluation.verdict),
      reads: JSON.stringify(write.evaluation.reads),
      awaits: JSON.stringify(write.evaluation.awaits),
      filings: JSON.stringify(write.evaluation.filings),
      faults: JSON.stringify(write.evaluation.faults),
    })
    .where('item', '=', write.item)
    .execute();

  await db.deleteFrom('wanted_runs').where('item', '=', write.item).execute();

  for (const run of write.wanted) {
    const newest = await db
      .selectFrom('attempts')
      .select((eb) => eb.fn.max('attempt').as('attempt'))
      .where('item', '=', write.item)
      .where('key', '=', run.key)
      .executeTakeFirst();

    await db
      .insertInto('wanted_runs')
      .values({
        item: write.item,
        key: run.key,
        step: run.step,
        recipe: run.recipe,
        input: JSON.stringify(run.input),
        continues: run.continues,
        fields: JSON.stringify(run.fields),
        attempt: (newest?.attempt ?? 0) + 1,
        wanted_at: run.wantedAt,
        pool: run.pool,
        sort_key: run.sortKey === null ? null : JSON.stringify(run.sortKey),
      })
      .execute();
  }
}
