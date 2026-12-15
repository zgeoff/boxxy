import { expect, test } from 'bun:test';
import { collectAwaitingChanges } from './collect-awaiting-changes.ts';

test.each([
  ['nothing for an empty set that stays empty', [], [], { awaiting: [], changes: [] }],
  [
    'waiting for a pair the read adds',
    [],
    [{ item: 'memo-1', message: 'approve', report: null }],
    {
      awaiting: [{ item: 'memo-1', message: 'approve', report: null }],
      changes: [{ kind: 'waiting', item: 'memo-1', message: 'approve', report: null }],
    },
  ],
  [
    'stopped for a pair the read lacks',
    [{ item: 'memo-1', message: 'approve', report: null }],
    [],
    { awaiting: [], changes: [{ kind: 'stopped', item: 'memo-1', message: 'approve' }] },
  ],
  [
    'nothing for a pair in both, and keeps its first report',
    [
      {
        item: 'memo-1',
        message: 'approve',
        report: { key: 'approval/1', name: 'approvalNeeded', value: 1 },
      },
    ],
    [
      {
        item: 'memo-1',
        message: 'approve',
        report: { key: 'approval/2', name: 'approvalNeeded', value: 2 },
      },
    ],
    {
      awaiting: [
        {
          item: 'memo-1',
          message: 'approve',
          report: { key: 'approval/1', name: 'approvalNeeded', value: 1 },
        },
      ],
      changes: [],
    },
  ],
  [
    'stopped for one message of an item that still awaits another',
    [
      { item: 'memo-1', message: 'approve', report: null },
      { item: 'memo-1', message: 'reject', report: null },
    ],
    [{ item: 'memo-1', message: 'reject', report: null }],
    {
      awaiting: [{ item: 'memo-1', message: 'reject', report: null }],
      changes: [{ kind: 'stopped', item: 'memo-1', message: 'approve' }],
    },
  ],
  [
    'stopped then waiting when one item stops and another starts',
    [{ item: 'memo-1', message: 'approve', report: null }],
    [{ item: 'memo-2', message: 'approve', report: null }],
    {
      awaiting: [{ item: 'memo-2', message: 'approve', report: null }],
      changes: [
        { kind: 'stopped', item: 'memo-1', message: 'approve' },
        { kind: 'waiting', item: 'memo-2', message: 'approve', report: null },
      ],
    },
  ],
  [
    'waiting for each item apart when two items await the same message',
    [{ item: 'memo-1', message: 'approve', report: null }],
    [
      { item: 'memo-1', message: 'approve', report: null },
      { item: 'memo-2', message: 'approve', report: null },
    ],
    {
      awaiting: [
        { item: 'memo-1', message: 'approve', report: null },
        { item: 'memo-2', message: 'approve', report: null },
      ],
      changes: [{ kind: 'waiting', item: 'memo-2', message: 'approve', report: null }],
    },
  ],
] as const)('it gives %s', (_case, before, read, expected) => {
  expect(collectAwaitingChanges(before, read)).toStrictEqual(expected);
});
