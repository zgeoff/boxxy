import { expect, test } from 'bun:test';
import { formatOneLine } from './format-one-line.ts';

test.each([
  ['the press broke', 'the press broke'],
  ['first\nsecond', String.raw`first\u000asecond`],
  ['first\rsecond', String.raw`first\u000dsecond`],
  ['tab\there\u007F', String.raw`tab\u0009here\u007f`],
  ['café · ok', 'café · ok'],
])('it prints %p as %p', (text, line) => {
  expect(formatOneLine(text)).toBe(line);
});
