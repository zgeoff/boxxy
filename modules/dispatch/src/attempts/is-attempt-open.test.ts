import { expect, test } from 'bun:test';
import { isAttemptOpen } from './is-attempt-open.ts';

test.each(['starting', 'reconciling', 'running', 'closing'] as const)(
  'it answers true for an attempt that is %s',
  (state) => {
    expect(isAttemptOpen(state)).toBeTrue();
  },
);

test.each(['succeeded', 'failed', 'returned', 'cancelled'] as const)(
  'it answers false for an attempt that is %s',
  (state) => {
    expect(isAttemptOpen(state)).toBeFalse();
  },
);
