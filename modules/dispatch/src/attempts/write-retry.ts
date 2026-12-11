import type { DispatchStore } from '../types.ts';
import type { RetryEntryWrite } from '../utils/write-retry-entry.ts';
import { writeRetryEntry } from '../utils/write-retry-entry.ts';

export interface RetryInput extends RetryEntryWrite {
  readonly store: DispatchStore;
}

// A person's retry, in one store transaction, written whatever the item holds under the key.
export function writeRetry(input: RetryInput): Promise<void> {
  const { store, ...write } = input;

  return store.withTransaction((transaction) => writeRetryEntry(transaction, write));
}
