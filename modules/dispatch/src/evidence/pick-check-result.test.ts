import { expect, test } from 'bun:test';
import type { CheckReading } from '@boxxy/model';
import { brandSchemas } from '@boxxy/model';
import { pickCheckResult } from './pick-check-result.ts';

function setupTest() {
  return { head: brandSchemas.commitSha.parse('9c1e0f5a2b3c4d5e6f708192a3b4c5d6e7f80910') };
}

test('it passes a check run in success', () => {
  const ctx = setupTest();
  const reading: CheckReading = { state: 'success', source: 'check-run' };

  expect(pickCheckResult('pr / checks', ctx.head, reading)).toStrictEqual({ kind: 'passed' });
});

test('it takes a pending check run as pending', () => {
  const ctx = setupTest();
  const reading: CheckReading = { state: 'pending', source: 'check-run' };

  expect(pickCheckResult('pr / checks', ctx.head, reading)).toStrictEqual({ kind: 'pending' });
});

test('it takes a check with no run as pending', () => {
  const ctx = setupTest();

  expect(pickCheckResult('pr / checks', ctx.head, undefined)).toStrictEqual({ kind: 'pending' });
});

test.each(['success', 'failure', 'pending'] as const)(
  'it takes a commit status in %s as pending, because only a check run counts',
  (state) => {
    const ctx = setupTest();
    const reading: CheckReading = { state, source: 'commit-status' };

    expect(pickCheckResult('pr / checks', ctx.head, reading)).toStrictEqual({ kind: 'pending' });
  },
);

test.each(['failure', 'other'] as const)(
  'it refuses a check run in %s as check-failed',
  (state) => {
    const ctx = setupTest();
    const reading: CheckReading = { state, source: 'check-run' };

    expect(pickCheckResult('pr / checks', ctx.head, reading)).toStrictEqual({
      kind: 'refused',
      refusal: { reason: 'check-failed', check: 'pr / checks', head: ctx.head },
    });
  },
);
