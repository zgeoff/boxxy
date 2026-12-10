import type { StoreTransaction } from '@boxxy/dispatch';
import type { HistoryEntry } from '@boxxy/model';
import { settledSchema } from '@boxxy/model';
import type { Kysely } from 'kysely';
import invariant from 'tiny-invariant';
import { match } from 'ts-pattern';
import { parseJSON } from './parse-json.ts';
import type { StoreTables } from './types.ts';
import { writeHistoryRow } from './write-history-row.ts';

type HistoryCalls = Pick<
  StoreTransaction,
  'writeHistoryEntry' | 'readHistory' | 'readHistoryAtClaim' | 'readReturnCounts'
>;

// The store's calls on an item's history, inside one transaction.
export function buildHistoryCalls(db: Kysely<StoreTables>): HistoryCalls {
  return {
    writeHistoryEntry: (write) =>
      writeHistoryRow(db, {
        item: write.item,
        kind: write.kind,
        key: write.key,
        step: write.kind === 'cancel' ? write.step : null,
      }),

    readHistory: (item) => readHistoryUpTo(db, item, Number.MAX_SAFE_INTEGER),

    readHistoryAtClaim: async (item, key) => {
      const first = await db
        .selectFrom('attempts')
        .select('history_at_claim')
        .where('item', '=', item)
        .where('key', '=', key)
        .orderBy('attempt')
        .executeTakeFirst();

      return first === undefined ? null : readHistoryUpTo(db, item, first.history_at_claim);
    },

    // A returned attempt claimed after the key's latest retry has a history sequence at its claim no
    // lower than the retry entry's.
    readReturnCounts: async (item) => {
      const retries = await db
        .selectFrom('history')
        .select(['key', (eb) => eb.fn.max('sequence').as('sequence')])
        .where('item', '=', item)
        .where('kind', '=', 'retry')
        .groupBy('key')
        .execute();

      const returned = await db
        .selectFrom('attempts')
        .select(['key', 'history_at_claim'])
        .where('item', '=', item)
        .where('state', '=', 'returned')
        .execute();

      const counts = new Map<string, number>();

      for (const attempt of returned) {
        const retry = retries.find((row) => row.key === attempt.key)?.sequence ?? 0;

        if (attempt.history_at_claim >= retry) {
          counts.set(attempt.key, (counts.get(attempt.key) ?? 0) + 1);
        }
      }

      return Object.fromEntries(counts);
    },
  };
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
  readonly recipe: string | null;
  readonly version: string | null;
  readonly attempt: number | null;
  readonly input: string | null;
}

// The store writes only these kinds of entry, each with the columns its kind fills.
function toHistoryEntry(row: HistoryEntryRow): HistoryEntry {
  const key = row.key;

  invariant(key !== null, `the history entry ${row.sequence} has no key`);

  return match(row.kind)
    .returnType<HistoryEntry>()
    .with('attempt', () => {
      invariant(
        row.step !== null &&
          row.attempt_id !== null &&
          row.settled !== null &&
          row.value !== null &&
          row.recipe !== null &&
          row.version !== null &&
          row.attempt !== null &&
          row.input !== null,
        `the attempt entry ${row.sequence} lacks a column`,
      );

      return {
        kind: 'attempt',
        sequence: row.sequence,
        key,
        step: row.step,
        recipe: row.recipe,
        version: row.version,
        attemptId: row.attempt_id,
        attempt: row.attempt,
        input: parseJSON(row.input),
        settled: settledSchema.parse(parseJSON(row.settled)),
        value: parseJSON(row.value),
      };
    })
    .with('cancel', () => {
      invariant(row.step !== null, `the cancel entry ${row.sequence} has no step`);

      return { kind: 'cancel', sequence: row.sequence, key, step: row.step };
    })
    .with('retry', () => ({ kind: 'retry', sequence: row.sequence, key }))
    .otherwise((kind) => {
      throw new Error(`the store never writes a history entry of kind ${kind}`);
    });
}
