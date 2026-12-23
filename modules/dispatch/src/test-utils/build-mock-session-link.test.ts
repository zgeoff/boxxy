import { expect, test } from 'bun:test';
import { buildMockSessionLink } from './build-mock-session-link.ts';

test('it applies the fields given over a superseded attempt that continues none', () => {
  expect(buildMockSessionLink({ attemptId: 'at_1', open: true })).toStrictEqual({
    attemptId: 'at_1',
    item: 'note-1',
    continued: { kind: 'recorded', attemptId: null },
    open: true,
    newest: false,
  });
});
