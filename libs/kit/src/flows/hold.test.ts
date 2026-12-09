import { expect, test } from 'bun:test';
import { hold } from './hold.ts';

test('it gives a hold verdict with its reason', () => {
  expect(hold('rounds used up')).toStrictEqual({ kind: 'hold', reason: 'rounds used up' });
});
