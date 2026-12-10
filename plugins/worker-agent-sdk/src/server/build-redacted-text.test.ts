import { expect, test } from 'bun:test';
import { buildRedactedText } from './build-redacted-text.ts';

test.each([
  {
    case: 'one value',
    text: 'auth failed for tok-alpha-1234',
    values: ['tok-alpha-1234'],
    expected: 'auth failed for [redacted]',
  },
  {
    case: 'a shorter value inside a longer one',
    text: 'auth failed for tok-alpha-1234',
    values: ['alpha', 'tok-alpha-1234'],
    expected: 'auth failed for [redacted]',
  },
  {
    case: 'an empty value',
    text: 'auth failed',
    values: [''],
    expected: 'auth failed',
  },
])('it replaces every environment value in the text, with $case', (row) => {
  expect(buildRedactedText(row.text, row.values)).toBe(row.expected);
});
