import { expect, test } from 'bun:test';
import { formatWatchEvent } from './format-watch-event.ts';

test.each([
  {
    name: 'a waiting event with a report',
    event: {
      kind: 'waiting',
      item: 'memo-1',
      message: 'approve',
      report: { key: 'approval/1', name: 'approvalNeeded', value: { text: 'Ship it?' } },
    },
    line: 'waiting  memo-1  approve  (report approval/1)',
  },
  {
    name: 'a waiting event with no report',
    event: { kind: 'waiting', item: 'memo-1', message: 'approve', report: null },
    line: 'waiting  memo-1  approve',
  },
  {
    name: 'a stopped event',
    event: { kind: 'stopped', item: 'memo-1', message: 'approve' },
    line: 'stopped  memo-1  approve',
  },
  {
    name: 'an ended event',
    event: { kind: 'ended', item: 'memo-1', type: 'memo', reason: 'merged', sequence: 120 },
    line: 'ended  memo-1  memo  merged  (sequence 120)',
  },
  {
    name: 'an ended event with a line break in its reason',
    event: { kind: 'ended', item: 'memo-1', type: 'memo', reason: 'a\nb', sequence: 7 },
    line: String.raw`ended  memo-1  memo  "a\nb"  (sequence 7)`,
  },
  {
    name: 'an item key with a line separator',
    event: { kind: 'stopped', item: 'memo\u2028second-line', message: 'approve' },
    line: String.raw`stopped  "memo\u2028second-line"  approve`,
  },
  {
    name: 'an item key with a next-line character',
    event: { kind: 'stopped', item: 'memo\u0085second-line', message: 'approve' },
    line: String.raw`stopped  "memo\u0085second-line"  approve`,
  },
  {
    name: 'an item key with a line break',
    event: { kind: 'stopped', item: 'memo\nsecond-line', message: 'approve' },
    line: String.raw`stopped  "memo\nsecond-line"  approve`,
  },
  {
    name: 'a report key with a carriage return',
    event: {
      kind: 'waiting',
      item: 'memo-1',
      message: 'approve',
      report: { key: 'approval\r1', name: 'approvalNeeded', value: null },
    },
    line: String.raw`waiting  memo-1  approve  (report "approval\r1")`,
  },
] as const)('it prints one line for $name', (row) => {
  expect(formatWatchEvent(row.event)).toBe(row.line);
});
