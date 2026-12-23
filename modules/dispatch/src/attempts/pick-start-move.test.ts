import { expect, test } from 'bun:test';
import type { StartOutcome } from '@boxxy/model';
import { pickStartMove } from './pick-start-move.ts';
import type { AttemptMove } from './types.ts';

test.each<{ name: string; outcome: StartOutcome; move: AttemptMove }>([
  {
    name: 'a start',
    outcome: { kind: 'started', session: 'ses_1', recorded: { startCommit: '9f2c' } },
    move: { kind: 'start', session: 'ses_1', recorded: { startCommit: '9f2c' }, fresh: false },
  },
  {
    name: 'a start that began a new session in place of the one it continues',
    outcome: { kind: 'started', session: 'ses_2', recorded: {}, fresh: true },
    move: { kind: 'start', session: 'ses_2', recorded: {}, fresh: true },
  },
  {
    name: 'a fresh start from a worker that reports it only in what it recorded',
    outcome: { kind: 'started', session: 'ses_2', recorded: { fresh: 'true' } },
    move: { kind: 'start', session: 'ses_2', recorded: { fresh: 'true' }, fresh: true },
  },
  {
    name: 'a start whose typed answer says it resumed, over what it recorded',
    outcome: { kind: 'started', session: 'ses_1', recorded: { fresh: 'true' }, fresh: false },
    move: { kind: 'start', session: 'ses_1', recorded: { fresh: 'true' }, fresh: false },
  },
  {
    name: 'a capacity refusal',
    outcome: { kind: 'refused', cause: 'capacity', reason: 'no free slot' },
    move: { kind: 'return', reason: 'capacity', usage: null, backoff: true },
  },
  {
    name: 'a host-unavailable refusal',
    outcome: { kind: 'refused', cause: 'host-unavailable', reason: 'the host is down' },
    move: { kind: 'return', reason: 'host-unavailable', usage: null, backoff: true },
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
