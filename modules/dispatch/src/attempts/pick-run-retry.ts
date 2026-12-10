import type { HistoryEntry } from '@boxxy/model';
import type { EvaluationRead, StoredAttempt, StoredItem, StoredWantedRun } from '../types.ts';
import type { RunRef } from './types.ts';

export interface RunRetryState {
  // null for a key the store holds no item under
  readonly item: StoredItem | null;
  readonly key: string;
  readonly history: readonly HistoryEntry[];

  // the item's stored evaluation; null before its first
  readonly evaluation: EvaluationRead | null;

  // every wanted run of every item
  readonly runs: readonly StoredWantedRun[];

  // every open attempt of every item
  readonly attempts: readonly StoredAttempt[];
}

export type RunRetryPick =
  | { readonly kind: 'retry'; readonly item: StoredItem }
  | { readonly kind: 'not-found' }
  | { readonly kind: 'ended' }
  | { readonly kind: 'run-not-found' }
  | { readonly kind: 'not-used-up' };

// A person retries a key that the item's stored verdict holds on because its budget ran out. A key
// the item never ran, wanted or cancelled is no run of the item.
export function pickRunRetry(state: RunRetryState): RunRetryPick {
  const item = state.item;

  if (item === null) {
    return { kind: 'not-found' };
  }

  if (item.ended !== null) {
    return { kind: 'ended' };
  }

  const isKey = (run: RunRef) => run.item === item.key && run.key === state.key;

  const isKnown =
    state.history.some(
      (entry) =>
        (entry.kind === 'attempt' || entry.kind === 'cancel' || entry.kind === 'retry') &&
        entry.key === state.key,
    ) ||
    state.runs.some(isKey) ||
    state.attempts.some(isKey);

  if (!isKnown) {
    return { kind: 'run-not-found' };
  }

  const verdict = state.evaluation?.verdict;
  const isUsedUp = verdict?.kind === 'hold' && verdict.key === state.key;

  return isUsedUp ? { kind: 'retry', item } : { kind: 'not-used-up' };
}
