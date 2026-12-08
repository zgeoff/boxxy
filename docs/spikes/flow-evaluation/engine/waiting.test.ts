import { expect, test } from 'bun:test';
import * as cases from '../flows/cases.ts';
import { buildDone, buildFailed, buildHistory } from '../test-utils/build-history.ts';
import { buildCountedDrain, drainMacrotask, drainSync } from './drains.ts';
import { evaluate } from './evaluate.ts';
import type { Drain, EvaluationVerdict, Flow, FlowFault } from './types.ts';

// `b` lands before `a` in every history here, so a pick by history order and a pick by array
// position differ
const bothDone = buildHistory([
  buildDone('b', 'work', 'built', 2),
  buildDone('a', 'work', 'built', 1),
]);
const item = { key: 'item-1', fields: {} };

const drains: Record<string, Drain> = {
  sync: drainSync,
  macrotask: drainMacrotask,
  'counted 3': buildCountedDrain(3),
};

function setupTest() {
  return {
    evaluate: (flow: Flow, drain: string) =>
      evaluate({ flow, item, history: bothDone, going: [], attempts: 2, drain: drains[drain]! }),
  };
}

type Row = [string, Flow, string, EvaluationVerdict, FlowFault[]];
const fault = (...faults: FlowFault[]): [EvaluationVerdict, FlowFault[]] => [
  { kind: 'hold', reason: 'flow fault' },
  faults,
];

test.each<Row>([
  ['Promise.all', cases.promiseAllFlow, 'sync', { kind: 'end', reason: 'built+built' }, []],
  ['Promise.all', cases.promiseAllFlow, 'macrotask', { kind: 'end', reason: 'built+built' }, []],
  ['Promise.all', cases.promiseAllFlow, 'counted 3', ...fault({ kind: 'awaits-foreign' })],
  ['first', cases.firstFlow, 'sync', { kind: 'end', reason: 'b=built' }, []],
  ['native race', cases.nativeRaceFlow, 'sync', { kind: 'end', reason: 'a=built' }, []],
  ['deep async helper', cases.deepHelperFlow, 'sync', { kind: 'end', reason: 'built+built' }, []],
  [
    'deep async helper',
    cases.deepHelperFlow,
    'macrotask',
    { kind: 'end', reason: 'built+built' },
    [],
  ],
  ['deep async helper', cases.deepHelperFlow, 'counted 3', ...fault({ kind: 'awaits-foreign' })],
  [
    'a bare pending promise',
    cases.foreignPromiseFlow,
    'sync',
    ...fault({ kind: 'awaits-foreign' }),
  ],
  [
    'a bare promise beside an ignored start',
    cases.foreignBesideIgnoredStartFlow,
    'sync',
    ...fault({ kind: 'awaits-foreign' }),
  ],
  ['setTimeout with no guard', cases.timerFlow, 'sync', ...fault({ kind: 'awaits-foreign' })],
  [
    'try/catch round a reused key',
    cases.tryCatchFlow,
    'sync',
    ...fault({ kind: 'key-reused', key: 'a', held: 'step work', asked: 'step other' }),
  ],
  ['a throw', cases.throwingFlow, 'sync', ...fault({ kind: 'threw', message: 'the flow broke' })],
])(
  '#evaluate gives %s under the %s drain the verdict %o',
  async (_name, flow, drain, verdict, faults) => {
    const ctx = setupTest();

    const evaluation = await ctx.evaluate(flow, drain);

    expect({ verdict: evaluation.verdict, faults: evaluation.faults }).toStrictEqual({
      verdict,
      faults,
    });
  },
);

test.each<[string, Flow, EvaluationVerdict, FlowFault[]]>([
  ['a bare pending promise', cases.foreignPromiseFlow, ...fault({ kind: 'awaits-foreign' })],
  [
    'a bare promise beside an ignored start',
    cases.foreignBesideIgnoredStartFlow,
    { kind: 'waiting' },
    [],
  ],
  ['Promise.all on an empty history', cases.promiseAllFlow, { kind: 'waiting' }, []],
])(
  '#evaluate with plain promises gives %s the verdict %o',
  async (_name, flow, verdict, faults) => {
    const evaluation = await evaluate({
      flow,
      item,
      history: [],
      going: [],
      attempts: 2,
      drain: drainSync,
      awaitCheck: 'any-pending',
    });

    expect({ verdict: evaluation.verdict, faults: evaluation.faults }).toStrictEqual({
      verdict,
      faults,
    });
  },
);

test('#evaluate waits on an awaited child item that has not ended', async () => {
  const ctx = setupTest();

  const evaluation = await ctx.evaluate(cases.awaitedChildFlow, 'sync');

  expect({ intents: evaluation.intents, verdict: evaluation.verdict }).toStrictEqual({
    intents: [{ kind: 'file', key: 'item-1/part-1', type: 'idea', filing: { title: 'Part one' } }],
    verdict: { kind: 'waiting' },
  });
});

test('#evaluate ignores what a flow asks for after its evaluation has closed', async () => {
  const gate = Promise.withResolvers<void>();
  const late: Flow = {
    name: 'late',
    steps: ['work'],
    async run(_item, { work }) {
      await gate.promise;
      void work!.start('late', {});
    },
  };
  const evaluation = await evaluate({
    flow: late,
    item,
    history: [],
    going: [],
    attempts: 2,
    drain: drainSync,
  });
  const before = structuredClone(evaluation);

  gate.resolve();
  drainSync();

  expect(evaluation).toStrictEqual(before);
});

test('#evaluate holds with attempts used up when the awaited key is used up', async () => {
  const history = buildHistory([buildFailed('a', 'work'), buildFailed('a', 'work')]);

  const evaluation = await evaluate({
    flow: cases.singleFlow,
    item,
    history,
    going: [],
    attempts: 2,
    drain: drainSync,
  });

  expect(evaluation.verdict).toStrictEqual({ kind: 'hold', reason: 'attempts used up' });
});
