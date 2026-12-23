import { describeThrown } from '@boxxy/engine';
import type { StartOutcome } from '@boxxy/model';
import invariant from 'tiny-invariant';
import { match } from 'ts-pattern';
import type { DispatchStore } from '../types.ts';
import { isAttemptOpen } from './is-attempt-open.ts';
import { pickForgetWorker } from './pick-forget-worker.ts';
import type { FindForgetWorker } from './types.ts';

export interface LateStartStopInput {
  readonly store: DispatchStore;
  readonly attemptId: string;

  // the start's answer, which no tick has taken
  readonly outcome: StartOutcome;
  readonly findWorker: FindForgetWorker;
}

// `waiting`: the attempt is still open, so a tick may take the answer.
export type LateStartStopped =
  | { readonly kind: 'waiting' }
  | { readonly kind: 'not-started' }
  | { readonly kind: 'stopped'; readonly item: string }
  | { readonly kind: 'failed'; readonly item: string; readonly failure: string };

// Stops what a worker started for an attempt that had already ended when the start answered. The
// stop that ended the attempt named no session, so a worker that finds its work by session missed it.
export async function runLateStartStop(input: LateStartStopInput): Promise<LateStartStopped> {
  const attempt = await input.store.withTransaction((transaction) =>
    transaction.readAttempt(input.attemptId),
  );

  invariant(attempt, `the attempt ${input.attemptId} is not in the store`);

  if (isAttemptOpen(attempt.state)) {
    return { kind: 'waiting' };
  }

  if (input.outcome.kind !== 'started') {
    return { kind: 'not-started' };
  }

  const session = input.outcome.session;

  // stored before the stop, so a forget finds the session even when the server ends here
  await input.store.withTransaction((transaction) =>
    transaction.writeLateSession({ attemptId: attempt.attemptId, session }),
  );

  return match(pickForgetWorker(attempt, input.findWorker))
    .returnType<Promise<LateStartStopped>>()
    .with({ kind: 'missing' }, (missing) =>
      Promise.resolve({ kind: 'failed', item: attempt.item, failure: missing.failure }),
    )
    .with({ kind: 'found' }, async (found) => {
      try {
        await found.port.stop({ attemptId: attempt.attemptId, session });

        return { kind: 'stopped', item: attempt.item };
      } catch (error) {
        return { kind: 'failed', item: attempt.item, failure: describeThrown(error) };
      }
    })
    .exhaustive();
}
