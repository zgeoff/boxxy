import { expect, test } from 'bun:test';
import { brandSchemas } from '@boxxy/model';
import { renderPrevious } from './render-previous.ts';
import type { Previous } from './types.ts';

function setupTest() {
  const attempt = brandSchemas.attemptId.parse('0192f0c4-7b1e-7a10-9d55-3f2a1c0e9b70');
  const head = brandSchemas.commitSha.parse('b'.repeat(40));
  const older = brandSchemas.commitSha.parse('a'.repeat(40));

  const stalled: Previous = {
    attempt,
    number: 2,
    failure: 'stalled',
    exitDetail: 'no hook event for 45 minutes',
    ranMs: 2_400_000,
    pullRequest: { url: 'https://github.com/example/app/pull/7', number: 7, state: 'open', head },
    commits: [
      { sha: head, subject: 'Follow the system theme' },
      { sha: older, subject: 'Add the theme switch' },
    ],
    commitsError: null,
    closeOut: null,
    notes: [{ at: brandSchemas.instant.parse(1_767_225_600_000), text: 'Wrote the switch.' }],
    transcript: { state: 'saved', command: 'boxxy attempt transcript 0192f0c4' },
  };

  const blocked: Previous = {
    ...stalled,
    failure: 'blocked',
    exitDetail: null,
    ranMs: 30_000,
    pullRequest: null,
    commits: null,
    closeOut: {
      outcome: 'blocked',
      reason: 'Which theme API?',
      friction: [{ target: { kind: 'skill', name: 'testing' }, change: 'Name the fake.' }],
    },
    notes: [],
  };

  const failedRead: Previous = {
    ...stalled,
    failure: null,
    exitDetail: null,
    ranMs: null,
    pullRequest: {
      url: 'https://github.com/example/app/pull/7',
      number: 7,
      state: 'open',
      head: null,
    },
    commits: null,
    commitsError: 'GitHub answered 503',
    notes: [],
    transcript: { state: 'not-saved', command: 'boxxy attempt transcript 0192f0c4' },
  };

  return { previous: { none: null, stalled, blocked, failedRead } };
}

test.each([
  ['no previous attempt', 'none', ''],
  [
    'a stalled attempt with a pull request, its commits and notes',
    'stalled',
    [
      'Attempt 2 failed: stalled, after 40 minutes. atc said: no hook event for 45 minutes.',
      `Pull request: #7, open, head ${'b'.repeat(40)}, https://github.com/example/app/pull/7`,
      `Commits, newest first:\n- ${'b'.repeat(40)} Follow the system theme\n- ${'a'.repeat(40)} Add the theme switch`,
      'Progress notes:\n- 2026-01-01: Wrote the switch.',
      'Transcript: saved. Read it with `boxxy attempt transcript 0192f0c4`.',
    ].join('\n\n'),
  ],
  [
    'a blocked close-out with no pull request, which has no commits line',
    'blocked',
    [
      'Attempt 2 failed: blocked, after 1 minute.',
      'Pull request: none',
      'Close-out: blocked. Which theme API?\n\nFriction:\n- skill testing: Name the fake.',
      'Transcript: saved. Read it with `boxxy attempt transcript 0192f0c4`.',
    ].join('\n\n'),
  ],
  [
    'a failed forge read, with no end and no saved transcript',
    'failedRead',
    [
      'Attempt 2 failed.',
      'Pull request: #7, open, https://github.com/example/app/pull/7',
      'Commits: unknown, because GitHub answered 503',
      'Transcript: not saved yet. Read it with `boxxy attempt transcript 0192f0c4`.',
    ].join('\n\n'),
  ],
] as const)('it renders %s', (_title, key, expected) => {
  const ctx = setupTest();

  expect(renderPrevious(ctx.previous[key])).toBe(expected);
});
