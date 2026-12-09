import { expect, test } from 'bun:test';
import { end } from './end.ts';

test('it gives an end verdict with its reason and value', () => {
  expect(end('merged', { url: 'https://example.test/pull/1' })).toStrictEqual({
    kind: 'end',
    reason: 'merged',
    value: { url: 'https://example.test/pull/1' },
  });
});

test('it leaves the value out of an end verdict given none', () => {
  expect(end('written')).toStrictEqual({ kind: 'end', reason: 'written' });
});
