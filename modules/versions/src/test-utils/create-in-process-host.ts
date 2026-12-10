import type { EvaluatorHost, EvaluatorLoad } from '@boxxy/engine';
import { makeRequestAnswerer } from '../loader/make-request-answerer.ts';

// The fake evaluator host: it answers each request in the test's own process, with no time limit.
// It records each load it starts, and how many of them are stopped.
export function createInProcessHost(): EvaluatorHost & {
  readonly loads: readonly EvaluatorLoad[];
  readonly stoppedCount: () => number;
} {
  const loads: EvaluatorLoad[] = [];
  let stopped = 0;

  return {
    loads,
    stoppedCount: () => stopped,
    start: (load) => {
      loads.push(load);

      return {
        request: makeRequestAnswerer({
          load,
          drain: () =>
            new Promise<void>((resolve) => {
              setImmediate(resolve);
            }),
        }),
        stop: () => {
          stopped += 1;
        },
      };
    },
  };
}
