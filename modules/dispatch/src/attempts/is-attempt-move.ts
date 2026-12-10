import type { AttemptState } from '../types.ts';

// The moves dispatch writes between an attempt's states. A settled or returned attempt never moves
// again.
const attemptMoves: Readonly<Record<AttemptState, readonly AttemptState[]>> = {
  starting: ['reconciling', 'running', 'failed', 'returned', 'cancelled'],
  reconciling: ['running', 'closing', 'failed', 'returned', 'cancelled'],
  running: ['closing', 'failed', 'returned', 'cancelled'],
  closing: ['succeeded', 'failed', 'returned', 'cancelled'],
  succeeded: [],
  failed: [],
  returned: [],
  cancelled: [],
};

export function isAttemptMove(from: AttemptState, to: AttemptState): boolean {
  return attemptMoves[from].includes(to);
}
