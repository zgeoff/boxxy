import type { StoredAttempt, StoredItem, StoredWantedRun } from '../types.ts';

export interface RunCancelState {
  // null for a key the store holds no item under
  readonly item: StoredItem | null;
  readonly key: string;

  // the item's wanted runs
  readonly runs: readonly StoredWantedRun[];

  // the item's open attempts
  readonly attempts: readonly StoredAttempt[];
}

// `cancel`: the step the key runs, which the `cancel` entry names. `cancelled`: an earlier cancel
// stands, and nothing is written.
export type RunCancelPick =
  | { readonly kind: 'cancel'; readonly item: StoredItem; readonly step: string }
  | { readonly kind: 'cancelled' }
  | { readonly kind: 'not-found' }
  | { readonly kind: 'ended' }
  | { readonly kind: 'run-not-found' };

// A person cancels a run that waits or an attempt that is going under the key. A key with neither
// has nothing to cancel. An attempt that an earlier cancel stops at its next tick is cancelled
// already, so a second cancel writes nothing.
export function pickRunCancel(state: RunCancelState): RunCancelPick {
  const item = state.item;

  if (item === null) {
    return { kind: 'not-found' };
  }

  if (item.ended !== null) {
    return { kind: 'ended' };
  }

  const run = state.runs.find((candidate) => candidate.key === state.key);

  if (run !== undefined) {
    return { kind: 'cancel', item, step: run.step };
  }

  const attempt = state.attempts.find((candidate) => candidate.key === state.key);

  if (attempt === undefined) {
    return { kind: 'run-not-found' };
  }

  return attempt.cancelled ? { kind: 'cancelled' } : { kind: 'cancel', item, step: attempt.step };
}
