import { expect, test } from 'bun:test';
import { pickNoteRefusal } from './pick-note-refusal.ts';

test.each([
  ['a note of one character', 'x', 0, null],
  ['a note of 2,000 characters', 'x'.repeat(2000), 0, null],
  ['the 50th note', 'Next, the tests.', 49, null],
  ['an empty note', '', 0, 'empty'],
  ['a note of spaces only', '   \n', 0, 'empty'],
  ['a note of 2,001 characters', 'x'.repeat(2001), 0, 'too-long'],
  ['the 51st note', 'Next, the tests.', 50, 'too-many'],
] as const)('it answers %s with %p', (_title, text, count, expected) => {
  expect(pickNoteRefusal('running', text, count)).toBe(expected);
});

test.each([
  ['running', null],
  ['closing', null],
  ['failed', 'not-current'],
  ['succeeded', 'not-current'],
] as const)('it answers a note to a %s attempt with %p', (state, expected) => {
  expect(pickNoteRefusal(state, 'Next, the tests.', 0)).toBe(expected);
});
