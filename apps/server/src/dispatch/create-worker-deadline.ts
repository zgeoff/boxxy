import type { Clock } from '@zgeoff/std';
import { workerDeadlineMs } from '../constants.ts';

export interface WorkerDeadline {
  // Runs one call to a worker about the attempt, and throws once the call has given no answer by the
  // deadline. The call goes on, and `onLate` gets it. Until it ends, each later run for the attempt
  // throws at once and calls nothing.
  readonly run: <T>(
    attemptId: string,
    call: () => Promise<T>,
    onLate: (call: Promise<T>) => void,
  ) => Promise<T>;
}

export class WorkerLateError extends Error {
  constructor(message: string) {
    super(message);

    this.name = 'WorkerLateError';
  }
}

// Keeps a worker that never answers from holding up the dispatch pass. Make one for each kind of
// call, so an unanswered read still lets a stop through.
export function createWorkerDeadline(clock: Clock): WorkerDeadline {
  const unanswered = new Set<string>();

  const runCall = async <T>(attemptId: string, call: () => Promise<T>): Promise<T> => {
    unanswered.add(attemptId);

    try {
      return await call();
    } finally {
      unanswered.delete(attemptId);
    }
  };

  return {
    run: async (attemptId, call, onLate) => {
      const late = new WorkerLateError(
        `the worker gave no answer within ${workerDeadlineMs / 1000} s`,
      );

      if (unanswered.has(attemptId)) {
        throw late;
      }

      let cancel: (() => void) | undefined;

      const deadline = new Promise<never>((_resolve, reject) => {
        cancel = clock.schedule(() => {
          reject(late);
        }, workerDeadlineMs);
      });

      const running = runCall(attemptId, call);

      try {
        return await Promise.race([running, deadline]);
      } catch (error) {
        if (error === late) {
          onLate(running);
        }

        throw error;
      } finally {
        cancel?.();
      }
    },
  };
}
