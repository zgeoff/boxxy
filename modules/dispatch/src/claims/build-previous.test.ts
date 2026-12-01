import { expect, test } from 'bun:test';
import { brandSchemas, toJSONValue } from '@boxxy/model';
import { buildMockAttemptTranscriptRow } from '@boxxy/model/test-utils/build-mock-attempt-transcript-row';
import { buildMockV1AttemptRow } from '@boxxy/model/test-utils/build-mock-v1-attempt-row';
import { buildMockV1PullRequestRow } from '@boxxy/model/test-utils/build-mock-v1-pull-request-row';
import { buildPrevious } from './build-previous.ts';
import type { PreviousParts } from './build-previous.ts';

function setupTest() {
  const attempt = brandSchemas.attemptId.parse('0192f0c4-7b1e-7a10-9d55-3f2a1c0e9b70');
  const head = brandSchemas.commitSha.parse('b'.repeat(40));
  const older = brandSchemas.commitSha.parse('a'.repeat(40));

  const failedBuild = buildMockV1AttemptRow({
    id: attempt,
    number: 2,
    state: 'failed',
    failure: 'stalled',
    exitDetail: 'no hook event for 45 minutes',
    claimedAt: brandSchemas.instant.parse(1000),
    startedAt: brandSchemas.instant.parse(61_000),
    endedAt: brandSchemas.instant.parse(2_461_000),
  });

  const pullRequest = buildMockV1PullRequestRow({
    repo: brandSchemas.repoName.parse('example/app'),
    number: 7,
    state: 'open',
  });

  const note = (text: string) => ({ attempt, seq: 1, at: brandSchemas.instant.parse(5000), text });

  // the commits numbered 1 to 280, oldest first, each SHA its number in hex
  const steps = Array.from({ length: 280 }, (_unused, index) => ({
    sha: brandSchemas.commitSha.parse((index + 1).toString(16).padStart(40, '0')),
    message: `Step ${index + 1}`,
  }));

  const parts = {
    stalled: {
      attempt: failedBuild,
      transcript: null,
      notes: [note('Wrote the switch; next, tests.')],
      pullRequest,
      reading: {
        kind: 'pull-request',
        state: 'open',
        head,
        commits: [
          { sha: older, message: 'Add the theme switch\n\nThe body.' },
          { sha: head, message: 'Follow the system theme' },
        ],
      },
    },
    blocked: {
      attempt: {
        ...failedBuild,
        failure: 'blocked',
        outcome: brandSchemas.outcomeName.parse('blocked'),
        closeOut: {
          result: { kind: 'blocked', reason: 'Which theme API, the media query or the setting?' },
          criteria: [],
          openItems: [],
          friction: [
            { target: { kind: 'skill', name: 'testing' }, change: 'Name the fake for themes.' },
          ],
          frictionDropped: 0,
        },
      },
      transcript: buildMockAttemptTranscriptRow({ attempt, state: 'saved' }),
      notes: [note('Wrote the switch.')],
      pullRequest: null,
      reading: { kind: 'none' },
    },
    failedRead: {
      attempt: { ...failedBuild, startedAt: null, endedAt: brandSchemas.instant.parse(61_000) },
      transcript: buildMockAttemptTranscriptRow({ attempt, state: 'missing' }),
      notes: [],
      pullRequest,
      reading: { kind: 'failed', reason: 'GitHub answered 503' },
    },
    nothing: {
      attempt: { ...failedBuild, endedAt: null },
      transcript: null,
      notes: [],
      pullRequest: null,
      reading: { kind: 'none' },
    },
    longPullRequest: {
      attempt: failedBuild,
      transcript: null,
      notes: [],
      pullRequest,
      reading: {
        kind: 'pull-request',
        state: 'open',
        head: steps[34]?.sha ?? head,
        commits: steps.slice(0, 35),
      },
    },

    // GitHub lists at most 250 commits of a pull request, oldest first, so the list stops short of
    // the head of a pull request with 280
    truncatedRead: {
      attempt: failedBuild,
      transcript: null,
      notes: [],
      pullRequest,
      reading: {
        kind: 'pull-request',
        state: 'open',
        head: steps[279]?.sha ?? head,
        commits: steps.slice(0, 250),
      },
    },
  } satisfies Record<string, PreviousParts>;

  return { parts };
}

test.each([
  [
    'a stalled attempt with notes, a pull request and its commits, newest first',
    'stalled',
    {
      attempt: '0192f0c4-7b1e-7a10-9d55-3f2a1c0e9b70',
      number: 2,
      failure: 'stalled',
      exitDetail: 'no hook event for 45 minutes',
      ranMs: 2_400_000,
      pullRequest: {
        url: 'https://github.com/example/app/pull/7',
        number: 7,
        state: 'open',
        head: 'b'.repeat(40),
      },
      commits: [
        { sha: 'b'.repeat(40), subject: 'Follow the system theme' },
        { sha: 'a'.repeat(40), subject: 'Add the theme switch' },
      ],
      commitsError: null,
      closeOut: null,
      notes: [{ at: 5000, text: 'Wrote the switch; next, tests.' }],
      transcript: {
        state: 'not-saved',
        command: 'boxxy attempt transcript 0192f0c4-7b1e-7a10-9d55-3f2a1c0e9b70',
      },
    },
  ],
  [
    'a blocked close-out with no pull request, which leaves the notes and the commits out',
    'blocked',
    {
      attempt: '0192f0c4-7b1e-7a10-9d55-3f2a1c0e9b70',
      number: 2,
      failure: 'blocked',
      exitDetail: 'no hook event for 45 minutes',
      ranMs: 2_400_000,
      pullRequest: null,
      commits: null,
      commitsError: null,
      closeOut: {
        outcome: 'blocked',
        reason: 'Which theme API, the media query or the setting?',
        friction: [
          { target: { kind: 'skill', name: 'testing' }, change: 'Name the fake for themes.' },
        ],
      },
      notes: [],
      transcript: {
        state: 'saved',
        command: 'boxxy attempt transcript 0192f0c4-7b1e-7a10-9d55-3f2a1c0e9b70',
      },
    },
  ],
  [
    'a forge read that failed, with the stored state of the pull request and no head',
    'failedRead',
    {
      attempt: '0192f0c4-7b1e-7a10-9d55-3f2a1c0e9b70',
      number: 2,
      failure: 'stalled',
      exitDetail: 'no hook event for 45 minutes',
      ranMs: 60_000,
      pullRequest: {
        url: 'https://github.com/example/app/pull/7',
        number: 7,
        state: 'open',
        head: null,
      },
      commits: null,
      commitsError: 'GitHub answered 503',
      closeOut: null,
      notes: [],
      transcript: {
        state: 'missing',
        command: 'boxxy attempt transcript 0192f0c4-7b1e-7a10-9d55-3f2a1c0e9b70',
      },
    },
  ],
  [
    'an attempt with no pull request and no end',
    'nothing',
    {
      attempt: '0192f0c4-7b1e-7a10-9d55-3f2a1c0e9b70',
      number: 2,
      failure: 'stalled',
      exitDetail: 'no hook event for 45 minutes',
      ranMs: null,
      pullRequest: null,
      commits: null,
      commitsError: null,
      closeOut: null,
      notes: [],
      transcript: {
        state: 'not-saved',
        command: 'boxxy attempt transcript 0192f0c4-7b1e-7a10-9d55-3f2a1c0e9b70',
      },
    },
  ],
  [
    'a forge read whose commits stop short of the head, with the head and no commits',
    'truncatedRead',
    {
      attempt: '0192f0c4-7b1e-7a10-9d55-3f2a1c0e9b70',
      number: 2,
      failure: 'stalled',
      exitDetail: 'no hook event for 45 minutes',
      ranMs: 2_400_000,
      pullRequest: {
        url: 'https://github.com/example/app/pull/7',
        number: 7,
        state: 'open',
        head: '0000000000000000000000000000000000000118',
      },
      commits: null,
      commitsError:
        'the commit list from the forge does not end at the head of the pull request, so its newest commits are unknown',
      closeOut: null,
      notes: [],
      transcript: {
        state: 'not-saved',
        command: 'boxxy attempt transcript 0192f0c4-7b1e-7a10-9d55-3f2a1c0e9b70',
      },
    },
  ],
] as const)('it builds the previous attempt for %s', (_title, key, expected) => {
  const ctx = setupTest();

  expect(toJSONValue(buildPrevious(ctx.parts[key]))).toStrictEqual(expected);
});

test('it keeps the newest 30 commits of a longer pull request', () => {
  const ctx = setupTest();
  const previous = buildPrevious(ctx.parts.longPullRequest);

  expect([previous.commits?.length, previous.commits?.at(0)?.subject]).toStrictEqual([
    30,
    'Step 35',
  ]);
});
