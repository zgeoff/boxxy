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
