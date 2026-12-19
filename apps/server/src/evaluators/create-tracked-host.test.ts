import { expect, test } from 'bun:test';
import type { EvaluatorHost } from '@boxxy/engine';
import { createTrackedHost } from './create-tracked-host.ts';

function setupTest() {
  const stops: string[] = [];
  let started = 0;

  const host: EvaluatorHost = {
    start: () => {
      started += 1;

      const name = `evaluator-${started}`;

      return {
        request: () => Promise.resolve({ kind: 'load-failed', message: 'the test answers none' }),
        stop: () => {
          stops.push(name);
        },
      };
    },
  };

  return { stops, tracked: createTrackedHost(host) };
}

test('it stops at the end only the evaluators still going, once each', () => {
  const ctx = setupTest();

  const load = {
    bundle: new Uint8Array(),
    installed: { workers: [], functions: [], processes: [], reporters: [], events: [] },
  };

  const first = ctx.tracked.host.start(load);

  ctx.tracked.host.start(load);
  first.stop();
  ctx.tracked.stopAll();

  expect(ctx.stops).toStrictEqual(['evaluator-1', 'evaluator-2']);
});
