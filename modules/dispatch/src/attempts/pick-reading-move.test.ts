import { expect, test } from 'bun:test';
import type { Reading } from '@boxxy/model';
import { buildMockStoredAttempt } from '../test-utils/build-mock-stored-attempt.ts';
import { buildMockUsage } from '../test-utils/build-mock-usage.ts';
import { pickReadingMove } from './pick-reading-move.ts';
import type { AttemptMove } from './types.ts';

test.each<{ name: string; reading: Reading; move: AttemptMove }>([
  {
    name: 'going',
    reading: { kind: 'going', lastActivityAt: 1500, usage: buildMockUsage() },
    move: { kind: 'keep-going', usage: buildMockUsage(), lastActivityAt: 1500 },
  },
  {
    name: 'done',
    reading: { kind: 'done', outcome: 'built', value: { sha: 'abc' }, usage: buildMockUsage() },
    move: {
      kind: 'close',
      outcome: 'built',
      value: { sha: 'abc' },
      usage: buildMockUsage(),
      touched: [],
    },
  },
  {
    name: 'failed',
    reading: {
      kind: 'failed',
      reason: 'the tests failed',
      usage: buildMockUsage(),
      touched: ['github:pull_request:1'],
    },
    move: {
      kind: 'fail',
      cause: 'the tests failed',
      usage: buildMockUsage(),
      touched: ['github:pull_request:1'],
    },
  },
  {
    name: 'usage-limit',
    reading: { kind: 'usage-limit', usage: buildMockUsage() },
    move: { kind: 'return', reason: 'usage-limit', usage: buildMockUsage(), backoff: true },
  },
  {
    name: 'gone',
    reading: { kind: 'gone' },
    move: { kind: 'return', reason: 'lost', usage: null, backoff: false },
  },
])('it moves a running attempt on from a $name reading', (row) => {
  expect(
    pickReadingMove({
      attempt: buildMockStoredAttempt({ state: 'running' }),
      reading: row.reading,
      timeoutMinutes: null,
      now: 2000,
    }),
  ).toStrictEqual(row.move);
});

test('it starts again a reconciling attempt the worker has no trace of', () => {
  expect(
    pickReadingMove({
      attempt: buildMockStoredAttempt({ state: 'reconciling', session: null }),
      reading: { kind: 'gone' },
      timeoutMinutes: null,
      now: 2000,
    }),
  ).toStrictEqual({ kind: 'start-again' });
});

test('it stops a cancelled attempt whatever the worker reports, keeping the reading usage', () => {
  expect(
    pickReadingMove({
      attempt: buildMockStoredAttempt({ cancelled: true }),
      reading: { kind: 'done', outcome: 'built', value: {}, usage: buildMockUsage() },
      timeoutMinutes: null,
      now: 2000,
    }),
  ).toStrictEqual({ kind: 'stop', settled: { kind: 'cancelled' }, usage: buildMockUsage() });
});

test.each([
  { now: 60_999, move: 'keep-going' },
  { now: 61_000, move: 'stop' },
])('it stops a going attempt at its timeout, at $now ms', (row) => {
  const picked = pickReadingMove({
    attempt: buildMockStoredAttempt({ startedAt: 1000 }),
    reading: { kind: 'going', lastActivityAt: 1000, usage: { kind: 'unavailable' } },
    timeoutMinutes: 1,
    now: row.now,
  });

  expect(picked.kind).toBe(row.move);
});

test('it times out a stopped attempt as timed-out', () => {
  expect(
    pickReadingMove({
      attempt: buildMockStoredAttempt({ startedAt: 1000 }),
      reading: { kind: 'going', lastActivityAt: 1000, usage: { kind: 'unavailable' } },
      timeoutMinutes: 1,
      now: 61_000,
    }),
  ).toStrictEqual({
    kind: 'stop',
    settled: { kind: 'timed-out' },
    usage: { kind: 'unavailable' },
  });
});
