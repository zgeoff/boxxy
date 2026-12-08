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
    evaluate: (flow: Flow, drain: string, awaitCheck: 'subscribed' | 'any-pending') =>
      evaluate({
        flow,
        item,
        history: bothDone,
        going: [],
        attempts: 2,
        drain: drains[drain]!,
        awaitCheck,
      }),
  };
}

type Expected = { readonly verdict: EvaluationVerdict; readonly faults: readonly FlowFault[] };
const ended = (reason: string): Expected => ({ verdict: { kind: 'end', reason }, faults: [] });
const fault = (...faults: FlowFault[]): Expected => ({
  verdict: { kind: 'hold', reason: 'flow fault' },
  faults,
});
const foreign = fault({ kind: 'awaits-foreign' });

// each case's verdict under the sync drain, the macrotask drain, and a drain of 3 ticks with
// subclassed handles and with plain ones: a subclassed handle costs more ticks per await
const threw = fault({ kind: 'threw', message: 'the flow broke' });
const reused = fault({ kind: 'key-reused', key: 'a', held: 'step work', asked: 'step other' });
const matrix: [string, Flow, Expected, Expected, Expected, Expected][] = [
  [
    'Promise.all',
    cases.promiseAllFlow,
    ended('built+built'),
    ended('built+built'),
    foreign,
    ended('built+built'),
  ],
  ['first', cases.firstFlow, ended('b=built'), ended('b=built'), foreign, ended('b=built')],
  ['native race', cases.nativeRaceFlow, ended('a=built'), ended('a=built'), foreign, foreign],
  [
    'deep async helper',
    cases.deepHelperFlow,
    ended('built+built'),
    ended('built+built'),
    foreign,
    foreign,
  ],
  ['a bare pending promise', cases.foreignPromiseFlow, foreign, foreign, foreign, foreign],
  ['setTimeout with no guard', cases.timerFlow, foreign, foreign, foreign, foreign],
  ['try/catch round a reused key', cases.tryCatchFlow, reused, reused, reused, reused],
  ['a throw', cases.throwingFlow, threw, threw, foreign, threw],
];

const rows = (['subscribed', 'any-pending'] as const).flatMap((awaitCheck) =>
  matrix.flatMap(([name, flow, sync, macrotask, countedSubscribed, countedPlain]) => [
    [name, 'sync', awaitCheck, flow, sync] as const,
    [name, 'macrotask', awaitCheck, flow, macrotask] as const,
    [
      name,
      'counted 3',
      awaitCheck,
      flow,
      awaitCheck === 'subscribed' ? countedSubscribed : countedPlain,
    ] as const,
  ]),
);

test.each(rows)(
  '#evaluate gives %s under the %s drain with %s handles the expected verdict',
  async (_name, drain, awaitCheck, flow, expected) => {
    const ctx = setupTest();

    const evaluation = await ctx.evaluate(flow, drain, awaitCheck);

    expect({ verdict: evaluation.verdict, faults: evaluation.faults }).toStrictEqual(expected);
  },
);

test.each<['subscribed' | 'any-pending', Expected]>([
  ['subscribed', foreign],
  ['any-pending', { verdict: { kind: 'waiting' }, faults: [] }],
])(
  '#evaluate gives a bare promise beside an ignored, pending start with %s handles the expected verdict',
  async (awaitCheck, expected) => {
    const evaluation = await evaluate({
      flow: cases.foreignBesideIgnoredStartFlow,
      item,
      history: [],
      going: [],
      attempts: 2,
      drain: drainSync,
      awaitCheck,
    });

    expect({ verdict: evaluation.verdict, faults: evaluation.faults }).toStrictEqual(expected);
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
