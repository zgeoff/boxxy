import { expect, test } from 'bun:test';
import { brandSchemas } from '@boxxy/model';
import { buildMockV1AttemptRow } from '@boxxy/model/test-utils/build-mock-v1-attempt-row';
import { pickPreviousAttempt } from './pick-previous-attempt.ts';

// each row of a history holds the phase, the state and the number of the attempt
test.each([
  ['a first attempt', [], null],
  ['a failed latest attempt of the phase', [['build', 'failed', 1]], 1],
  [
    'a failed latest attempt after a succeeded one',
    [
      ['build', 'succeeded', 1],
      ['build', 'failed', 2],
    ],
    2,
  ],
  [
    'a succeeded attempt after a failed one',
    [
      ['build', 'failed', 1],
      ['build', 'succeeded', 2],
    ],
    null,
  ],
  [
    'a failed attempt of another phase only',
    [
      ['build', 'succeeded', 1],
      ['review', 'failed', 1],
    ],
    null,
  ],
  [
    'a failed attempt of the phase before an attempt of another phase',
    [
      ['build', 'failed', 1],
      ['review', 'succeeded', 1],
    ],
    1,
  ],
  [
    'a live attempt of the phase after a failed one',
    [
      ['build', 'failed', 1],
      ['build', 'running', 2],
    ],
    1,
  ],
] as const)('it picks for %s the attempt number %p', (_title, rows, expected) => {
  const history = rows.map(([phase, state, number]) =>
    buildMockV1AttemptRow({ phase: brandSchemas.phaseName.parse(phase), state, number }),
  );

  const picked = pickPreviousAttempt(history, brandSchemas.phaseName.parse('build'));

  expect(picked?.number ?? null).toBe(expected);
});
