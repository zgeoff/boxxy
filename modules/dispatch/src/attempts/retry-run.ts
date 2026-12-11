import { match } from 'ts-pattern';
import type { DispatchStore } from '../types.ts';
import { getVersionHash } from '../utils/get-version-hash.ts';
import { writeRetryEntry } from '../utils/write-retry-entry.ts';
import { pickRunRetry } from './pick-run-retry.ts';

export interface RunRetryInput {
  readonly store: DispatchStore;
  readonly item: string;
  readonly key: string;

  // the person who reopened the key
  readonly by: string;

  // the hash of the live version
  readonly live: string;

  // ms since the epoch
  readonly now: number;
}

export type Retried =
  | { readonly kind: 'retried' }
  | { readonly kind: 'not-found' }
  | { readonly kind: 'ended' }
  | { readonly kind: 'run-not-found' }
  | { readonly kind: 'not-used-up' };

// A person's retry of a used-up key, in one store transaction: it reads the item, its history, its
// stored evaluation, its runs and its returns, and writes the `retry` entry and `run.retried` only
// for a key the item's stored verdict holds on that no retry has reopened since.
export function retryRun(input: RunRetryInput): Promise<Retried> {
  return input.store.withTransaction(async (transaction) => {
    const pick = pickRunRetry({
      item: await transaction.readItem(input.item),
      key: input.key,
      history: await transaction.readHistory(input.item),
      evaluation: await transaction.readEvaluation(input.item),
      runs: await transaction.readWantedRuns(input.item),
      attempts: await transaction.readOpenAttempts(input.item),
      returnCounts: await transaction.readReturnCounts(input.item),
    });

    return match(pick)
      .returnType<Promise<Retried>>()
      .with({ kind: 'retry' }, async (retry) => {
        await writeRetryEntry(transaction, {
          item: retry.item.key,
          key: input.key,
          by: input.by,
          version: getVersionHash(retry.item.version, input.live),
          try: retry.item.try !== null,
          now: input.now,
        });

        return { kind: 'retried' };
      })
      .with(
        { kind: 'not-found' },
        { kind: 'ended' },
        { kind: 'run-not-found' },
        { kind: 'not-used-up' },
        (refused) => Promise.resolve(refused),
      )
      .exhaustive();
  });
}
