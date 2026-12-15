import { describeThrown } from '@boxxy/engine';
import { match } from 'ts-pattern';
import type { DispatchStore, ForgettableAttempt } from '../types.ts';
import { pickForgetWorker } from './pick-forget-worker.ts';
import type { FindForgetWorker } from './pick-forget-worker.ts';

export interface ForgetsInput {
  readonly store: DispatchStore;
  readonly findWorker: FindForgetWorker;

  // ms since the epoch
  readonly now: number;
}

export interface ForgetFailure {
  readonly attemptId: string;
  readonly item: string;
  readonly failure: string;
}

// Calls each worker outside any store transaction, and stores a failed forget on the attempt for the
// next pass to try again. Returns each failure that differs from the one the attempt already held,
// so a caller reports a failure once.
export async function runForgets(input: ForgetsInput): Promise<readonly ForgetFailure[]> {
  const attempts = await input.store.withTransaction((transaction) =>
    transaction.readForgettable(),
  );

  const failures: ForgetFailure[] = [];

  for (const attempt of attempts) {
    const failure = await runForget(input, attempt);

    if (failure !== null && failure !== attempt.failure) {
      failures.push({ attemptId: attempt.attemptId, item: attempt.item, failure });
    }
  }

  return failures;
}

// the failure, or null once the attempt is forgotten
async function runForget(input: ForgetsInput, attempt: ForgettableAttempt): Promise<string | null> {
  const failure = await match(pickForgetWorker(attempt, input.findWorker))
    .returnType<Promise<string | null>>()
    .with({ kind: 'missing' }, (missing) => Promise.resolve(missing.failure))
    .with({ kind: 'found' }, async (found) => {
      try {
        await found.port.forget({ attemptId: attempt.attemptId, session: attempt.session });

        return null;
      } catch (error) {
        return describeThrown(error);
      }
    })
    .exhaustive();

  await input.store.withTransaction((transaction) =>
    failure === null
      ? transaction.writeForgotten({ attemptId: attempt.attemptId, at: input.now })
      : transaction.writeForgetFailure({ attemptId: attempt.attemptId, failure, at: input.now }),
  );

  return failure;
}
