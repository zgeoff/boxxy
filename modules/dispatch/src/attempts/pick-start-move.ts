import type { StartOutcome } from '@boxxy/model';
import { P, match } from 'ts-pattern';
import type { AttemptMove } from './types.ts';

// A full host or one that is down returns the run and backs the pool off. A start refused for any
// other cause fails the attempt.
export function pickStartMove(outcome: StartOutcome): AttemptMove {
  return match(outcome)
    .returnType<AttemptMove>()
    .with({ kind: 'started' }, (started) => ({
      kind: 'start',
      session: started.session,
      recorded: started.recorded,
      fresh: started.fresh ?? started.recorded['fresh'] === 'true',
    }))
    .with({ kind: 'refused', cause: 'other' }, (refused) => ({
      kind: 'fail',
      cause: refused.reason,
      usage: null,
      touched: [],
    }))
    .with({ kind: 'refused', cause: P.union('capacity', 'host-unavailable') }, (refused) => ({
      kind: 'return',
      reason: refused.cause,
      usage: null,
      backoff: true,
    }))
    .with({ kind: 'unknown' }, () => ({ kind: 'reconcile' }))
    .exhaustive();
}
