import { expect, test } from 'bun:test';
import { brandSchemas } from '@boxxy/model';
import type { Position } from '@boxxy/model';
import { formatPosition } from './format-position.ts';

test.each<[string, Position, string]>([
  [
    'a phase',
    { kind: 'phase', phase: brandSchemas.phaseName.parse('build'), round: 1 },
    'build, round 1',
  ],
  ['an end', { kind: 'end', reason: 'reviewed' }, 'ended (reviewed)'],
  [
    'a hold',
    {
      kind: 'hold',
      reason: 'attempts used up',
      // oxlint-disable-next-line unicorn/no-thenable -- `then` names the phase that the hold resumes; the object is never awaited
      then: brandSchemas.phaseName.parse('build'),
      round: 2,
    },
    'hold (attempts used up), resumes at build, round 2',
  ],
])('#formatPosition writes %s as one line', (_title, position, line) => {
  expect(formatPosition(position)).toBe(line);
});
