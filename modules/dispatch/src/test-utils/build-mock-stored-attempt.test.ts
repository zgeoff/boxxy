import { expect, test } from 'bun:test';
import { buildMockStoredAttempt } from './build-mock-stored-attempt.ts';

test('it builds a running attempt with the overrides given', () => {
  expect(buildMockStoredAttempt({ state: 'reconciling', session: null })).toStrictEqual({
    attemptId: 'at_1',
    item: 'bx-1',
    itemType: 'bug',
    flow: 'fix',
    key: 'build/1',
    step: 'build',
    recipe: 'build-v1',
    try: false,
    version: 'v-hash-1',
    worker: 'fn',
    function: 'build',
    attempt: 1,
    input: { spec: 'Fix the parser' },
    pool: 'all',
    state: 'reconciling',
    session: null,
    recorded: {},
    continues: null,
    resumable: null,
    usage: null,
    claimedAt: 1000,
    startedAt: 1000,
    cancelled: false,
  });
});
