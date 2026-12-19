import { expect, test } from 'bun:test';
import { hold } from './hold.ts';

test('it gives a hold verdict with its reason', () => {
  expect(hold('rounds used up')).toStrictEqual({ kind: 'hold', reason: 'rounds used up' });
});

test('it gives a hold verdict that names the key to retry', () => {
  expect(hold('merge blocked', { retry: 'merge/1' })).toStrictEqual({
    kind: 'hold',
    reason: 'merge blocked',
    retry: 'merge/1',
  });
});
