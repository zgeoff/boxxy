import { expect, test } from 'bun:test';
import { drainSync } from '../engine/drains.ts';
import { evaluate } from '../engine/evaluate.ts';
import type { HistoryEntry } from '../engine/types.ts';
import { buildHistory } from '../test-utils/build-history.ts';
import { rolloutFlow } from './rollout.ts';

const item = { key: 'rollout-7', fields: { repos: ['acme/web', 'acme/api', 'acme/cli'] } };

function setupTest() {
  return {
    evaluate: (history: readonly HistoryEntry[]) =>
      evaluate({ flow: rolloutFlow, item, history, going: [], attempts: 2, drain: drainSync }),
  };
}

test('it files every child at once and waits on them', async () => {
  const ctx = setupTest();

  const evaluation = await ctx.evaluate([]);

  expect({
    intents: evaluation.intents.map((intent) => intent.key),
    verdict: evaluation.verdict,
  }).toStrictEqual({
    intents: ['rollout-7/acme/web', 'rollout-7/acme/api', 'rollout-7/acme/cli'],
    verdict: { kind: 'waiting' },
  });
});

test('it keeps waiting while one child is still open', async () => {
  const ctx = setupTest();
  const history = buildHistory([
    { kind: 'filed-item-ended', key: 'rollout-7/acme/web', reason: 'merged', value: null },
    { kind: 'filed-item-ended', key: 'rollout-7/acme/cli', reason: 'merged', value: null },
  ]);

  const evaluation = await ctx.evaluate(history);

  expect({ intents: evaluation.intents, verdict: evaluation.verdict }).toStrictEqual({
    intents: [
      {
        kind: 'file',
        key: 'rollout-7/acme/api',
        type: 'rollout-child',
        filing: { title: 'Roll out to acme/api', fields: { repo: 'acme/api' } },
      },
    ],
    verdict: { kind: 'waiting' },
  });
});

test('it sends one report and ends once every child has ended', async () => {
  const ctx = setupTest();
  const history = buildHistory([
    { kind: 'filed-item-ended', key: 'rollout-7/acme/web', reason: 'merged', value: null },
    { kind: 'filed-item-ended', key: 'rollout-7/acme/api', reason: 'stopped', value: null },
    { kind: 'filed-item-ended', key: 'rollout-7/acme/cli', reason: 'merged', value: null },
  ]);

  const evaluation = await ctx.evaluate(history);

  expect({ intents: evaluation.intents, verdict: evaluation.verdict }).toStrictEqual({
    intents: [{ kind: 'report', key: 'summary', report: 'rolledOut', value: { landed: 2, of: 3 } }],
    verdict: { kind: 'end', reason: 'partly rolled out' },
  });
});
