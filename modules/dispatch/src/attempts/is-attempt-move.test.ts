import { expect, test } from 'bun:test';
import type { AttemptState } from '../types.ts';
import { isAttemptMove } from './is-attempt-move.ts';

test.each<{ from: AttemptState; to: AttemptState; allowed: boolean }>([
  { from: 'starting', to: 'running', allowed: true },
  { from: 'starting', to: 'returned', allowed: true },
  { from: 'reconciling', to: 'running', allowed: true },
  { from: 'reconciling', to: 'closing', allowed: false },
  { from: 'running', to: 'cancelled', allowed: true },
  { from: 'closing', to: 'succeeded', allowed: true },
  { from: 'running', to: 'succeeded', allowed: false },
  { from: 'closing', to: 'returned', allowed: true },
  { from: 'closing', to: 'running', allowed: false },
  { from: 'succeeded', to: 'running', allowed: false },
  { from: 'returned', to: 'starting', allowed: false },
])('it answers $allowed for a move from $from to $to', (row) => {
  expect(isAttemptMove(row.from, row.to)).toBe(row.allowed);
});
