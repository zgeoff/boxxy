import type { StoredAttempt, StoredItem, StoredWantedRun } from '../types.ts';
import type { RunRef } from './types.ts';

export interface RunCancelState {
  // null for a key the store holds no item under
  readonly item: StoredItem | null;
  readonly key: string;

  // every wanted run of every item
  readonly runs: readonly StoredWantedRun[];

  // every open attempt of every item
  readonly attempts: readonly StoredAttempt[];
}

// `cancel`: the step the key runs, which the `cancel` entry names
export type RunCancelPick =
  | { readonly kind: 'cancel'; readonly item: StoredItem; readonly step: string }
  | { readonly kind: 'not-found' }
  | { readonly kind: 'ended' }
  | { readonly kind: 'run-not-found' };

// A person cancels a run that waits or an attempt that is going under the key. A key with neither
// has nothing to cancel.
export function pickRunCancel(state: RunCancelState): RunCancelPick {
  const item = state.item;

  if (item === null) {
    return { kind: 'not-found' };
  }

  if (item.ended !== null) {
    return { kind: 'ended' };
  }

  const isKey = (run: RunRef) => run.item === item.key && run.key === state.key;
  const step = state.runs.find(isKey)?.step ?? state.attempts.find(isKey)?.step;

  return step === undefined ? { kind: 'run-not-found' } : { kind: 'cancel', item, step };
}
