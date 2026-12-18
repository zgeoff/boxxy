import type { Reading, StartOutcome, StartRequest, WorkerPort } from '@boxxy/model';
import invariant from 'tiny-invariant';

export interface WorkerScript {
  // the answers to the starts, in order
  readonly starts: readonly StartOutcome[];

  // the answers to the reads, in order
  readonly readings: readonly Reading[];

  // the answers to the forgets, in order, where an error rejects the forget and `never` leaves it
  // unanswered; each forget past the list answers `forgotten`
  readonly forgets?: readonly ('forgotten' | 'absent' | 'never' | Error)[];

  // the answers to the stops, in order, as the forgets are; each stop past the list answers `stopped`
  readonly stops?: readonly ('stopped' | 'absent' | 'never' | Error)[];
}

export interface ScriptedWorker extends WorkerPort {
  // each call as `<call> <attemptId>`, in order
  readonly calls: readonly string[];

  // each start request, in order
  readonly requests: readonly StartRequest[];
}

// A worker that answers each start, read, stop and forget with the script's next answer, stops every
// attempt, and records each call and each start request.
export function createScriptedWorker(script: WorkerScript): ScriptedWorker {
  const starts = [...script.starts];
  const readings = [...script.readings];
  const forgets = [...(script.forgets ?? [])];
  const stops = [...(script.stops ?? [])];
  const calls: string[] = [];
  const requests: StartRequest[] = [];

  return {
    calls,
    requests,
    start: (request) => {
      calls.push(`start ${request.attemptId}`);
      requests.push(request);

      const outcome = starts.shift();

      invariant(outcome, `the script has no answer left for the start of ${request.attemptId}`);

      return Promise.resolve(outcome);
    },
    read: (attempt) => {
      calls.push(`read ${attempt.attemptId}`);

      const reading = readings.shift();

      invariant(reading, `the script has no answer left for the read of ${attempt.attemptId}`);

      return Promise.resolve(reading);
    },
    stop: (attempt) => {
      calls.push(`stop ${attempt.attemptId}`);

      const answer = stops.shift() ?? 'stopped';

      if (answer === 'never') {
        return new Promise(() => {});
      }

      return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer);
    },
    forget: (attempt) => {
      calls.push(`forget ${attempt.attemptId}`);

      const answer = forgets.shift() ?? 'forgotten';

      if (answer === 'never') {
        return new Promise(() => {});
      }

      return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer);
    },
  };
}
