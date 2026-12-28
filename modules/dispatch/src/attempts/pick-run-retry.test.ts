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
      returns: {},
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
      returns: {},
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
      returns: {},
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
      runs: [buildMockStoredWantedRun({ item: 'bx-1', key: 'build/8' })],
      attempts: [],
      returns: {},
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
      returns: {},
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
      returns: {},
    }),
  ).toStrictEqual({ kind: 'ended' });
});

test('it retries a key the stored verdict holds on whose returns alone ran out', () => {
  const item = buildMockStoredItem({ key: 'bx-1' });

  expect(
    pickRunRetry({
      item,
      key: 'build/1',
      history: [],
      evaluation: {
        version: 'v-hash-1',
        flow: 'fix',
        trigger: 4,
        verdict: { kind: 'hold', reason: 'returns used up', key: 'build/1' },
        reads: ['build/1'],
        awaits: [],
      },
      runs: [],
      attempts: [],
      returns: { 'build/1': { lostCount: 3, lastReason: 'lost', lastDetail: null } },
    }),
  ).toStrictEqual({ kind: 'retry', item });
});

test.each(['build/1', 'toString'])(
  'it refuses a second retry of the key %s before the verdict that held on it is replaced',
  (key) => {
    expect(
      pickRunRetry({
        item: buildMockStoredItem({ key: 'bx-1' }),
        key,
        history: [{ kind: 'retry', sequence: 1, key }],
        evaluation: {
          version: 'v-hash-1',
          flow: 'fix',
          trigger: 4,
          verdict: { kind: 'hold', reason: 'returns used up', key },
          reads: [key],
          awaits: [],
        },
        runs: [],
        attempts: [],
        returns: {},
      }),
    ).toStrictEqual({ kind: 'not-used-up' });
  },
);

test('it refuses a retry of a key whose attempts only returned, before a verdict holds on it', () => {
  expect(
    pickRunRetry({
      item: buildMockStoredItem({ key: 'bx-1' }),
      key: 'build/1',
      history: [],
      evaluation: null,
      runs: [],
      attempts: [],
      returns: {
        'build/1': { lostCount: 0, lastReason: 'not-now', lastDetail: 'the host is down' },
      },
    }),
  ).toStrictEqual({ kind: 'not-used-up' });
});

test('it retries a key again once its returns ran out after the last retry', () => {
  const item = buildMockStoredItem({ key: 'bx-1' });

  expect(
    pickRunRetry({
      item,
      key: 'build/1',
      history: [{ kind: 'retry', sequence: 1, key: 'build/1' }],
      evaluation: {
        version: 'v-hash-1',
        flow: 'fix',
        trigger: 9,
        verdict: { kind: 'hold', reason: 'returns used up', key: 'build/1' },
        reads: ['build/1'],
        awaits: [],
      },
      runs: [],
      attempts: [],
      returns: { 'build/1': { lostCount: 3, lastReason: 'lost', lastDetail: null } },
    }),
  ).toStrictEqual({ kind: 'retry', item });
});
