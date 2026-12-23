import { expect, test } from 'bun:test';
import { describeUnsaved } from './describe-unsaved.ts';

test.each([[undefined], [null], [{ rows: [1, 'a', true] }]])(
  'it finds nothing wrong with %p',
  (value) => {
    expect(describeUnsaved(value)).toBeNull();
  },
);

test('it says why a value that holds a BigInt is refused', () => {
  expect(describeUnsaved({ rows: [10n] })).toStartWith(
    "the deployment gave a value that can't be saved: ",
  );
});

test('it says why a value that holds itself is refused', () => {
  const value: Record<string, unknown> = {};

  value['self'] = value;

  expect(describeUnsaved(value)).toStartWith("the deployment gave a value that can't be saved: ");
});

test.each([
  [{ ratio: Number.NaN }, 'JSON holds no NaN'],
  [{ ratio: Number.POSITIVE_INFINITY }, 'JSON holds no Infinity'],
  [{ counts: new Map([['core', 1]]) }, 'JSON holds no Map'],
  [{ repos: new Set(['core']) }, 'JSON holds no Set'],
])('it refuses %p, which JSON would change without an error', (value, reason) => {
  expect(describeUnsaved(value)).toBe(`the deployment gave a value that can't be saved: ${reason}`);
});
