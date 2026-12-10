import { expect, test } from 'bun:test';
import { toScopedKey } from './to-scoped-key.ts';

test.each([
  ['a try item', 'try-7', 'try-7/child/1'],
  ['a live item', null, 'child/1'],
] as const)('it stores the filing key of %s as %s', (_name, tryID, expected) => {
  expect(toScopedKey(tryID, 'child/1')).toBe(expected);
});
