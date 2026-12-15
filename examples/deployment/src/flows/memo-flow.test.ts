import { expect, test } from 'bun:test';
import { buildHistory, evaluate } from '@boxxy/testing';
import { memoFlow } from './memo-flow.ts';

test('it asks for approval of a new memo and waits for the answer', async () => {
  const item = {
    key: 'memo-1',
    type: 'memo',
    title: 'Ship the tide tables',
    body: '',
    fields: { text: 'Ship the tide tables on Friday?' },
  };

  const evaluation = await evaluate({ flow: memoFlow, item, history: buildHistory(memoFlow) });

  expect(evaluation).toStrictEqual({
    intents: [
      {
        kind: 'report',
        key: 'approval/1',
        report: 'approvalNeeded',
        value: { text: 'Ship the tide tables on Friday?' },
      },
    ],
    verdict: { kind: 'waiting' },
    reads: ['approval/1'],
    awaits: ['approve'],
    faults: [],
  });
});

test.each([
  ['approved', true],
  ['declined', false],
])('it ends the memo as %s with the sender of the answer', async (reason, approved) => {
  const item = {
    key: 'memo-2',
    type: 'memo',
    title: 'Ship the tide tables',
    body: '',
    fields: { text: 'Ship the tide tables on Friday?' },
  };

  const history = buildHistory(memoFlow).message('approve', { approved });

  const evaluation = await evaluate({ flow: memoFlow, item, history });

  expect(evaluation.verdict).toStrictEqual({ kind: 'end', reason, value: { by: 'fixture' } });
});
