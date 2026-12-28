import type { StartOutcome } from '@boxxy/model';
import { match } from 'ts-pattern';
import type { AttemptMove } from './types.ts';

// A start refused with `not-now` returns the run and backs the pool off. One refused for any other
// cause fails the attempt.
export function pickStartMove(outcome: StartOutcome): AttemptMove {
  return match(outcome)
    .returnType<AttemptMove>()
    .with({ kind: 'started' }, (started) => ({
      kind: 'start',
      session: started.session,
      recorded: started.recorded,
    }))
    .with({ kind: 'refused', cause: 'other' }, (refused) => ({
      kind: 'fail',
      cause: refused.reason,
      usage: null,
      touched: [],
    }))
    .with({ kind: 'refused', cause: 'not-now' }, (refused) => ({
      kind: 'return',
      reason: 'not-now',
      detail: refused.reason,
      usage: null,
      backoff: true,
    }))
    .with({ kind: 'unknown' }, () => ({ kind: 'reconcile' }))
    .exhaustive();
}
