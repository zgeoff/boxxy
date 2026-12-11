import type { StoreTransaction } from '../types.ts';

export interface RetryEntryWrite {
  readonly item: string;
  readonly key: string;

  // the person who reopened the key
  readonly by: string;

  // the hash of the version the item runs on
  readonly version: string;

  // true for an item on a draft
  readonly try: boolean;

  // ms since the epoch
  readonly now: number;
}

// The one write of `run.retried`: the `retry` entry, which gives the key a fresh budget of attempts
// and of returns, the removal of the key's wanted run, so the next evaluation that wants the key
// gives it a new wanted time, and the fact.
export async function writeRetryEntry(
  transaction: StoreTransaction,
  write: RetryEntryWrite,
): Promise<void> {
  await transaction.writeHistoryEntry({ kind: 'retry', item: write.item, key: write.key });
  await transaction.removeWantedRun(write.item, write.key);

  await transaction.writeFact({
    fact: {
      type: 'run.retried',
      item: write.item,
      version: write.version,
      try: write.try,
      key: write.key,
      by: write.by,
    },
    at: write.now,
  });
}
