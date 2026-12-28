import { expect, test } from 'bun:test';
import type { StartOutcome } from '@boxxy/model';
import { pickStartMove } from './pick-start-move.ts';
import type { AttemptMove } from './types.ts';

test.each<{ name: string; outcome: StartOutcome; move: AttemptMove }>([
  {
    name: 'a start',
    outcome: { kind: 'started', session: 'ses_1', recorded: { startCommit: '9f2c' } },
    move: { kind: 'start', session: 'ses_1', recorded: { startCommit: '9f2c' } },
  },
  {
    name: 'a not-now refusal',
    outcome: { kind: 'refused', cause: 'not-now', reason: 'the host is down' },
    move: {
      kind: 'return',
      reason: 'not-now',
      detail: 'the host is down',
      usage: null,
      backoff: true,
    },
  },
  {
    name: 'any other refusal',
    outcome: { kind: 'refused', cause: 'other', reason: 'the settings are bad' },
    move: { kind: 'fail', cause: 'the settings are bad', usage: null, touched: [] },
  },
  {
    name: 'an unknown answer',
    outcome: { kind: 'unknown', reason: 'the call timed out' },
    move: { kind: 'reconcile' },
  },
])('it picks the move for $name', (row) => {
  expect(pickStartMove(row.outcome)).toStrictEqual(row.move);
});
