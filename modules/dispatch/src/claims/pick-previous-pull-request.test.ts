import { expect, test } from 'bun:test';
import { brandSchemas } from '@boxxy/model';
import { buildMockV1AttemptRow } from '@boxxy/model/test-utils/build-mock-v1-attempt-row';
import { buildMockV1PullRequestRow } from '@boxxy/model/test-utils/build-mock-v1-pull-request-row';
import invariant from 'tiny-invariant';
import { pickPreviousPullRequest } from './pick-previous-pull-request.ts';

// each attempt row holds the phase and the state of the attempt; each pull request row holds the
// index of the attempt that linked it and its number; the last attempt is the failed one
test.each([
  ['no pull request', [['build', 'failed']], [], null],
  [
    'the failed build linked one after a succeeded build linked another',
    [
      ['build', 'succeeded'],
      ['build', 'failed'],
    ],
    [
      [0, 7],
      [1, 8],
    ],
    8,
  ],
  [
    'the failed build linked none after two builds did',
    [
      ['build', 'failed'],
      ['build', 'succeeded'],
      ['build', 'failed'],
    ],
    [
      [1, 9],
      [0, 12],
    ],
    9,
  ],
  [
    'the failed review linked none after a build did',
    [
      ['build', 'succeeded'],
      ['review', 'failed'],
    ],
    [[0, 4]],
    4,
  ],
] as const)('it picks for %s the pull request %p', (_title, attemptRows, linkRows, expected) => {
  const attempts = attemptRows.map(([phase, state], index) =>
    buildMockV1AttemptRow({
      phase: brandSchemas.phaseName.parse(phase),
      state,
      number: index + 1,
    }),
  );

  const pullRequests = linkRows.map(([index, number]) => {
    const linker = attempts[index];

    invariant(linker !== undefined, 'each pull request row names an attempt row');

    return buildMockV1PullRequestRow({
      repo: brandSchemas.repoName.parse('example/app'),
      number,
      attempt: linker.id,
    });
  });

  const failed = attempts.at(-1);

  invariant(failed !== undefined, 'each case holds the failed attempt');

  const picked = pickPreviousPullRequest(failed, attempts, pullRequests);

  expect(picked?.number ?? null).toBe(expected);
});
