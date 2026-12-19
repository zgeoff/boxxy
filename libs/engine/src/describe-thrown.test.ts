import { expect, test } from 'bun:test';
import { describeThrown } from './describe-thrown.ts';

test('it answers text for an error whose message is set to a number', () => {
  const error = Object.assign(new Error('unused'), { message: 42 });

  expect(describeThrown(error)).toBe('42');
});
