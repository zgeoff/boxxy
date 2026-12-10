import type { DispatchStore } from '../types.ts';

export interface RetryInput {
  readonly store: DispatchStore;
  readonly item: string;
  readonly key: string;
}

// A person's retry: one `retry` entry, which gives the key a fresh budget of attempts and of
// returns.
export function writeRetry(input: RetryInput): Promise<void> {
  return input.store.withTransaction((transaction) =>
    transaction.writeHistoryEntry({ kind: 'retry', item: input.item, key: input.key }),
  );
}
