import type { FlowFault } from '@boxxy/engine';
import { maxEvaluationTimeouts } from '../constants.ts';
import { isTimedOut } from '../utils/is-timed-out.ts';

// `retry`: write nothing and add the timeout to the item's count, so the next pass evaluates it
// again. `hold`: write the evaluation's hold, and start the count again once it is stored.
// `write`: start the count again, and write the evaluation.
export type TimeoutMove = 'retry' | 'hold' | 'write';

// Picks what refresh does with an evaluation, from its faults and the item's timed-out evaluations
// in a row before it. A timeout of any evaluator request counts.
export function pickTimeoutMove(faults: readonly FlowFault[], timeoutsInRow: number): TimeoutMove {
  if (!faults.some((fault) => isTimedOut(fault))) {
    return 'write';
  }

  return timeoutsInRow + 1 < maxEvaluationTimeouts ? 'retry' : 'hold';
}
