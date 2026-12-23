import { expect, test } from 'bun:test';
import { buildMockSessionLink } from './build-mock-session-link.ts';

test('it builds a closed superseded attempt that continues none, with the fields given', () => {
  expect(buildMockSessionLink({ attemptId: 'at_1', open: true })).toStrictEqual({
    attemptId: 'at_1',
    item: 'note-1',
    continued: { kind: 'recorded', attemptId: null },
    open: true,
    newest: false,
  });
});
