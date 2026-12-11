import { expect, test } from 'bun:test';
import { buildMockStoredAttempt } from '../test-utils/build-mock-stored-attempt.ts';
import { buildMockStoredItem } from '../test-utils/build-mock-stored-item.ts';
import { buildMockStoredWantedRun } from '../test-utils/build-mock-stored-wanted-run.ts';
import { pickRunCancel } from './pick-run-cancel.ts';

test('it cancels a run that waits under the key, with the step it runs', () => {
  const item = buildMockStoredItem({ key: 'bx-1' });

  expect(
    pickRunCancel({
      item,
      key: 'review/1',
      runs: [buildMockStoredWantedRun({ item: 'bx-1', key: 'review/1', step: 'review' })],
      attempts: [],
    }),
  ).toStrictEqual({ kind: 'cancel', item, step: 'review' });
});

test('it cancels an attempt going under the key', () => {
  const item = buildMockStoredItem({ key: 'bx-1' });

  expect(
    pickRunCancel({
      item,
      key: 'build/1',
      runs: [],
      attempts: [buildMockStoredAttempt({ item: 'bx-1', key: 'build/1', step: 'build' })],
    }),
  ).toStrictEqual({ kind: 'cancel', item, step: 'build' });
});

test('it finds no run under a key whose runs are under other keys', () => {
  expect(
    pickRunCancel({
      item: buildMockStoredItem({ key: 'bx-1' }),
      key: 'build/1',
      runs: [buildMockStoredWantedRun({ item: 'bx-1', key: 'review/1' })],
      attempts: [buildMockStoredAttempt({ item: 'bx-1', key: 'build/2' })],
    }),
  ).toStrictEqual({ kind: 'run-not-found' });
});

test('it writes no second cancel of an attempt an earlier cancel already stops', () => {
  expect(
    pickRunCancel({
      item: buildMockStoredItem({ key: 'bx-1' }),
      key: 'build/1',
      runs: [],
      attempts: [buildMockStoredAttempt({ item: 'bx-1', key: 'build/1', cancelled: true })],
    }),
  ).toStrictEqual({ kind: 'cancelled' });
});

test('it refuses a cancel for an item the store lacks', () => {
  expect(pickRunCancel({ item: null, key: 'build/1', runs: [], attempts: [] })).toStrictEqual({
    kind: 'not-found',
  });
});

test('it refuses a cancel for an item that has ended', () => {
  expect(
    pickRunCancel({
      item: buildMockStoredItem({ ended: { reason: 'done', value: null } }),
      key: 'build/1',
      runs: [buildMockStoredWantedRun({ item: 'bx-1', key: 'build/1' })],
      attempts: [],
    }),
  ).toStrictEqual({ kind: 'ended' });
});
