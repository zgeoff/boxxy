import type { HistoryEntry } from '@boxxy/model';
import { match } from 'ts-pattern';

export type AttemptEntry = Extract<HistoryEntry, { readonly kind: 'attempt' }>;

export type FiledItemEndedEntry = Extract<HistoryEntry, { readonly kind: 'filed-item-ended' }>;

export interface KeyRecord {
  // `step <name>`, `filing` or `report <name>`: the effect of the key's first entry
  readonly effect: string | null;

  // since the key's latest retry, oldest first
  readonly attempts: readonly AttemptEntry[];

  // a cancel entry since the key's latest retry
  readonly cancelled: boolean;

  // the end of the item filed under the key
  readonly ended: FiledItemEndedEntry | null;
}

const EMPTY_RECORD: KeyRecord = { effect: null, attempts: [], cancelled: false, ended: null };

// what the history holds under each key, read oldest first
export function collectKeyRecords(
  history: readonly HistoryEntry[],
): ReadonlyMap<string, KeyRecord> {
  const records = new Map<string, KeyRecord>();

  for (const entry of history) {
    const updated = match(entry)
      .with({ kind: 'attempt' }, (attempt) => {
        const record = records.get(attempt.key) ?? EMPTY_RECORD;

        return {
          key: attempt.key,
          record: {
            ...record,
            effect: record.effect ?? `step ${attempt.step}`,
            attempts: [...record.attempts, attempt],
          },
        };
      })
      .with({ kind: 'cancel' }, (cancel) => {
        const record = records.get(cancel.key) ?? EMPTY_RECORD;

        return {
          key: cancel.key,
          record: { ...record, effect: record.effect ?? `step ${cancel.step}`, cancelled: true },
        };
      })
      .with({ kind: 'filed-item-ended' }, (ended) => {
        const record = records.get(ended.key) ?? EMPTY_RECORD;

        return {
          key: ended.key,
          record: { ...record, effect: record.effect ?? 'filing', ended },
        };
      })
      .with({ kind: 'report' }, (report) => {
        const record = records.get(report.key) ?? EMPTY_RECORD;

        return {
          key: report.key,
          record: { ...record, effect: record.effect ?? `report ${report.report}` },
        };
      })
      .with({ kind: 'retry' }, (retry) => {
        const record = records.get(retry.key) ?? EMPTY_RECORD;

        return { key: retry.key, record: { ...record, attempts: [], cancelled: false } };
      })
      .with({ kind: 'message' }, { kind: 'close' }, () => null)
      .exhaustive();

    if (updated !== null) {
      records.set(updated.key, updated.record);
    }
  }

  return records;
}
