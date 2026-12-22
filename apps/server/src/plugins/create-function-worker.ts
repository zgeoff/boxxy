import { describeThrown } from '@boxxy/engine';
import type { FunctionBody } from '@boxxy/kit/server';
import type { Reading, StartRequest, Usage, WorkerPort } from '@boxxy/model';
import { ignoreRejection } from '@zgeoff/std';
import type { Clock } from '@zgeoff/std';

export interface FunctionWorkerDependencies {
  // every function the plug-ins host, by name
  readonly functions: ReadonlyMap<string, FunctionBody>;
  readonly clock: Clock;

  // the timeout of the attempt's recipe, null for no time limit
  readonly readTimeoutMinutes: (attemptId: string) => Promise<number | null>;
}

// A function reports no model calls, so the worker can't read an attempt's usage.
const usage: Usage = { kind: 'unavailable' };

interface Running {
  readonly controller: AbortController;
  reading: Reading;
}

// The `fn` worker: it runs each attempt's function in the server's process, and keeps its reading
// in memory, so a restart loses every function that was running and each reads `gone`.
export function createFunctionWorker(dependencies: FunctionWorkerDependencies): WorkerPort {
  const attempts = new Map<string, Running>();

  return {
    start: (request) => {
      if (attempts.has(request.attemptId)) {
        return Promise.resolve({ kind: 'started', session: request.attemptId, recorded: {} });
      }

      const body =
        request.function === null ? undefined : dependencies.functions.get(request.function);

      if (body === undefined) {
        return Promise.resolve({
          kind: 'refused',
          cause: 'other',
          reason: `the server hosts no function ${String(request.function)}`,
        });
      }

      const running: Running = {
        controller: new AbortController(),
        reading: { kind: 'going', lastActivityAt: dependencies.clock.now(), usage },
      };

      attempts.set(request.attemptId, running);

      ignoreRejection(
        runFunction(dependencies, body, request, running),
        "a failure becomes the attempt's failed reading",
      );

      return Promise.resolve({ kind: 'started', session: request.attemptId, recorded: {} });
    },

    read: (attempt) =>
      Promise.resolve(attempts.get(attempt.attemptId)?.reading ?? { kind: 'gone' }),

    stop: (attempt) => {
      const running = attempts.get(attempt.attemptId);

      running?.controller.abort();
      const stopped = running === undefined ? 'absent' : 'stopped';

      return Promise.resolve(stopped);
    },

    forget: (attempt) => {
      const forgotten = attempts.delete(attempt.attemptId) ? 'forgotten' : 'absent';

      return Promise.resolve(forgotten);
    },
  };
}

// Parses the settings with the function's schema, then runs it. The input comes already parsed by
// the step's input schema, and a second parse would run a transform or a default again. A throw
// fails the attempt with its message.
async function runFunction(
  dependencies: FunctionWorkerDependencies,
  body: FunctionBody,
  request: StartRequest,
  running: Running,
): Promise<void> {
  try {
    const settings = await body.function.settings.parseAsync(request.settings);
    const timeoutMinutes = await dependencies.readTimeoutMinutes(request.attemptId);

    const result = await body.run(request.input, {
      settings,
      signal: running.controller.signal,
      attemptId: request.attemptId,
      timeoutMinutes,
      try: request.try,
    });

    running.reading = {
      kind: 'done',
      outcome: result.outcome,
      value: result.value,
      usage,
      touched: result.touched ?? [],
    };
  } catch (error) {
    running.reading = {
      kind: 'failed',
      reason: describeThrown(error),
      usage,
    };
  }
}
