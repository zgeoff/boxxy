import type { KeyReturns } from '@boxxy/engine';
import type { HistoryEntry } from '@boxxy/model';
import type { EvaluationRead, StoredAttempt, StoredItem, StoredWantedRun } from '../types.ts';

export interface RunRetryState {
  // null for a key the store holds no item under
  readonly item: StoredItem | null;
  readonly key: string;
  readonly history: readonly HistoryEntry[];

  // the item's stored evaluation; null before its first
  readonly evaluation: EvaluationRead | null;

  // the item's wanted runs
  readonly runs: readonly StoredWantedRun[];

  // the item's open attempts
  readonly attempts: readonly StoredAttempt[];

  // each of the item's keys with its attempts returned since its latest `retry` entry
  readonly returns: Readonly<Record<string, KeyReturns>>;
}

export type RunRetryPick =
  | { readonly kind: 'retry'; readonly item: StoredItem }
  | { readonly kind: 'not-found' }
  | { readonly kind: 'ended' }
  | { readonly kind: 'run-not-found' }
  | { readonly kind: 'not-used-up' };

// A person retries a key that the item's stored verdict holds on because its budget ran out. The
// verdict stays until the next refresh, so a key whose newest attempt or retry entry is a `retry`,
// with no attempt returned since, is retried already.
export function pickRunRetry(state: RunRetryState): RunRetryPick {
  const item = state.item;

  if (item === null) {
    return { kind: 'not-found' };
  }

  if (item.ended !== null) {
    return { kind: 'ended' };
  }

  const verdict = state.evaluation?.verdict;
  const isHeld = verdict?.kind === 'hold' && verdict.key === state.key;

  const newest = state.history.findLast(
    (entry) => (entry.kind === 'attempt' || entry.kind === 'retry') && entry.key === state.key,
  );

  // A key is a name the flow chooses, so it may name an inherited property, such as `toString`.
  const returned = Object.hasOwn(state.returns, state.key)
    ? (state.returns[state.key]?.count ?? 0)
    : 0;

  const isRetried = newest?.kind === 'retry' && returned === 0;

  if (isHeld && !isRetried) {
    return { kind: 'retry', item };
  }

  const isKnown =
    isHeld ||
    state.history.some(
      (entry) =>
        (entry.kind === 'attempt' || entry.kind === 'cancel' || entry.kind === 'retry') &&
        entry.key === state.key,
    ) ||
    state.runs.some((run) => run.key === state.key) ||
    state.attempts.some((attempt) => attempt.key === state.key) ||
    returned > 0;

  return isKnown ? { kind: 'not-used-up' } : { kind: 'run-not-found' };
}
