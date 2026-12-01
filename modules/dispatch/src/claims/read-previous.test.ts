import { expect, test } from 'bun:test';
import type { AttemptRow, ItemDetailRows, ItemId } from '@boxxy/model';
import { brandSchemas } from '@boxxy/model';
import { buildMockItemDetailRows } from '@boxxy/model/test-utils/build-mock-item-detail-rows';
import { buildMockV1AttemptRow } from '@boxxy/model/test-utils/build-mock-v1-attempt-row';
import { buildMockV1PullRequestRow } from '@boxxy/model/test-utils/build-mock-v1-pull-request-row';
import invariant from 'tiny-invariant';
import { writeAttemptNote } from '../attempts/write-attempt-note.ts';
import { linkPullRequest } from '../pull-requests/link-pull-request.ts';
import { buildMockLeverChange } from '../test-utils/build-mock-lever-change.ts';
import { claimNextPick } from '../test-utils/claim-next-pick.ts';
import { createFakeForge } from '../test-utils/create-fake-forge.ts';
import { createTestDispatch } from '../test-utils/create-test-dispatch.ts';
import { readPrevious } from './read-previous.ts';

async function setupTest() {
  const dispatch = await createTestDispatch();

  const forge = createFakeForge();
  const repo = brandSchemas.repoName.parse('example/app');
  const older = brandSchemas.commitSha.parse('a'.repeat(40));
  const head = brandSchemas.commitSha.parse('b'.repeat(40));
  const buildPhase = brandSchemas.phaseName.parse('build');

  return {
    ...dispatch,
    forge,
    head,
    older,

    // a build close-out that asks the owner a question
    blockedBody: {
      result: { kind: 'blocked', reason: 'Which theme API, the media query or the setting?' },
      criteria: [],
      openItems: [],
      friction: [
        { target: { kind: 'skill', name: 'testing' }, change: 'Name the fake for themes.' },
      ],
      frictionDropped: 0,
    },
    claimBuild: async () => {
      const item = await dispatch.seedItem({ phase: buildPhase });
      const claim = await dispatch.claim();

      invariant(claim?.attempt.item === item, 'the claim picks the seeded build');

      return dispatch.readAttempt(claim.attempt.id);
    },
    note: (attempt: AttemptRow, text: string) =>
      writeAttemptNote({
        store: dispatch.store,
        call: dispatch.buildCallRef(attempt),
        text,
        now: dispatch.clock.now(),
      }),

    // the build's session goes quiet after its turn ends, and the runner fails it as stalled
    stall: async (attempt: AttemptRow) => {
      dispatch.worker.setSession(attempt.id, {
        state: 'running',
        attention: 'turn-ended',
        lastActivityAt: dispatch.clock.now(),
        agentSession: brandSchemas.agentSessionId.parse('agent-session-1'),
      });

      await dispatch.tick();

      dispatch.clock.advance(45 * 60_000);

      await dispatch.tick();
      await dispatch.tick();
      await dispatch.tick();
    },

    // the build's session links an open pull request with two commits
    linkPullRequest: async (attempt: AttemptRow) => {
      forge.seed({
        ref: { repo, number: 7 },
        githubId: 9_000_007,
        reading: {
          state: 'open',
          mergedAt: null,
          mergeCommit: null,
          commits: [
            { sha: older, message: 'Add the theme switch\n\nThe body.' },
            { sha: head, message: 'Follow the system theme' },
          ],
        },
      });

      const linked = await linkPullRequest({
        store: dispatch.store,
        forge,
        rules: dispatch.rules(),
        call: dispatch.buildCallRef(attempt),
        url: `https://github.com/${repo}/pull/7`,
        now: dispatch.clock.now(),
        newId: dispatch.newId,
      });

      invariant(linked.kind === 'linked', 'the pull request links');
    },
    retryBuild: (item: ItemId) =>
      dispatch.store.exclusive((tx) =>
        tx.applyChange(
          buildMockLeverChange({
            seq: 2,
            kind: 'item.retry',
            item,
            until: null,
            expiresAt: null,
            reason: null,
            phase: buildPhase,
            head: null,
            actor: 'boxxy:owner:local',
            at: dispatch.clock.now(),
          }),
        ),
      ),
    claimWithForge: () =>
      claimNextPick({
        store: dispatch.store,
        runner: dispatch.runner,
        rules: dispatch.rules(),
        now: dispatch.clock.now(),
        newId: dispatch.newId,
        backoff: dispatch.backoff,
        spawn: dispatch.spawn,
        forge,
      }),
    readPreviousOf: (detail: ItemDetailRows) =>
      dispatch.store.exclusive((tx) =>
        readPrevious({ tx, forge: null, detail, phase: buildPhase }),
      ),
    readPrevious: (attempt: AttemptRow) => {
      invariant(
        typeof attempt.input === 'object' && attempt.input !== null && 'previous' in attempt.input,
        'the input holds previous',
      );

      return attempt.input['previous'];
    },
  };
}

test('it fills previous with the notes of a stalled build, at the claim of its retry', async () => {
  const ctx = await setupTest();
  const first = await ctx.claimBuild();

  await ctx.note(first, 'Wrote the switch; next, the tests.');
  await ctx.stall(first);

  const claim = await ctx.claimWithForge();

  invariant(claim?.kind === 'start', 'the retry claims');

  expect(ctx.readPrevious(claim.attempt)).toMatchObject({
    attempt: first.id,
    number: 1,
    failure: 'stalled',
    pullRequest: null,
    commits: null,
    commitsError: null,
    closeOut: null,
    notes: [{ text: 'Wrote the switch; next, the tests.' }],
    transcript: { state: 'not-saved', command: `boxxy attempt transcript ${first.id}` },
  });

  expect(claim.spawn.prompt).toContain('Attempt 1 failed: stalled');
});

test('it leaves previous null on the first attempt of a phase', async () => {
  const ctx = await setupTest();
  const first = await ctx.claimBuild();

  expect(ctx.readPrevious(first)).toBeNull();
});

test('it leaves previous null on a build after a build that succeeded', async () => {
  const ctx = await setupTest();
  const rework = await ctx.seedRework({});

  expect(ctx.readPrevious(rework.claimed)).toBeNull();
});

test('it fills previous with the close-out of a blocked build and the commits of its pull request, newest first', async () => {
  const ctx = await setupTest();
  const first = await ctx.claimBuild();

  await ctx.linkPullRequest(first);
  await ctx.note(first, 'Asked about the theme API.');
  await ctx.closeAndSettle(first, ctx.blockedBody);
  await ctx.retryBuild(first.item);

  const claim = await ctx.claimWithForge();

  invariant(claim?.kind === 'start', 'the retry claims');

  expect(ctx.readPrevious(claim.attempt)).toMatchObject({
    failure: 'blocked',
    pullRequest: {
      url: 'https://github.com/example/app/pull/7',
      number: 7,
      state: 'open',
      head: ctx.head,
    },
    commits: [
      { sha: ctx.head, subject: 'Follow the system theme' },
      { sha: ctx.older, subject: 'Add the theme switch' },
    ],
    commitsError: null,
    closeOut: {
      outcome: 'blocked',
      reason: 'Which theme API, the media query or the setting?',
      friction: ctx.blockedBody.friction,
    },
    notes: [],
  });
});

test('it claims with no commits and the reason when the forge read fails', async () => {
  const ctx = await setupTest();
  const first = await ctx.claimBuild();

  await ctx.linkPullRequest(first);
  await ctx.closeAndSettle(first, ctx.blockedBody);
  await ctx.retryBuild(first.item);

  ctx.forge.setDown(true);

  const claim = await ctx.claimWithForge();

  invariant(claim?.kind === 'start', 'the retry claims');

  expect(ctx.readPrevious(claim.attempt)).toMatchObject({
    pullRequest: { number: 7, state: 'open', head: null },
    commits: null,
    commitsError: 'the fake forge is down',
  });
});

test('it gives the pull request that the failed build linked, over an older one of a succeeded build', async () => {
  const ctx = await setupTest();

  const repo = brandSchemas.repoName.parse('example/app');
  const succeeded = buildMockV1AttemptRow({ number: 1, state: 'succeeded' });

  const failed = buildMockV1AttemptRow({
    item: succeeded.item,
    number: 2,
    state: 'failed',
    failure: 'stalled',
  });

  const detail = buildMockItemDetailRows({
    attempts: [succeeded, failed],
    pullRequests: [
      buildMockV1PullRequestRow({ repo, number: 7, attempt: succeeded.id }),
      buildMockV1PullRequestRow({ repo, number: 8, attempt: failed.id }),
    ],
  });

  const previous = await ctx.readPreviousOf(detail);

  expect(previous?.pullRequest).toStrictEqual({
    url: 'https://github.com/example/app/pull/8',
    number: 8,
    state: 'open',
    head: null,
  });
});
