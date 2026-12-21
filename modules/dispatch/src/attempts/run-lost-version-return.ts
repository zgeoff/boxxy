import { describeThrown } from '@boxxy/engine';
import { match } from 'ts-pattern';
import type { AttemptState, DispatchStore, StoredAttempt } from '../types.ts';
import { pickForgetWorker } from './pick-forget-worker.ts';
import { runAttemptReturn } from './run-attempt-tick.ts';
import type { FindForgetWorker } from './types.ts';

export interface LostVersionReturnInput {
  readonly store: DispatchStore;
  readonly attempt: StoredAttempt;
  readonly findWorker: FindForgetWorker;

  // ms since the epoch
  readonly now: number;
}

export interface LostVersionReturned {
  readonly state: AttemptState;

  // why the worker could not be asked to stop the attempt; null when it stopped it
  readonly stopFailure: string | null;
}

// Asks the attempt's worker to stop the attempt, then returns the attempt. A stop that fails or a
// worker that is no longer hosted never keeps the seat held.
export async function runLostVersionReturn(
  input: LostVersionReturnInput,
): Promise<LostVersionReturned> {
  const stopFailure = await runStop(input);

  const state = await runAttemptReturn({
    store: input.store,
    attempt: input.attempt,
    reason: 'lost',
    now: input.now,
  });

  return { state, stopFailure };
}

function runStop(input: LostVersionReturnInput): Promise<string | null> {
  return match(pickForgetWorker(input.attempt, input.findWorker))
    .returnType<Promise<string | null>>()
    .with({ kind: 'missing' }, (missing) => Promise.resolve(missing.failure))
    .with({ kind: 'found' }, async (found) => {
      try {
        await found.port.stop({
          attemptId: input.attempt.attemptId,
          session: input.attempt.session,
        });

        return null;
      } catch (error) {
        return describeThrown(error);
      }
    })
    .exhaustive();
}
