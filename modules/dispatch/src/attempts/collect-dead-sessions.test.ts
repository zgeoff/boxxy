import { expect, test } from 'bun:test';
import { buildMockSessionLink } from '../test-utils/build-mock-session-link.ts';
import { collectDeadSessions } from './collect-dead-sessions.ts';
import type { SessionLink } from './types.ts';

test.each<{ name: string; links: SessionLink[]; dead: string[] }>([
  {
    name: 'a returned attempt whose retry started a fresh session',
    links: [
      buildMockSessionLink({ attemptId: 'at_1' }),
      buildMockSessionLink({ attemptId: 'at_2', newest: true }),
    ],
    dead: ['at_1'],
  },
  {
    name: 'no attempt that is the newest under its key',
    links: [buildMockSessionLink({ attemptId: 'at_1', newest: true })],
    dead: [],
  },
  {
    name: 'a superseded attempt while an open retry runs a session of its own',
    links: [
      buildMockSessionLink({ attemptId: 'at_1' }),
      buildMockSessionLink({ attemptId: 'at_2', open: true }),
    ],
    dead: ['at_1'],
  },
  {
    name: 'no superseded attempt that an open attempt continues',
    links: [
      buildMockSessionLink({ attemptId: 'at_1' }),
      buildMockSessionLink({
        attemptId: 'at_2',
        open: true,
        continued: { kind: 'recorded', attemptId: 'at_1' },
      }),
    ],
    dead: [],
  },
  {
    name: 'no superseded attempt whose session the newest attempt under another key shares',
    links: [
      buildMockSessionLink({ attemptId: 'at_build_1' }),
      buildMockSessionLink({ attemptId: 'at_build_2', newest: true }),
      buildMockSessionLink({
        attemptId: 'at_fix_1',
        continued: { kind: 'recorded', attemptId: 'at_build_1' },
      }),
      buildMockSessionLink({
        attemptId: 'at_fix_2',
        newest: true,
        continued: { kind: 'recorded', attemptId: 'at_fix_1' },
      }),
    ],
    dead: [],
  },
  {
    name: 'every attempt of a chain that a newer chain under the same keys superseded',
    links: [
      buildMockSessionLink({ attemptId: 'at_build_1' }),
      buildMockSessionLink({
        attemptId: 'at_fix_1',
        continued: { kind: 'recorded', attemptId: 'at_build_1' },
      }),
      buildMockSessionLink({ attemptId: 'at_build_2', newest: true }),
      buildMockSessionLink({
        attemptId: 'at_fix_2',
        newest: true,
        continued: { kind: 'recorded', attemptId: 'at_build_2' },
      }),
    ],
    dead: ['at_build_1', 'at_fix_1'],
  },
  {
    name: 'no attempt of an item with an attempt whose link was never recorded',
    links: [
      buildMockSessionLink({ attemptId: 'at_1' }),
      buildMockSessionLink({ attemptId: 'at_2', newest: true, continued: { kind: 'unrecorded' } }),
      buildMockSessionLink({ attemptId: 'at_3', item: 'note-2' }),
    ],
    dead: ['at_3'],
  },
  {
    name: 'an attempt whose predecessor the read left out',
    links: [
      buildMockSessionLink({
        attemptId: 'at_2',
        continued: { kind: 'recorded', attemptId: 'at_1' },
      }),
    ],
    dead: ['at_2'],
  },
])('it collects $name', (row) => {
  expect(collectDeadSessions(row.links)).toStrictEqual(row.dead);
});
