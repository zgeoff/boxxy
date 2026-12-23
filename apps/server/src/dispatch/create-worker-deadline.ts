import { ignoreRejection } from '@zgeoff/std';
import type { Clock } from '@zgeoff/std';
import { workerDeadlineMs } from '../constants.ts';

export interface WorkerDeadline<Answer> {
  // Runs one call to a worker about the attempt, and throws once the call has given no answer by the
  // deadline. The call goes on, and `onLate` gets it. Until it ends, each later run for the attempt
  // throws at once and calls nothing, and the run after a late answer returns that answer.
  readonly run: (
    attemptId: string,
    call: () => Promise<Answer>,
    onLate?: (call: Promise<Answer>) => void,
  ) => Promise<Answer>;
}

export class WorkerLateError extends Error {
  constructor(message: string) {
    super(message);

    this.name = 'WorkerLateError';
  }
}

// Keeps a worker that never answers from holding up the dispatch pass. Make one for each kind of
// call, so an unanswered read still lets a stop through.
export function createWorkerDeadline<Answer>(clock: Clock): WorkerDeadline<Answer> {
  const unanswered = new Set<string>();

  // each answer that came after its deadline, for the next run of its attempt
  const lateAnswers = new Map<string, { readonly answer: Answer }>();

  const runCall = async (attemptId: string, call: () => Promise<Answer>): Promise<Answer> => {
    unanswered.add(attemptId);

    try {
      return await call();
    } finally {
      unanswered.delete(attemptId);
    }
  };

  const keepLateAnswer = async (attemptId: string, call: Promise<Answer>): Promise<void> => {
    lateAnswers.set(attemptId, { answer: await call });
  };

  return {
    run: async (attemptId, call, onLate) => {
      const kept = lateAnswers.get(attemptId);

      if (kept !== undefined) {
        lateAnswers.delete(attemptId);

        return kept.answer;
      }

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
          ignoreRejection(
            keepLateAnswer(attemptId, running),
            'the next run calls the worker again after a call that fails late',
          );

          onLate?.(running);
        }

        throw error;
      } finally {
        cancel?.();
      }
    },
  };
}
