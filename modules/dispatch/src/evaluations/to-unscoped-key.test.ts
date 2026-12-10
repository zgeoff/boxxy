import { expect, test } from 'bun:test';
import { toUnscopedKey } from './to-unscoped-key.ts';

test.each([
  ['a try item filing key', 'try-7', 'try-7/child/1', 'child/1'],
  ['a try item step key', 'try-7', 'draft/1', 'draft/1'],
  ['another try filing key', 'try-7', 'try-8/child/1', 'try-8/child/1'],
  ['a live item key', null, 'child/1', 'child/1'],
] as const)('it gives %s as the flow wrote it', (_name, tryID, key, expected) => {
  expect(toUnscopedKey(tryID, key)).toBe(expected);
});
