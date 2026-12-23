import { collectDeadSessions } from '@boxxy/dispatch';
import type { StoreTransaction, StoredAttempt } from '@boxxy/dispatch';
import { usageSchema } from '@boxxy/model';
import { isOneOf } from '@zgeoff/std';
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
          ...(write.started?.fresh === true && { continued: null, continued_recorded: 1 }),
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

    // SQLite never reorders a CROSS JOIN, so each read starts from the index of the attempts still
    // to forget. With an inner join it starts from every ended or open item.
    readForgettable: async () => {
      const ended = await db
        .selectFrom('attempts')
        .crossJoin('items')
        .select([
          'attempts.attempt_id',
          'attempts.item',
          'attempts.session',
          'attempts.worker',
          'attempts.function',
          'attempts.forget_failure',
          'attempts.claimed_at',
        ])
        .whereRef('items.key', '=', 'attempts.item')
        .where('attempts.forgotten_at', 'is', null)
        .where('items.state', '=', 'ended')
        .where('attempts.state', 'not in', openAttemptStates)
        .where(
          'attempts.item',
          'not in',
          db
            .selectFrom('attempts as open')
            .select('open.item')
            .where('open.state', 'in', openAttemptStates),
        )
        .execute();

      const open = await readDeadSessionRows(db);

      return [...ended, ...open]
        .toSorted(
          (first, second) =>
            first.claimed_at - second.claimed_at ||
            first.attempt_id.localeCompare(second.attempt_id),
        )
        .map((row) => ({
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
        value: JSON.stringify(write.value),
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
  const continued = await readContinued(db, row);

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
    usage: row.usage === null ? null : usageSchema.parse(parseJSON(row.usage)),
    claimedAt: row.claimed_at,
    startedAt: row.started_at,
    cancelled: cancel !== undefined,
  };
}

// The attempt the claim recorded as the predecessor, with its session as it is now. An attempt
// claimed before the store recorded it takes the newest attempt under its `continues` key.
function readContinued(
  db: Kysely<StoreTables>,
  row: Selectable<StoreTables['attempts']>,
): Promise<{ attempt_id: string; session: string | null } | undefined> {
  const predecessor = db.selectFrom('attempts').select(['attempt_id', 'session']);

  if (row.continued_recorded === 1) {
    return row.continued === null
      ? Promise.resolve(undefined)
      : predecessor.where('attempt_id', '=', row.continued).executeTakeFirst();
  }

  return row.continues === null
    ? Promise.resolve(undefined)
    : predecessor
        .where('item', '=', row.item)
        .where('key', '=', row.continues)
        .orderBy('attempt', 'desc')
        .executeTakeFirst();
}

// The attempts still to forget of the open items whose sessions no run can continue. A dead
// session holds only closed attempts that a newer attempt under their key superseded, so the read
// looks only at the open items that hold such an attempt.
async function readDeadSessionRows(db: Kysely<StoreTables>) {
  const superseded = await db
    .selectFrom('attempts')
    .crossJoin('items')
    .select('attempts.item')
    .distinct()
    .whereRef('items.key', '=', 'attempts.item')
    .where('attempts.forgotten_at', 'is', null)
    .where('items.state', '=', 'open')
    .where('attempts.state', 'not in', openAttemptStates)
    .where((eb) =>
      eb.exists(
        eb
          .selectFrom('attempts as later')
          .select('later.attempt_id')
          .whereRef('later.item', '=', 'attempts.item')
          .whereRef('later.key', '=', 'attempts.key')
          .whereRef('later.attempt', '>', 'attempts.attempt'),
      ),
    )
    .execute();

  if (superseded.length === 0) {
    return [];
  }

  const rows = await db
    .selectFrom('attempts')
    .select((eb) => [
      'attempts.attempt_id',
      'attempts.item',
      'attempts.session',
      'attempts.worker',
      'attempts.function',
      'attempts.forget_failure',
      'attempts.claimed_at',
      'attempts.state',
      'attempts.continued',
      'attempts.continued_recorded',
      eb
        .not(
          eb.exists(
            eb
              .selectFrom('attempts as later')
              .select('later.attempt_id')
              .whereRef('later.item', '=', 'attempts.item')
              .whereRef('later.key', '=', 'attempts.key')
              .whereRef('later.attempt', '>', 'attempts.attempt'),
          ),
        )
        .as('newest'),
    ])
    .where(
      'attempts.item',
      'in',
      superseded.map((row) => row.item),
    )
    .where('attempts.forgotten_at', 'is', null)
    .execute();

  const dead = new Set(
    collectDeadSessions(
      rows.map((row) => ({
        attemptId: row.attempt_id,
        item: row.item,
        continued:
          row.continued_recorded === 1
            ? { kind: 'recorded', attemptId: row.continued }
            : { kind: 'unrecorded' },
        open: isOneOf(row.state, openAttemptStates),
        newest: Boolean(row.newest),
      })),
    ),
  );

  return rows.filter((row) => dead.has(row.attempt_id));
}
