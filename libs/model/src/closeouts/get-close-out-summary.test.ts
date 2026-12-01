import { expect, test } from 'bun:test';
import { getCloseOutSummary } from './get-close-out-summary.ts';

test.each([
  [
    'a blocked build with friction',
    {
      result: { kind: 'blocked', reason: 'Which theme API?' },
      criteria: [],
      openItems: [],
      friction: [{ target: { kind: 'skill', name: 'testing' }, change: 'Name the fake.' }],
      frictionDropped: 0,
    },
    {
      kind: 'blocked',
      reason: 'Which theme API?',
      friction: [{ target: { kind: 'skill', name: 'testing' }, change: 'Name the fake.' }],
    },
  ],
  [
    'a triage that needs the owner, by its question',
    {
      result: { kind: 'needs-owner', question: 'Which repo?' },
      relations: [],
      friction: [],
      frictionDropped: 0,
    },
    { kind: 'needs-owner', reason: 'Which repo?', friction: [] },
  ],
  [
    "a review's reading, which has no result",
    { round: 1, cause: 'first', reading: {}, unrelatedLines: null },
    { kind: null, reason: null, friction: [] },
  ],
  ['no close-out', null, { kind: null, reason: null, friction: [] }],
] as const)('it summarizes %s', (_title, closeOut, expected) => {
  expect(getCloseOutSummary(closeOut)).toStrictEqual(expected);
});
