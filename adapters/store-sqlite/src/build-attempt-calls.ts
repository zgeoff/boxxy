import type { StoreTransaction, StoredAttempt } from '@boxxy/dispatch';
import { usageSchema } from '@boxxy/model';
import type { HostedAttempt } from '@boxxy/model';
import type { Kysely, Selectable } from 'kysely';
import { z } from 'zod';
import { openAttemptStates } from './constants.ts';
import { parseJSON } from './parse-json.ts';
import { parseTextBag } from './parse-text-bag.ts';
import type { StoreTables } from './types.ts';
import { writeChange } from './write-change.ts';
import { writeHistoryRow } from './write-history-row.ts';

type AttemptCalls = Pick<
  StoreTransaction,
  | 'readAttempt'
  | 'readOpenAttempts'
  | 'writeAttemptState'
  | 'writeAttemptReading'
  | 'readForgettable'
  | 'writeForgotten'
  | 'writeLateSession'
  | 'writeForgetFailure'
  | 'writeSettle'
  | 'writeReturn'
  | 'readPoolBackoffs'
  | 'writePoolBackoff'
  | 'removePoolBackoff'
>;

// The store's calls on attempts and pool back-offs, inside one transaction.
export function buildAttemptCalls(db: Kysely<StoreTables>): AttemptCalls {
  return {
    readAttempt: async (attemptId) => {
      const row = await db
        .selectFrom('attempts')
        .selectAll()
        .where('attempt_id', '=', attemptId)
        .executeTakeFirst();

      return row === undefined ? null : readStoredAttempt(db, row);
    },

    readOpenAttempts: async (item) => {
      const every = db
        .selectFrom('attempts')
        .selectAll()
        .where('state', 'in', openAttemptStates)
        .orderBy('claimed_at')
        .orderBy('attempt_id');

      const rows = await (item === undefined ? every : every.where('item', '=', item)).execute();

      return Promise.all(rows.map((row) => readStoredAttempt(db, row)));
    },

    writeAttemptState: async (write) => {
      await db
        .updateTable('attempts')
        .set({
          state: write.state,
          ...(write.started && {
            session: write.started.session,
            recorded: JSON.stringify(write.started.recorded),
            started_at: write.started.startedAt,
          }),
        })
        .where('attempt_id', '=', write.attemptId)
        .execute();
    },

    writeAttemptReading: async (write) => {
      await db
        .updateTable('attempts')
        .set({ usage: JSON.stringify(write.usage), last_activity_at: write.lastActivityAt })
        .where('attempt_id', '=', write.attemptId)
        .execute();
    },

    // SQLite never reorders a CROSS JOIN, so the read starts from the index of the attempts still to
    // forget. With an inner join it starts from every ended item.
    readForgettable: async () => {
      const openItems = db
        .selectFrom('attempts as open')
        .select('open.item')
        .where('open.state', 'in', openAttemptStates);

      const rows = await db
        .selectFrom('attempts')
        .crossJoin('items')
        .select([
          'attempts.attempt_id',
          'attempts.item',
          'attempts.session',
          'attempts.worker',
          'attempts.function',
          'attempts.forget_failure',
        ])
        .whereRef('items.key', '=', 'attempts.item')
        .where('attempts.forgotten_at', 'is', null)
        .where('attempts.state', 'not in', openAttemptStates)
        .where((where) => {
          const newerAttempts = where
            .selectFrom('attempts as newer')
            .select('newer.attempt_id')
            .whereRef('newer.item', '=', 'attempts.item')
            .whereRef('newer.key', '=', 'attempts.key')
            .whereRef('newer.attempt', '>', 'attempts.attempt');

          const continuations = where
            .selectFrom('attempts as continuation')
            .select('continuation.attempt_id')
            .whereRef('continuation.item', '=', 'attempts.item')
            .whereRef('continuation.continues', '=', 'attempts.key');

          const isEnded = where.and([
            where('items.state', '=', 'ended'),
            where('attempts.item', 'not in', openItems),
          ]);

          // A refused start stores no usage. A `not-now` reading stores one, and its attempt can still
          // get a session from a late start answer.
          const hasNoSessionToResume = where.or([
            where('attempts.return_reason', 'is not', 'not-now'),
            where.and([where('attempts.session', 'is', null), where('attempts.usage', 'is', null)]),
          ]);

          const isReplaced = where.and([
            where('attempts.continues', 'is', null),
            hasNoSessionToResume,
            where.exists(newerAttempts),
            where.not(where.exists(continuations)),
          ]);

          return where.or([isEnded, isReplaced]);
        })
        .orderBy('attempts.claimed_at')
        .orderBy('attempts.attempt_id')
        .execute();

      return rows.map((row) => ({
        attemptId: row.attempt_id,
        item: row.item,
        session: row.session,
        worker: row.worker,
        function: row.function,
        failure: row.forget_failure,
      }));
    },

    writeForgotten: async (write) => {
      await db
        .updateTable('attempts')
        .set({ forgotten_at: write.at })
        .where('attempt_id', '=', write.attemptId)
        .execute();
    },

    writeLateSession: async (write) => {
      await db
        .updateTable('attempts')
        .set({ session: write.session, forgotten_at: null })
        .where('attempt_id', '=', write.attemptId)
        .execute();
    },

    writeForgetFailure: async (write) => {
      await db
        .updateTable('attempts')
        .set({ forget_failure: write.failure, forget_failed_at: write.at })
        .where('attempt_id', '=', write.attemptId)
        .execute();
    },

    writeSettle: async (write) => {
      const row = await db
        .updateTable('attempts')
        .set({
          state: write.state,
          usage: write.usage === null ? null : JSON.stringify(write.usage),
          touched: JSON.stringify(write.touched),
        })
        .where('attempt_id', '=', write.attemptId)
        .returning(['item', 'key', 'step'])
        .executeTakeFirstOrThrow();

      await db.deleteFrom('seats').where('attempt_id', '=', write.attemptId).execute();

      await writeHistoryRow(db, {
        item: row.item,
        kind: 'attempt',
        key: row.key,
        step: row.step,
        attempt_id: write.attemptId,
        settled: JSON.stringify(write.settled),
        value: JSON.stringify(write.value ?? null),
      });
    },

    // The attempt keeps the item's newest history sequence at the return, so a retry entry with a
    // higher sequence sets the return aside.
    writeReturn: async (write) => {
      const newest = await db
        .selectFrom('history')
        .innerJoin('attempts', 'attempts.item', 'history.item')
        .select((eb) => eb.fn.max('history.sequence').as('sequence'))
        .where('attempts.attempt_id', '=', write.attemptId)
        .executeTakeFirst();

      const row = await db
        .updateTable('attempts')
        .set({
          state: 'returned',
          history_at_return: newest?.sequence ?? 0,
          return_reason: write.reason,
          return_detail: write.detail,
          usage: write.usage === null ? null : JSON.stringify(write.usage),
        })
        .where('attempt_id', '=', write.attemptId)
        .returning('item')
        .executeTakeFirstOrThrow();

      await db.deleteFrom('seats').where('attempt_id', '=', write.attemptId).execute();

      await writeChange(db, row.item);
    },

    readPoolBackoffs: async () => {
      const rows = await db.selectFrom('pool_backoffs').selectAll().execute();

      return new Map(rows.map((row) => [row.pool, { returns: row.returns, until: row.until }]));
    },

    writePoolBackoff: async (pool, backoff) => {
      await db
        .insertInto('pool_backoffs')
        .values({ pool, returns: backoff.returns, until: backoff.until })
        .onConflict((conflict) =>
          conflict.column('pool').doUpdateSet({ returns: backoff.returns, until: backoff.until }),
        )
        .execute();
    },

    removePoolBackoff: async (pool) => {
      await db.deleteFrom('pool_backoffs').where('pool', '=', pool).execute();
    },
  };
}

const stateSchema = z.enum([
  'starting',
  'reconciling',
  'running',
  'closing',
  'succeeded',
  'failed',
  'returned',
  'cancelled',
]);

// A cancel counts once its entry commits after the claim, which the entry's sequence past the
// attempt's history sequence at the claim shows.
async function readStoredAttempt(
  db: Kysely<StoreTables>,
  row: Selectable<StoreTables['attempts']>,
): Promise<StoredAttempt> {
  const continued =
    row.continues === null
      ? undefined
      : await db
          .selectFrom('attempts')
          .select(['attempt_id', 'session'])
          .where('item', '=', row.item)
          .where('key', '=', row.continues)
          .orderBy('attempt', 'desc')
          .executeTakeFirst();

  const resumable = await readResumable(db, row);

  const cancel = await db
    .selectFrom('history')
    .select('sequence')
    .where('item', '=', row.item)
    .where('key', '=', row.key)
    .where('kind', '=', 'cancel')
    .where('sequence', '>', row.history_at_claim)
    .executeTakeFirst();

  return {
    attemptId: row.attempt_id,
    item: row.item,
    itemType: row.item_type,
    flow: row.flow,
    key: row.key,
    step: row.step,
    recipe: row.recipe,
    try: row.try === 1,
    version: row.version,
    worker: row.worker,
    function: row.function,
    attempt: row.attempt,
    input: parseJSON(row.input),
    pool: row.pool,
    state: stateSchema.parse(row.state),
    session: row.session,
    recorded: row.recorded === null ? null : parseTextBag(row.recorded),
    continues:
      continued === undefined
        ? null
        : { attemptId: continued.attempt_id, session: continued.session },
    resumable,
    usage: row.usage === null ? null : usageSchema.parse(parseJSON(row.usage)),
    claimedAt: row.claimed_at,
    startedAt: row.started_at,
    cancelled: cancel !== undefined,
  };
}

// A session that a late start answer stored counts too. Dispatch stops that session, and a stopped
// session can still be resumed.
async function readResumable(
  db: Kysely<StoreTables>,
  row: Selectable<StoreTables['attempts']>,
): Promise<HostedAttempt | null> {
  const earlier = await db
    .selectFrom('attempts')
    .select([
      'attempt_id',
      'session',
      'worker',
      'function',
      'return_reason',
      'history_at_return',
      'forgotten_at',
    ])
    .where('item', '=', row.item)
    .where('key', '=', row.key)
    .where('attempt', '<', row.attempt)
    .where((where) =>
      where.or([where('return_reason', 'is not', 'not-now'), where('session', 'is not', null)]),
    )
    .orderBy('attempt', 'desc')
    .executeTakeFirst();

  if (
    earlier === undefined ||
    earlier.return_reason !== 'not-now' ||
    earlier.forgotten_at !== null ||
    earlier.worker === null ||
    earlier.worker !== row.worker ||
    earlier.function !== row.function
  ) {
    return null;
  }

  const retry = await db
    .selectFrom('history')
    .select('sequence')
    .where('item', '=', row.item)
    .where('key', '=', row.key)
    .where('kind', '=', 'retry')
    .where('sequence', '>', earlier.history_at_return ?? 0)
    .where('sequence', '<=', row.history_at_claim)
    .executeTakeFirst();

  return retry === undefined ? { attemptId: earlier.attempt_id, session: earlier.session } : null;
}
