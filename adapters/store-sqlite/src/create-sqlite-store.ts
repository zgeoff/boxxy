import type { Database } from 'bun:sqlite';
import type {
  ClaimWrite,
  DispatchStore,
  EvaluationWrite,
  StoreTransaction,
  StoredWantedRun,
} from '@boxxy/dispatch';
import { ranWithSchema } from '@boxxy/model';
import { buildSQLiteDialect } from '@zgeoff/kysely-bun-sqlite';
import { Kysely, sql } from 'kysely';
import type { Selectable } from 'kysely';
import invariant from 'tiny-invariant';
import { z } from 'zod';
import { buildAttemptCalls } from './build-attempt-calls.ts';
import { buildHistoryCalls } from './build-history-calls.ts';
import { faultsVersion } from './evaluations/constants.ts';
import { storedFaultsSchema } from './evaluations/stored-faults-schema.ts';
import { buildItemCalls } from './items/build-item-calls.ts';
import { parseSequenceBag } from './items/parse-sequence-bag.ts';
import { buildOutboxCalls } from './outbox/build-outbox-calls.ts';
import { readUnloggedEntries } from './outbox/read-unlogged-entries.ts';
import { parseJSON } from './parse-json.ts';
import { parseTextBag } from './parse-text-bag.ts';
import type { StoreTables } from './types.ts';
import { buildVersionCalls } from './versions/build-version-calls.ts';
import { writeChange } from './write-change.ts';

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
          const before = await readNewestSequence(connection);
          const historyBefore = await readNewestHistoryRow(connection);
          const result = await work(buildTransaction(connection));

          await writeCauses(connection, before);

          const unlogged = await readUnloggedEntries(connection, historyBefore, before);

          invariant(
            unlogged.length === 0,
            `the transaction wrote history with no fact: ${unlogged.join(', ')}`,
          );

          await sql`COMMIT`.execute(connection);

          return result;
        } catch (error) {
          await sql`ROLLBACK`.execute(connection);

          throw error;
        }
      }),
  };
}

// 0 for an empty outbox
async function readNewestSequence(db: Kysely<StoreTables>): Promise<number> {
  const row = await db
    .selectFrom('outbox')
    .select((eb) => eb.fn.max('sequence').as('sequence'))
    .executeTakeFirst();

  return row?.sequence ?? 0;
}

const newestRowSchema = z.object({ row: z.number().nullable() });

// 0 for an empty history
async function readNewestHistoryRow(db: Kysely<StoreTables>): Promise<number> {
  const row = await db
    .selectFrom('history')
    .select(sql`max(rowid)`.as('row'))
    .executeTakeFirstOrThrow();

  return newestRowSchema.parse(row).row ?? 0;
}

const waitingSchema = z.object({ kind: z.literal('waiting') });

const holdSchema = z.object({
  kind: z.literal('hold'),
  reason: z.string(),
  key: z.string().nullable(),
});

const endSchema = z.object({
  kind: z.literal('end'),
  reason: z.string(),
  value: z.unknown().optional(),
});

const evaluationReadSchema = z.object({
  version: z.string(),
  flow: z.string(),
  trigger: z.number(),
  verdict: z.discriminatedUnion('kind', [waitingSchema, holdSchema, endSchema]),
  reads: z.array(z.string()),
  awaits: z.array(z.string()),
});

function buildTransaction(db: Kysely<StoreTables>): StoreTransaction {
  return {
    readWantedRuns: async (item) => {
      const every = db
        .selectFrom('wanted_runs')
        .innerJoin('item_evaluations', 'item_evaluations.item', 'wanted_runs.item')
        .selectAll('wanted_runs')
        .select([
          'item_evaluations.changes',
          'item_evaluations.evaluated_changes',
          'item_evaluations.version',
          'item_evaluations.flow',
        ]);

      const rows = await (
        item === undefined ? every : every.where('wanted_runs.item', '=', item)
      ).execute();

      return rows.map((row) => toStoredWantedRun(row));
    },

    readWantedTimes: async (item) => {
      const wanted = await db
        .selectFrom('wanted_runs')
        .select(['key', 'wanted_at'])
        .where('item', '=', item)
        .execute();

      // An attempt claimed before its key's latest retry gives the key no wanted time.
      const attempts = await db
        .selectFrom('attempts')
        .select(['key', 'wanted_at'])
        .where('item', '=', item)
        .where((eb) => {
          const laterRetry = eb
            .selectFrom('history')
            .select('sequence')
            .whereRef('history.item', '=', 'attempts.item')
            .whereRef('history.key', '=', 'attempts.key')
            .where('history.kind', '=', 'retry')
            .whereRef('history.sequence', '>', 'attempts.history_at_claim');

          return eb.not(eb.exists(laterRetry));
        })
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

    readEvaluatedChanges: async (item) => {
      const row = await db
        .selectFrom('item_evaluations')
        .select('evaluated_changes')
        .where('item', '=', item)
        .executeTakeFirst();

      return row?.evaluated_changes ?? null;
    },

    readEvaluation: async (item) => {
      const row = await db
        .selectFrom('item_evaluations')
        .select(['version', 'flow', 'trigger', 'verdict', 'reads', 'awaits'])
        .where('item', '=', item)
        .executeTakeFirst();

      if (row === undefined || row.version === null) {
        return null;
      }

      return evaluationReadSchema.parse({
        version: row.version,
        flow: row.flow,
        trigger: row.trigger,
        verdict: parseJSON(row.verdict ?? 'null'),
        reads: parseJSON(row.reads ?? 'null'),
        awaits: parseJSON(row.awaits ?? 'null'),
      });
    },

    readFaults: async (item) => {
      const row = await db
        .selectFrom('item_evaluations')
        .select('faults')
        .where('item', '=', item)
        .executeTakeFirst();

      return storedFaultsSchema.parse(parseJSON(row?.faults ?? '[]'));
    },

    addChange: (item) => writeChange(db, item),

    writeClaim: (claim) => writeClaim(db, claim),

    writeEvaluation: (write) => writeEvaluation(db, write),

    removeWantedRun: async (item, key) => {
      await db.deleteFrom('wanted_runs').where('item', '=', item).where('key', '=', key).execute();
    },

    ...buildAttemptCalls(db),
    ...buildHistoryCalls(db),
    ...buildItemCalls(db),
    ...buildOutboxCalls(db),
    ...buildVersionCalls(db),
  };
}

type WantedRunRow = Selectable<StoreTables['wanted_runs']> & {
  readonly changes: number;
  readonly evaluated_changes: number;
  readonly version: string | null;
  readonly flow: string | null;
};

const sortKeySchema = z.array(z.union([z.string(), z.number(), z.boolean(), z.null()])).readonly();
const recipeRanWithSchema = ranWithSchema.unwrap().omit({ recipe: true, input: true });

function toStoredWantedRun(row: WantedRunRow): StoredWantedRun {
  invariant(
    row.version !== null && row.flow !== null,
    `the wanted run ${row.key} of ${row.item} has no stored evaluation`,
  );

  return {
    item: row.item,
    key: row.key,
    step: row.step,
    recipe: row.recipe,
    input: parseJSON(row.input),
    continues: row.continues,
    fields: parseTextBag(row.fields),
    itemType: row.item_type,
    try: row.try === 1,
    ranWith: recipeRanWithSchema.parse(parseJSON(row.ran_with)),
    wantedAt: row.wanted_at,
    pool: row.pool,
    sortKey: row.sort_key === null ? null : sortKeySchema.parse(parseJSON(row.sort_key)),
    attempt: row.attempt,
    version: row.version,
    flow: row.flow,
    stale: row.changes !== row.evaluated_changes,
  };
}

// The attempt keeps the item's newest history sequence at the claim, where a copy of the history
// for a rerun cuts.
async function writeClaim(db: Kysely<StoreTables>, claim: ClaimWrite): Promise<string> {
  const attemptId = `at_${crypto.randomUUID()}`;

  invariant(claim.run.pool !== null, `the claimed run ${claim.run.key} sits in no pool`);

  const newest = await db
    .selectFrom('history')
    .select((eb) => eb.fn.max('sequence').as('sequence'))
    .where('item', '=', claim.run.item)
    .executeTakeFirst();

  const continued =
    claim.run.continues === null
      ? undefined
      : await db
          .selectFrom('attempts')
          .select('attempt_id')
          .where('item', '=', claim.run.item)
          .where('key', '=', claim.run.continues)
          .orderBy('attempt', 'desc')
          .executeTakeFirst();

  await db
    .insertInto('attempts')
    .values({
      attempt_id: attemptId,
      item: claim.run.item,
      item_type: claim.run.itemType,
      flow: claim.run.flow,
      try: claim.run.try ? 1 : 0,
      key: claim.run.key,
      step: claim.run.step,
      attempt: claim.run.attempt,
      recipe: claim.run.recipe,
      version: claim.run.version,
      pool: claim.run.pool,
      continues: claim.run.continues,
      continued: continued?.attempt_id ?? null,
      continued_recorded: 1,
      worker: claim.run.ranWith.worker,
      function: claim.run.ranWith.function,
      state: 'starting',
      input: JSON.stringify(claim.run.input),
      wanted_at: claim.run.wantedAt,
      claimed_at: claim.claimedAt,
      history_at_claim: newest?.sequence ?? 0,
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

  await writeChange(db, claim.run.item);

  return attemptId;
}

const awaitsSchema = z.array(z.string());

async function writeEvaluation(db: Kysely<StoreTables>, write: EvaluationWrite): Promise<void> {
  const before = await db
    .selectFrom('item_evaluations')
    .select(['awaits', 'awaits_through', 'awaits_since'])
    .where('item', '=', write.item)
    .executeTakeFirst();

  // The evaluation's own facts follow this write, so the newest fact here is the last one that
  // the evaluations before it wrote.
  const newestFact = await db
    .selectFrom('outbox')
    .select((eb) => eb.fn.max('sequence').as('sequence'))
    .executeTakeFirst();

  const awaits = awaitsSchema.parse(parseJSON(before?.awaits ?? '[]'));
  const since = parseSequenceBag(before?.awaits_since ?? '{}');

  const waits = collectWaits({
    awaits,
    through: parseSequenceBag(before?.awaits_through ?? '{}'),
    since,
    next: write.evaluation.awaits,
    renewed:
      write.waits === 'carried'
        ? new Set()
        : await readRenewedWaits(db, write.item, since, write.evaluation.awaits),
    newestSequence: newestFact?.sequence ?? 0,
  });

  await db
    .updateTable('item_evaluations')
    .set({
      awaits_through: JSON.stringify(Object.fromEntries(waits.through)),
      awaits_since: JSON.stringify(Object.fromEntries(waits.since)),
      evaluated_changes: write.changes,
      version: write.evaluation.version,
      flow: write.evaluation.flow,
      trigger: write.evaluation.trigger,
      verdict: JSON.stringify(write.evaluation.verdict),
      reads: JSON.stringify(write.evaluation.reads),
      awaits: JSON.stringify(write.evaluation.awaits),
      filings: JSON.stringify(write.evaluation.filings),
      faults: JSON.stringify({ version: faultsVersion, faults: write.evaluation.faults }),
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
        item_type: run.itemType,
        try: run.try ? 1 : 0,
        ran_with: JSON.stringify(run.ranWith),
        attempt: (newest?.attempt ?? 0) + 1,
        wanted_at: run.wantedAt,
        pool: run.pool,
        sort_key: run.sortKey === null ? null : JSON.stringify(run.sortKey),
      })
      .execute();
  }
}

interface WaitsInput {
  // the messages the stored evaluation awaits, the bound each of its waits keeps, and the newest
  // sequence before the evaluation that began each wait
  readonly awaits: readonly string[];
  readonly through: ReadonlyMap<string, number>;
  readonly since: ReadonlyMap<string, number>;

  readonly next: readonly string[];
  readonly renewed: ReadonlySet<string>;

  // the newest outbox sequence before the new evaluation's own facts
  readonly newestSequence: number;
}

interface Waits {
  readonly through: ReadonlyMap<string, number>;
  readonly since: ReadonlyMap<string, number>;
}

// A carried wait keeps its start, and the bound it had or else the newest sequence, which holds
// every report the evaluations before it sent. A wait the new evaluation begins starts at the
// newest sequence and gets no bound, so its own report counts.
function collectWaits(input: WaitsInput): Waits {
  const carried = new Set(
    input.next.filter((message) => input.awaits.includes(message) && !input.renewed.has(message)),
  );

  return {
    through: new Map(
      [...carried].map((message) => [message, input.through.get(message) ?? input.newestSequence]),
    ),
    since: new Map(
      input.next.map((message) => [
        message,
        carried.has(message)
          ? (input.since.get(message) ?? input.newestSequence)
          : input.newestSequence,
      ]),
    ),
  };
}

// Each message the item received after the wait on it began, so the flow read it and any wait on
// that name now is a new one.
async function readRenewedWaits(
  db: Kysely<StoreTables>,
  item: string,
  since: ReadonlyMap<string, number>,
  next: readonly string[],
): Promise<ReadonlySet<string>> {
  const renewed = new Set<string>();

  const started = next.flatMap((message) => {
    const sequence = since.get(message);

    return sequence === undefined ? [] : [{ message, sequence }];
  });

  for (const wait of started) {
    const received = await sql`
      SELECT sequence FROM outbox
      WHERE json_extract(fact, '$.item') = ${item}
        AND json_extract(fact, '$.type') = 'message.received'
        AND json_extract(fact, '$.name') = ${wait.message}
        AND sequence > ${wait.sequence}
      LIMIT 1
    `.execute(db);

    if (received.rows.length > 0) {
      renewed.add(wait.message);
    }
  }

  return renewed;
}

// Each item whose change count the transaction moved takes as its cause the transaction's first fact
// about that item, or else the transaction's first fact, and keeps its cause when the transaction
// wrote none.
async function writeCauses(db: Kysely<StoreTables>, before: number): Promise<void> {
  const first = await db
    .selectFrom('outbox')
    .select((eb) => eb.fn.min('sequence').as('sequence'))
    .where('sequence', '>', before)
    .executeTakeFirst();

  await db
    .updateTable('item_evaluations')
    .set((eb) => ({
      cause: eb.fn.coalesce(
        eb
          .selectFrom('outbox')
          .select((outbox) => outbox.fn.min('sequence').as('sequence'))
          .where('sequence', '>', before)
          .where(
            (outbox) => outbox.fn('json_extract', ['fact', sql.lit('$.item')]),
            '=',
            eb.ref('item_evaluations.item'),
          ),
        eb.val(first?.sequence ?? null),
        eb.ref('cause'),
      ),
      cause_pending: 0,
    }))
    .where('cause_pending', '=', 1)
    .execute();
}
