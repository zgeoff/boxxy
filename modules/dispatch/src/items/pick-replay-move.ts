import type { Evaluation, FlowFault } from '@boxxy/engine';
import { isTimedOut } from '../utils/is-timed-out.ts';
import { findWantedStart } from './find-wanted-start.ts';

// `refuse`: the replay ran out of time, so it says nothing about the key. `not-wanted`: the flow
// starts no run under the key. `continue`: that run continues the session of the run `continues`
// names. `start`: that run starts a session of its own.
export type ReplayMove =
  | { readonly kind: 'refuse'; readonly fault: FlowFault }
  | { readonly kind: 'not-wanted' }
  | { readonly kind: 'continue'; readonly continues: string }
  | { readonly kind: 'start' };

// Picks what a copy does with a replay of the past item, from the run the replay wants under the key.
export function pickReplayMove(evaluation: Evaluation, key: string): ReplayMove {
  const timeout = evaluation.faults.find((fault) => isTimedOut(fault));

  if (timeout !== undefined) {
    return { kind: 'refuse', fault: timeout };
  }

  const start = findWantedStart(evaluation, key);

  if (start === null) {
    return { kind: 'not-wanted' };
  }

  return start.continues === null
    ? { kind: 'start' }
    : { kind: 'continue', continues: start.continues };
}
