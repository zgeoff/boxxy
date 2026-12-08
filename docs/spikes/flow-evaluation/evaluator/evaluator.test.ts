import { expect, onTestFinished, test } from 'bun:test';
import { buildDone, buildHistory } from '../test-utils/build-history.ts';
import { createEvaluator, type EvaluatorOptions } from './client.ts';

const bundle = new URL('../flows/bundle.ts', import.meta.url).pathname;

function setupTest(options: Partial<EvaluatorOptions> = {}) {
  const evaluator = createEvaluator({
    bundle,
    evaluateLimitMs: 100,
    loadLimitMs: 2000,
    ...options,
  });
  onTestFinished(() => evaluator.stop());
  return { evaluator };
}

const item = { key: 'item-1', fields: {} };

test.each(['busy-loop', 'microtask-loop'])(
  'it times out a %s flow and answers the next request from a new child',
  async (flow) => {
    const ctx = setupTest();
    const history = buildHistory([
      buildDone('a', 'work', 'built', 1),
      buildDone('b', 'work', 'built', 2),
    ]);

    const answers = [
      await ctx.evaluator.evaluate({ flow, item, history: [], going: [] }),
      await ctx.evaluator.evaluate({ flow: 'promise-all', item, history, going: [] }),
    ];

    expect({ answers, spawns: ctx.evaluator.spawns() }).toStrictEqual({
      answers: [
        { kind: 'timed-out', limitMs: 100 },
        {
          kind: 'evaluated',
          evaluation: expect.objectContaining({ verdict: { kind: 'end', reason: 'built+built' } }),
        },
      ],
      spawns: 2,
    });
  },
);

test.each([
  ['timer', 'a flow may not call setTimeout'],
  ['clock', 'a flow may not call Date.now()'],
])('it faults a %s flow as threw under the guard', async (flow, message) => {
  const ctx = setupTest();

  const answer = await ctx.evaluator.evaluate({ flow, item, history: [], going: [] });

  expect(answer).toStrictEqual({
    kind: 'evaluated',
    evaluation: {
      intents: [],
      verdict: { kind: 'hold', reason: 'flow fault' },
      reads: [],
      awaits: [],
      faults: [{ kind: 'threw', message }],
    },
  });
});

test('it faults a timer flow as awaits-foreign with no guard', async () => {
  const ctx = setupTest({ guard: false });

  const answer = await ctx.evaluator.evaluate({ flow: 'timer', item, history: [], going: [] });

  expect(answer).toMatchObject({
    kind: 'evaluated',
    evaluation: { faults: [{ kind: 'awaits-foreign' }] },
  });
});

test('it lets module state change the answer to the same request in a warm child', async () => {
  const ctx = setupTest();
  const request = { flow: 'module-state', item, history: [], going: [] };

  const first = await ctx.evaluator.evaluate(request);
  const second = await ctx.evaluator.evaluate(request);

  expect([first, second]).toMatchObject([
    { evaluation: { intents: [{ kind: 'start', key: 'first-time' }] } },
    { evaluation: { intents: [{ kind: 'start', key: 'later' }] } },
  ]);
});
