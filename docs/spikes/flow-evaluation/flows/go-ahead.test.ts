import { expect, test } from 'bun:test';
import { drainSync } from '../engine/drains.ts';
import { evaluate } from '../engine/evaluate.ts';
import type { HistoryEntry } from '../engine/types.ts';
import { buildDone, buildHistory } from '../test-utils/build-history.ts';
import { goAheadFlow } from './go-ahead.ts';

const item = { key: 'item-1', fields: { spec: 'fix the login loop', repo: 'acme/web' } };
const built = {
  pullRequest: { repo: 'acme/web', number: 412 },
  head: 'h1',
  url: 'https://example.test/pr/412',
};

function setupTest() {
  return {
    evaluate: (history: readonly HistoryEntry[]) =>
      evaluate({ flow: goAheadFlow, item, history, going: [], attempts: 2, drain: drainSync }),
  };
}

test('it wants the build first on an empty history', async () => {
  const ctx = setupTest();

  const evaluation = await ctx.evaluate([]);

  expect(evaluation).toStrictEqual({
    intents: [
      {
        kind: 'start',
        key: 'build/1',
        step: 'build',
        state: 'wanted',
        input: { spec: 'fix the login loop' },
      },
    ],
    verdict: { kind: 'waiting' },
    reads: ['build/1'],
    awaits: [],
    faults: [],
  });
});

test('it sends the go-ahead report and awaits the message when a steering path changed', async () => {
  const ctx = setupTest();
  const history = buildHistory([
    buildDone('build/1', 'build', 'built', built),
    buildDone('diff/h1', 'diff', 'listed', { paths: ['flows/land.ts'] }),
  ]);

  const evaluation = await ctx.evaluate(history);

  expect(evaluation).toStrictEqual({
    intents: [
      {
        kind: 'report',
        key: 'go-ahead/h1',
        report: 'goAheadNeeded',
        value: {
          url: built.url,
          pullRequest: built.pullRequest,
          head: 'h1',
          paths: ['flows/land.ts'],
          reply: 'goAhead',
        },
      },
    ],
    verdict: { kind: 'waiting' },
    reads: ['build/1', 'diff/h1', 'go-ahead/h1'],
    awaits: ['goAhead'],
    faults: [],
  });
});

test('it skips an answer about an older head and merges on the answer about this head', async () => {
  const ctx = setupTest();
  const history = buildHistory([
    buildDone('build/1', 'build', 'built', built),
    buildDone('diff/h1', 'diff', 'listed', { paths: ['flows/land.ts'] }),
    { kind: 'report', key: 'go-ahead/h1', report: 'goAheadNeeded' },
    { kind: 'message', name: 'goAhead', value: { head: 'h0', choice: 'stop' } },
    { kind: 'message', name: 'goAhead', value: { head: 'h1', choice: 'merge' } },
  ]);

  const evaluation = await ctx.evaluate(history);

  expect(evaluation.intents).toStrictEqual([
    {
      kind: 'start',
      key: 'merge/h1',
      step: 'merge',
      state: 'wanted',
      input: { pullRequest: built.pullRequest, heads: ['h1'] },
    },
  ]);
});

test('it ends merged and sends the landed report once the merge is done', async () => {
  const ctx = setupTest();
  const history = buildHistory([
    buildDone('build/1', 'build', 'built', built),
    buildDone('diff/h1', 'diff', 'listed', { paths: ['src/login.ts'] }),
    buildDone('merge/h1', 'merge', 'merged', { commit: 'c9' }),
  ]);

  const evaluation = await ctx.evaluate(history);

  expect({ intents: evaluation.intents, verdict: evaluation.verdict }).toStrictEqual({
    intents: [
      { kind: 'report', key: 'landed', report: 'landed', value: { url: built.url, commit: 'c9' } },
    ],
    verdict: { kind: 'end', reason: 'merged' },
  });
});
