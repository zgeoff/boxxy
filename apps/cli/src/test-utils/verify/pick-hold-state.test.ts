import { expect, test } from 'bun:test';
import { pickHoldState } from './pick-hold-state.ts';

test.each([
  {
    title: 'held by a lever for the reason',
    shown: { state: 'held', reason: 'owner stop', position: 'build, round 1' },
    expected: 'held',
  },
  {
    title: 'held by a lever for a different reason',
    shown: { state: 'held', reason: 'owner stop', position: 'build, round 1' },
    reason: 'needs-owner',
    expected: 'held for another reason',
  },
  {
    title: 'held by a rules hold for the reason',
    shown: {
      state: 'waiting',
      reason: 'needs-owner',
      position: 'hold (needs-owner), resumes at build, round 1',
    },
    reason: 'needs-owner',
    expected: 'held',
  },
  {
    title: 'held by a rules hold for a different reason',
    shown: {
      state: 'waiting',
      reason: 'blocked',
      position: 'hold (blocked), resumes at build, round 1',
    },
    reason: 'needs-owner',
    expected: 'held for another reason',
  },
  {
    title: 'ready',
    shown: { state: 'ready', reason: null, position: 'build, round 1' },
    expected: 'lifted',
  },
  {
    title: 'waiting for a reason that is no hold',
    shown: {
      state: 'waiting',
      reason: 'owner stop',
      position: 'ended (reviewed)',
    },
    expected: 'lifted',
  },
])('#pickHoldState reads "$expected" for an item $title', (row) => {
  expect(pickHoldState(row.shown, row.reason ?? 'owner stop')).toBe(row.expected);
});
