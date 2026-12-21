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

// A failed stop keeps the attempt open, since its run may still be going. A worker that is no
// longer hosted can stop it on no pass, so that attempt is returned.
export async function runLostVersionReturn(
  input: LostVersionReturnInput,
): Promise<LostVersionReturned> {
  const stop = await runStop(input);

  if (stop.kind === 'failed') {
    return { state: input.attempt.state, stopFailure: stop.failure };
  }

  const state = await runAttemptReturn({
    store: input.store,
    attempt: input.attempt,
    reason: 'lost',
    now: input.now,
  });

  return { state, stopFailure: stop.kind === 'unhosted' ? stop.failure : null };
}

type StopResult =
  | { readonly kind: 'stopped' }
  | { readonly kind: 'failed'; readonly failure: string }
  | { readonly kind: 'unhosted'; readonly failure: string };

function runStop(input: LostVersionReturnInput): Promise<StopResult> {
  return match(pickForgetWorker(input.attempt, input.findWorker))
    .returnType<Promise<StopResult>>()
    .with({ kind: 'missing' }, (missing) =>
      Promise.resolve({ kind: 'unhosted', failure: missing.failure } as const),
    )
    .with({ kind: 'found' }, async (found) => {
      try {
        await found.port.stop({
          attemptId: input.attempt.attemptId,
          session: input.attempt.session,
        });

        return { kind: 'stopped' } as const;
      } catch (error) {
        return { kind: 'failed', failure: describeThrown(error) } as const;
      }
    })
    .exhaustive();
}
