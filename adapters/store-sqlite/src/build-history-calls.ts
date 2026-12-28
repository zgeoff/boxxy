import type { HistoryWrite, KeyReturns, StoreTransaction } from '@boxxy/dispatch';
import type { HistoryEntry } from '@boxxy/model';
import { returnReasonSchema, settledSchema } from '@boxxy/model';
import { sql } from 'kysely';
import type { Kysely } from 'kysely';
import invariant from 'tiny-invariant';
import { match } from 'ts-pattern';
import { parseJSON } from './parse-json.ts';
import { parseTextBag } from './parse-text-bag.ts';
import type { StoreTables } from './types.ts';
import type { HistoryRow } from './write-history-row.ts';
import { writeHistoryRow } from './write-history-row.ts';

type HistoryCalls = Pick<
  StoreTransaction,
  'writeHistoryEntry' | 'readHistory' | 'readClaimCut' | 'writeCopiedHistory' | 'readReturns'
>;

// The store's calls on an item's history, inside one transaction.
export function buildHistoryCalls(db: Kysely<StoreTables>): HistoryCalls {
  return {
    writeHistoryEntry: (write) => writeHistoryRow(db, toHistoryRow(write)),

    readHistory: (item) => readHistoryUpTo(db, item, Number.MAX_SAFE_INTEGER),

    readClaimCut: async (item, key) => {
      const first = await db
        .selectFrom('attempts')
        .select(['history_at_claim', 'recorded'])
        .where('item', '=', item)
        .where('key', '=', key)
        .orderBy('attempt')
        .executeTakeFirst();

      if (first === undefined) {
        return null;
      }

      return {
        through: first.history_at_claim,
        history: await readHistoryUpTo(db, item, first.history_at_claim),
        recorded: first.recorded === null ? null : parseTextBag(first.recorded),
      };
    },

    // An attempt entry keeps naming the past item's attempt, so it reads its run's fields from it.
    writeCopiedHistory: async (write) => {
      await db
        .insertInto('history')
        .columns([
          'item',
          'sequence',
          'kind',
          'key',
          'step',
          'attempt_id',
          'settled',
          'value',
          'name',
          'sender',
          'reason',
          'copied',
        ])
        .expression((eb) =>
          eb
            .selectFrom('history')
            .select([
              eb.val(write.item).as('item'),
              'sequence',
              'kind',
              toCopiedKey(write.unscope).as('key'),
              'step',
              'attempt_id',
              'settled',
              'value',
              'name',
              'sender',
              'reason',
              eb.val(1).as('copied'),
            ])
            .where('item', '=', write.from)
            .where('sequence', '<=', write.through),
        )
        .execute();
    },

    // An attempt returned after the key's latest retry has a history sequence at its return no lower
    // than the retry entry's. A key's claims return in attempt-number order, so the highest holds the
    // newest reason, which an older row may lack.
    readReturns: async (item) => {
      const retries = await db
        .selectFrom('history')
        .select(['key', (eb) => eb.fn.max('sequence').as('sequence')])
        .where('item', '=', item)
        .where('kind', '=', 'retry')
        .groupBy('key')
        .execute();

      const returned = await db
        .selectFrom('attempts')
        .select(['key', 'history_at_return', 'return_reason', 'return_detail'])
        .where('item', '=', item)
        .where('state', '=', 'returned')
        .orderBy('attempt')
        .execute();

      const returns = new Map<string, KeyReturns>();

      for (const attempt of returned) {
        const retry = retries.find((row) => row.key === attempt.key)?.sequence ?? 0;

        invariant(
          attempt.history_at_return !== null,
          `the returned attempt under ${attempt.key} has no history sequence at its return`,
        );

        if (attempt.history_at_return >= retry) {
          const reason =
            attempt.return_reason === null ? null : returnReasonSchema.parse(attempt.return_reason);

          const lostBefore = returns.get(attempt.key)?.lostCount ?? 0;

          returns.set(attempt.key, {
            lostCount: reason === 'lost' ? lostBefore + 1 : lostBefore,
            lastReason: reason,
            lastDetail: attempt.return_detail,
          });
        }
      }

      return Object.fromEntries(returns);
    },
  };
}

// Each kind fills its own columns: a message's and a report's name in `name`, a message's sender in
// `sender`, and a close's or an ended item's reason in `reason`.
function toHistoryRow(write: HistoryWrite): HistoryRow {
  const empty = {
    key: null,
    step: null,
    name: null,
    sender: null,
    reason: null,
    value: null,
  };

  return match(write)
    .returnType<HistoryRow>()
    .with({ kind: 'cancel' }, (cancel) => ({ ...empty, ...cancel }))
    .with({ kind: 'retry' }, (retry) => ({ ...empty, ...retry }))
    .with({ kind: 'filed-item-ended' }, (ended) => ({
      ...empty,
      ...ended,
      value: JSON.stringify(ended.value ?? null),
    }))
    .with({ kind: 'report' }, (report) => ({
      ...empty,
      item: report.item,
      kind: report.kind,
      key: report.key,
      name: report.report,
    }))
    .with({ kind: 'message' }, (message) => ({
      ...empty,
      item: message.item,
      kind: message.kind,
      name: message.name,
      sender: message.by,
      value: JSON.stringify(message.value ?? null),
    }))
    .with({ kind: 'close' }, (close) => ({ ...empty, ...close }))
    .exhaustive();
}

// oldest first
async function readHistoryUpTo(
  db: Kysely<StoreTables>,
  item: string,
  sequence: number,
): Promise<HistoryEntry[]> {
  const rows = await db
    .selectFrom('history')
    .leftJoin('attempts', 'attempts.attempt_id', 'history.attempt_id')
    .select([
      'history.sequence',
      'history.kind',
      'history.key',
      'history.step',
      'history.attempt_id',
      'history.settled',
      'history.value',
      'history.name',
      'history.sender',
      'history.reason',
      'attempts.recipe',
      'attempts.version',
      'attempts.attempt',
      'attempts.input',
    ])
    .where('history.item', '=', item)
    .where('history.sequence', '<=', sequence)
    .orderBy('history.sequence')
    .execute();

  return rows.map((row) => toHistoryEntry(row));
}

interface HistoryEntryRow {
  readonly sequence: number;
  readonly kind: string;
  readonly key: string | null;
  readonly step: string | null;
  readonly attempt_id: string | null;
  readonly settled: string | null;
  readonly value: string | null;
  readonly name: string | null;
  readonly sender: string | null;
  readonly reason: string | null;
  readonly recipe: string | null;
  readonly version: string | null;
  readonly attempt: number | null;
  readonly input: string | null;
}

// The store writes only these kinds of entry, each with the columns its kind fills.
function toHistoryEntry(row: HistoryEntryRow): HistoryEntry {
  return match(row.kind)
    .returnType<HistoryEntry>()
    .with('attempt', () => {
      invariant(
        row.key !== null &&
          row.step !== null &&
          row.attempt_id !== null &&
          row.settled !== null &&
          row.recipe !== null &&
          row.version !== null &&
          row.attempt !== null &&
          row.input !== null,
        `the attempt entry ${row.sequence} lacks a column`,
      );

      return {
        kind: 'attempt',
        sequence: row.sequence,
        key: row.key,
        step: row.step,
        recipe: row.recipe,
        version: row.version,
        attemptId: row.attempt_id,
        attempt: row.attempt,
        input: parseJSON(row.input),
        settled: settledSchema.parse(parseJSON(row.settled)),

        // an earlier version stored no text for an outcome with no value
        value: row.value === null ? null : parseJSON(row.value),
      };
    })
    .with('cancel', () => {
      invariant(
        row.key !== null && row.step !== null,
        `the cancel entry ${row.sequence} lacks a column`,
      );

      return { kind: 'cancel', sequence: row.sequence, key: row.key, step: row.step };
    })
    .with('retry', () => {
      invariant(row.key !== null, `the retry entry ${row.sequence} has no key`);

      return { kind: 'retry', sequence: row.sequence, key: row.key };
    })
    .with('filed-item-ended', () => {
      invariant(
        row.key !== null && row.reason !== null && row.value !== null,
        `the filed-item-ended entry ${row.sequence} lacks a column`,
      );

      return {
        kind: 'filed-item-ended',
        sequence: row.sequence,
        key: row.key,
        reason: row.reason,
        value: parseJSON(row.value),
      };
    })
    .with('report', () => {
      invariant(
        row.key !== null && row.name !== null,
        `the report entry ${row.sequence} lacks a column`,
      );

      return { kind: 'report', sequence: row.sequence, key: row.key, report: row.name };
    })
    .with('message', () => {
      invariant(
        row.name !== null && row.sender !== null && row.value !== null,
        `the message entry ${row.sequence} lacks a column`,
      );

      return {
        kind: 'message',
        sequence: row.sequence,
        name: row.name,
        value: parseJSON(row.value),
        by: row.sender,
      };
    })
    .with('close', () => {
      invariant(row.reason !== null, `the close entry ${row.sequence} has no reason`);

      return { kind: 'close', sequence: row.sequence, reason: row.reason };
    })
    .otherwise((kind) => {
      throw new Error(`the store never writes a history entry of kind ${kind}`);
    });
}

// A filed item's key loses the past item's try scope, as the flow wrote it. Every other key stays.
function toCopiedKey(unscope: string | null) {
  const scope = `${unscope}/`;

  return unscope === null
    ? sql`key`
    : sql`CASE WHEN kind = 'filed-item-ended' AND substr(key, 1, ${scope.length}) = ${scope} THEN substr(key, ${scope.length + 1}) ELSE key END`;
}
