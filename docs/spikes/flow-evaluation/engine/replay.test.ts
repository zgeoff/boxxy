import { expect, test } from 'bun:test';
import { goAheadFlow } from '../flows/go-ahead.ts';
import { buildDone, buildFailed, buildHistory } from '../test-utils/build-history.ts';
import { drainSync } from './drains.ts';
import { end } from './evaluate.ts';
import { evaluate } from './evaluate.ts';
import type { EvaluateInput, Flow } from './types.ts';

// The flow as a later version writes it: `build/1` now names the review step.
const reviewUnderBuildKey: Flow = {
  name: 'land',
  steps: ['build', 'review'],
  reports: ['landed'],
  async run(_item, { review }) {
    const reviewed = await review!.start('build/1', {});
    return end(reviewed.outcome);
  },
};

const reportUnderBuildKey: Flow = {
  name: 'land',
  steps: ['build'],
  reports: ['landed'],
  async run(_item, _steps, { reports }) {
    reports['landed']!.send('build/1', {});
    return end('reported');
  },
};

const twoStepsUnderOneKey: Flow = {
  name: 'land',
  steps: ['build', 'review'],
  async run(_item, { build, review }) {
    void build!.start('k', {});
    void review!.start('k', {});
  },
};

const built = {
  pullRequest: { repo: 'acme/web', number: 412 },
  head: 'h1',
  url: 'https://example.test/pr/412',
};

function setupTest() {
  return {
    evaluate: (input: Partial<EvaluateInput> & Pick<EvaluateInput, 'flow' | 'history'>) =>
      evaluate({
        item: { key: 'item-1', fields: { spec: 'new spec' } },
        going: [],
        attempts: 2,
        drain: drainSync,
        ...input,
      }),
  };
}

test.each([
  ['a different step', reviewUnderBuildKey, 'step review'],
  ['a report', reportUnderBuildKey, 'report landed'],
])(
  '#evaluate faults a key the history binds to the build step when the changed flow asks %s under it',
  async (_name, flow, asked) => {
    const ctx = setupTest();
    const history = buildHistory([buildDone('build/1', 'build', 'built', built)]);

    const evaluation = await ctx.evaluate({ flow, history });

    expect(evaluation).toStrictEqual({
      intents: [],
      verdict: { kind: 'hold', reason: 'flow fault' },
      reads: ['build/1'],
      awaits: [],
      faults: [{ kind: 'key-reused', key: 'build/1', held: 'step build', asked }],
    });
  },
);

test('#evaluate faults two steps under one key in one evaluation', async () => {
  const ctx = setupTest();

  const evaluation = await ctx.evaluate({ flow: twoStepsUnderOneKey, history: [] });

  expect(evaluation.faults).toStrictEqual([
    { kind: 'key-reused', key: 'k', held: 'step build', asked: 'step review' },
  ]);
});

test('#evaluate keeps the result of a key whose input changed, under the design rule', async () => {
  const ctx = setupTest();
  const history = buildHistory([
    buildDone('build/1', 'build', 'built', built, { spec: 'old spec' }),
  ]);

  const evaluation = await ctx.evaluate({ flow: goAheadFlow, history });

  expect({
    intents: evaluation.intents.map((intent) => intent.key),
    faults: evaluation.faults,
  }).toStrictEqual({
    intents: ['diff/h1'],
    faults: [],
  });
});

test('#evaluate faults an edited item forever under a strict input check', async () => {
  const ctx = setupTest();
  const history = buildHistory([
    buildDone('build/1', 'build', 'built', built, { spec: 'old spec' }),
  ]);

  const evaluation = await ctx.evaluate({ flow: goAheadFlow, history, inputCheck: 'strict' });

  expect(evaluation.faults).toStrictEqual([{ kind: 'input-changed', key: 'build/1' }]);
});

test('#evaluate gives the next attempt of a failed key the new input', async () => {
  const ctx = setupTest();
  const history = buildHistory([buildFailed('build/1', 'build', { spec: 'old spec' })]);

  const evaluation = await ctx.evaluate({ flow: goAheadFlow, history });

  expect(evaluation.intents).toStrictEqual([
    { kind: 'start', key: 'build/1', step: 'build', state: 'wanted', input: { spec: 'new spec' } },
  ]);
});
