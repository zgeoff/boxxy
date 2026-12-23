import { expect, test } from 'bun:test';
import type { Evaluator } from '@boxxy/engine';
import { createScriptedEvaluator } from './create-scripted-evaluator.ts';

test('it answers each request as its script says, then passes the rest on, and counts each', async () => {
  const passed: Pick<Evaluator, 'route' | 'evaluate'> = {
    route: () => Promise.resolve({ ok: true, value: { flow: 'write' } }),
    evaluate: () =>
      Promise.resolve({
        intents: [],
        verdict: { kind: 'waiting' },
        reads: [],
        awaits: [],
        faults: [],
        itemFields: {},
      }),
  };

  const scripted = createScriptedEvaluator(passed, {
    route: ['timed-out', 'threw'],
    evaluate: ['threw'],
  });

  const item = { key: 'memo/1', type: 'memo', title: 'A memo', body: '', fields: {} };

  const routes = [
    await scripted.route({ version: 'v-hash-1', item, refuseUnknownFields: true }),
    await scripted.route({ version: 'v-hash-1', item, refuseUnknownFields: true }),
    await scripted.route({ version: 'v-hash-1', item, refuseUnknownFields: true }),
  ];

  const request = {
    version: 'v-hash-1',
    flow: 'write',
    item,
    history: [],
    going: [],
    returned: {},
  };

  const evaluations = [await scripted.evaluate(request), await scripted.evaluate(request)];

  expect({
    routes,
    faults: evaluations.map((evaluation) => evaluation.faults),
    sends: { route: scripted.readSendCount('route'), evaluate: scripted.readSendCount('evaluate') },
  }).toStrictEqual({
    routes: [
      { ok: false, failure: { kind: 'timed-out', limitMs: 100, request: 'route' } },
      { ok: false, failure: { kind: 'threw', message: 'the route broke' } },
      { ok: true, value: { flow: 'write' } },
    ],
    faults: [[{ kind: 'threw', message: 'the evaluate broke' }], []],
    sends: { route: 3, evaluate: 2 },
  });
});
