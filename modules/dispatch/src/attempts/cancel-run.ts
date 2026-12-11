import { match } from 'ts-pattern';
import type { DispatchStore } from '../types.ts';
import { getVersionHash } from '../utils/get-version-hash.ts';
import { writeCancelEntry } from '../utils/write-cancel-entry.ts';
import { pickRunCancel } from './pick-run-cancel.ts';

export interface RunCancelInput {
  readonly store: DispatchStore;
  readonly item: string;
  readonly key: string;

  // the hash of the live version
  readonly live: string;

  // ms since the epoch
  readonly now: number;
}

export type Cancelled =
  | { readonly kind: 'cancelled' }
  | { readonly kind: 'not-found' }
  | { readonly kind: 'ended' }
  | { readonly kind: 'run-not-found' };

// A person's cancel of a run that waits or an attempt that is going, in one store transaction: it
// reads the item and its runs, and writes the `cancel` entry, the removal of the key's wanted run
// and `run.cancelled`. An attempt going under the key is stopped by its next tick.
export function cancelRun(input: RunCancelInput): Promise<Cancelled> {
  return input.store.withTransaction(async (transaction) => {
    const pick = pickRunCancel({
      item: await transaction.readItem(input.item),
      key: input.key,
      runs: await transaction.readWantedRuns(input.item),
      attempts: await transaction.readOpenAttempts(input.item),
    });

    return match(pick)
      .returnType<Promise<Cancelled>>()
      .with({ kind: 'cancel' }, async (cancel) => {
        await writeCancelEntry(transaction, {
          item: cancel.item.key,
          itemType: cancel.item.type,
          flow: cancel.item.flow,
          key: input.key,
          step: cancel.step,
          version: getVersionHash(cancel.item.version, input.live),
          try: cancel.item.try !== null,
          by: 'person',
          now: input.now,
        });

        return { kind: 'cancelled' };
      })
      .with(
        { kind: 'cancelled' },
        { kind: 'not-found' },
        { kind: 'ended' },
        { kind: 'run-not-found' },
        (answer) => Promise.resolve(answer),
      )
      .exhaustive();
  });
}
