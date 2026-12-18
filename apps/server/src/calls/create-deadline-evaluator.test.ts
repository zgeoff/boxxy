import { expect, test } from 'bun:test';
import type { Evaluator } from '@boxxy/engine';
import { createDeadlineEvaluator } from './create-deadline-evaluator.ts';

function setupTest() {
  const waiting: Pick<Evaluator, 'route' | 'evaluate'> = {
    route: () => new Promise(() => {}),
    evaluate: () => new Promise(() => {}),
  };

  const answering: Pick<Evaluator, 'route' | 'evaluate'> = {
    route: () => Promise.resolve({ ok: true, value: { flow: 'write' } }),
    evaluate: () =>
      Promise.resolve({
        intents: [],
        verdict: { kind: 'waiting' },
        reads: [],
        awaits: [],
        faults: [],
      }),
  };

  return {
    waiting: createDeadlineEvaluator(waiting, 20),
    answering: createDeadlineEvaluator(answering, 20),
    route: {
      version: 'v-hash-1',
      item: { key: 'memo/1', type: 'memo', title: 'A memo', body: '', fields: {} },
    },
    evaluation: {
      version: 'v-hash-1',
      flow: 'write',
      item: { key: 'memo/1', type: 'memo', title: 'A memo', body: '', fields: {} },
      history: [],
      going: [],
      returned: {},
    },
  };
}

test('it answers a route still waiting when the budget runs out as timed out', async () => {
  const ctx = setupTest();

  const routed = await ctx.waiting.route(ctx.route);

  expect(routed).toStrictEqual({
    ok: false,
    failure: { kind: 'timed-out', limitMs: 20, request: 'route' },
  });
});

test('it answers an evaluation still waiting when the budget runs out with a timed-out fault', async () => {
  const ctx = setupTest();

  const evaluation = await ctx.waiting.evaluate(ctx.evaluation);

  expect(evaluation.faults).toStrictEqual([
    { kind: 'timed-out', limitMs: 20, request: 'evaluate' },
  ]);
});

test('it passes on the answer of a request that ends within the budget', async () => {
  const ctx = setupTest();

  const routed = await ctx.answering.route(ctx.route);

  expect(routed).toStrictEqual({ ok: true, value: { flow: 'write' } });
});
