import type { DispatchStore } from '../types.ts';

export interface RetryInput {
  readonly store: DispatchStore;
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

// A person's retry, in one store transaction: the `retry` entry, which gives the key a fresh budget
// of attempts and of returns, the removal of the key's wanted run, so the next evaluation that wants
// the key gives it a new wanted time, and `run.retried`.
export function writeRetry(input: RetryInput): Promise<void> {
  return input.store.withTransaction(async (transaction) => {
    await transaction.writeHistoryEntry({ kind: 'retry', item: input.item, key: input.key });
    await transaction.removeWantedRun(input.item, input.key);

    await transaction.writeFact({
      fact: {
        type: 'run.retried',
        item: input.item,
        version: input.version,
        try: input.try,
        key: input.key,
        by: input.by,
      },
      at: input.now,
    });
  });
}
