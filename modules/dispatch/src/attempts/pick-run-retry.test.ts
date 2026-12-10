import { expect, test } from 'bun:test';
import { buildMockStoredAttempt } from '../test-utils/build-mock-stored-attempt.ts';
import { buildMockStoredItem } from '../test-utils/build-mock-stored-item.ts';
import { buildMockStoredWantedRun } from '../test-utils/build-mock-stored-wanted-run.ts';
import { pickRunRetry } from './pick-run-retry.ts';

test('it retries a key the stored verdict holds on as used up', () => {
  const item = buildMockStoredItem({ key: 'bx-1' });

  expect(
    pickRunRetry({
      item,
      key: 'build/1',
      history: [
        {
          kind: 'attempt',
          sequence: 1,
          key: 'build/1',
          step: 'build',
          recipe: 'build-v1',
          version: 'v-hash-1',
          attemptId: 'at_1',
          attempt: 1,
          input: {},
          settled: { kind: 'failed', cause: 'the build broke' },
          value: null,
        },
      ],
      evaluation: {
        version: 'v-hash-1',
        flow: 'fix',
        trigger: 4,
        verdict: { kind: 'hold', reason: 'attempts used up', key: 'build/1' },
        reads: ['build/1'],
        awaits: [],
      },
      runs: [],
      attempts: [],
    }),
  ).toStrictEqual({ kind: 'retry', item });
});

test('it refuses a retry of a key that still waits for a claim', () => {
  expect(
    pickRunRetry({
      item: buildMockStoredItem({ key: 'bx-1' }),
      key: 'build/1',
      history: [],
      evaluation: {
        version: 'v-hash-1',
        flow: 'fix',
        trigger: 4,
        verdict: { kind: 'waiting' },
        reads: [],
        awaits: [],
      },
      runs: [buildMockStoredWantedRun({ item: 'bx-1', key: 'build/1' })],
      attempts: [],
    }),
  ).toStrictEqual({ kind: 'not-used-up' });
});

test('it refuses a retry of a key with an attempt going', () => {
  expect(
    pickRunRetry({
      item: buildMockStoredItem({ key: 'bx-1' }),
      key: 'build/1',
      history: [],
      evaluation: null,
      runs: [],
      attempts: [buildMockStoredAttempt({ item: 'bx-1', key: 'build/1' })],
    }),
  ).toStrictEqual({ kind: 'not-used-up' });
});

test('it finds no run under a key the item never ran, wanted or cancelled', () => {
  expect(
    pickRunRetry({
      item: buildMockStoredItem({ key: 'bx-1' }),
      key: 'build/9',
      history: [{ kind: 'report', sequence: 1, key: 'build/9', report: 'status' }],
      evaluation: null,
      runs: [buildMockStoredWantedRun({ item: 'bx-2', key: 'build/9' })],
      attempts: [],
    }),
  ).toStrictEqual({ kind: 'run-not-found' });
});

test('it refuses a retry for an item the store lacks', () => {
  expect(
    pickRunRetry({
      item: null,
      key: 'build/1',
      history: [],
      evaluation: null,
      runs: [],
      attempts: [],
    }),
  ).toStrictEqual({ kind: 'not-found' });
});

test('it refuses a retry for an item that has ended', () => {
  expect(
    pickRunRetry({
      item: buildMockStoredItem({ ended: { reason: 'closed', value: null } }),
      key: 'build/1',
      history: [],
      evaluation: null,
      runs: [],
      attempts: [],
    }),
  ).toStrictEqual({ kind: 'ended' });
});
