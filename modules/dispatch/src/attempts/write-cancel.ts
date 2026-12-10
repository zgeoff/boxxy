import type { DispatchStore } from '../types.ts';
import type { CancelEntryWrite } from '../utils/write-cancel-entry.ts';
import { writeCancelEntry } from '../utils/write-cancel-entry.ts';

export interface CancelInput extends Omit<CancelEntryWrite, 'by'> {
  readonly store: DispatchStore;
}

// A person's cancel, in one store transaction: the `cancel` entry, the removal of the key's wanted
// run, and `run.cancelled`. An attempt going under the key is stopped by its next tick, and settles
// as `cancelled`.
export function writeCancel(input: CancelInput): Promise<void> {
  const { store, ...write } = input;

  return store.withTransaction((transaction) =>
    writeCancelEntry(transaction, { ...write, by: 'person' }),
  );
}
