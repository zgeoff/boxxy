import { expect, test } from 'bun:test';
import type { Input } from '@boxxy/kit';
import { waitFor } from '@zgeoff/testing';
import { createFakeClock, runClockUntil } from '@zgeoff/testing/clock';
import type { merge } from '../../merge.ts';
import { createFakeGithubPort } from '../../test-utils/create-fake-github-port.ts';
import type {
  FakeGithubPort,
  FakeGithubPortState,
} from '../../test-utils/create-fake-github-port.ts';
import { runMergeJob } from './run-merge-job.ts';
import type { MergeJobContext } from './run-merge-job.ts';

// the merge job may write to acme/widgets alone; `stop` aborts the attempt's signal, and the clock
// moves only when the test runs it
function setupTest() {
  const controller = new AbortController();

  const clock = createFakeClock({ startMs: 1_000_000 });

  return {
    clock,
    stop: () => {
      controller.abort();
    },
    createGithub: (state: FakeGithubPortState) => createFakeGithubPort(state),
    runMergeJob: (
      github: FakeGithubPort,
      input: Input<typeof merge>,
      context: Omit<MergeJobContext, 'signal'>,
    ) =>
      runMergeJob({ port: github.port, repos: ['acme/widgets'], clock }, input, {
        ...context,
        signal: controller.signal,
      }),

    // runs the clock until the job answers or throws
    runClockToEnd: async <T>(run: Promise<T>): Promise<T> => {
      let isSettled = false;

      const watched = (async () => {
        try {
          return await run;
        } finally {
          isSettled = true;
        }
      })();

      await runClockUntil(clock, () => isSettled, { maxMs: 60 * 60_000 });

      return watched;
    },
  };
}

test('it merges a clean green pull request at every head with the method, and reports it touched', async () => {
  const ctx = setupTest();

  const github = ctx.createGithub({
    pullRequests: {
      'acme/widgets#412': {
        kind: 'read',
        githubID: 7001,
        title: 'Add the widget polish',
        head: '9f2c1ab',
        state: 'open',
        mergeable: 'clean',
        checks: { build: 'success', lint: 'success' },
        baseRequired: ['lint'],
      },
    },
    refusal: null,
    tryWork: [],
  });

  const result = await ctx.runMergeJob(
    github,
    {
      pullRequest: { repo: 'acme/widgets', number: 412 },
      heads: ['9f2c1ab', '9f2c1ab'],
      checks: ['build'],
    },
    { settings: { method: 'squash' }, try: null, timeoutMinutes: 30 },
  );

  expect({ result, merges: github.merges }).toStrictEqual({
    result: {
      outcome: 'merged',
      value: { commit: 'squash-of-9f2c1ab' },
      touched: ['github:pull_request:7001'],
    },
    merges: [
      {
        ref: { repo: 'acme/widgets', number: 412 },
        head: '9f2c1ab',
        method: 'squash',
        title: 'Add the widget polish',
      },
    ],
  });
});

test('it answers stale and merges nothing when the head is not every head in heads', async () => {
  const ctx = setupTest();

  const github = ctx.createGithub({
    pullRequests: {
      'acme/widgets#412': {
        kind: 'read',
        githubID: 7001,
        title: 'Add the widget polish',
        head: '1e0d3f4',
        state: 'open',
        mergeable: 'clean',
        checks: { build: 'success' },
        baseRequired: [],
      },
    },
    refusal: null,
    tryWork: [],
  });

  const result = await ctx.runMergeJob(
    github,
    { pullRequest: { repo: 'acme/widgets', number: 412 }, heads: ['9f2c1ab'], checks: ['build'] },
    { settings: { method: 'merge' }, try: null, timeoutMinutes: 30 },
  );

  expect({ result, calls: github.calls }).toStrictEqual({
    result: {
      outcome: 'stale',
      value: { head: '1e0d3f4' },
      touched: ['github:pull_request:7001'],
    },
    calls: ['readPullRequest'],
  });
});

test('it answers repair and merges nothing when a required check of the base branch is red', async () => {
  const ctx = setupTest();

  const github = ctx.createGithub({
    pullRequests: {
      'acme/widgets#412': {
        kind: 'read',
        githubID: 7001,
        title: 'Add the widget polish',
        head: '9f2c1ab',
        state: 'open',
        mergeable: 'clean',
        checks: { build: 'success', lint: 'failure' },
        baseRequired: ['lint'],
      },
    },
    refusal: null,
    tryWork: [],
  });

  const result = await ctx.runMergeJob(
    github,
    { pullRequest: { repo: 'acme/widgets', number: 412 }, heads: ['9f2c1ab'], checks: ['build'] },
    { settings: { method: 'merge' }, try: null, timeoutMinutes: 30 },
  );

  expect({ result, calls: github.calls }).toStrictEqual({
    result: {
      outcome: 'repair',
      value: { cause: 'checks-red', failed: ['lint'] },
      touched: ['github:pull_request:7001'],
    },
    calls: ['readPullRequest'],
  });
});

test.each([30, null])(
  'it merges once a pending required check turns green during the wait, under a timeout of %p minutes',
  async (timeoutMinutes) => {
    const ctx = setupTest();

    const github = ctx.createGithub({
      pullRequests: {
        'acme/widgets#412': {
          kind: 'read',
          githubID: 7001,
          title: 'Add the widget polish',
          head: '9f2c1ab',
          state: 'open',
          mergeable: 'clean',
          checks: { build: 'pending' },
          baseRequired: [],
        },
      },
      laterReadings: {
        'acme/widgets#412': [
          {
            kind: 'read',
            githubID: 7001,
            title: 'Add the widget polish',
            head: '9f2c1ab',
            state: 'open',
            mergeable: 'clean',
            checks: {},
            baseRequired: [],
          },
          {
            kind: 'read',
            githubID: 7001,
            title: 'Add the widget polish',
            head: '9f2c1ab',
            state: 'open',
            mergeable: 'clean',
            checks: { build: 'success' },
            baseRequired: [],
          },
        ],
      },
      refusal: null,
      tryWork: [],
    });

    const result = await ctx.runClockToEnd(
      ctx.runMergeJob(
        github,
        {
          pullRequest: { repo: 'acme/widgets', number: 412 },
          heads: ['9f2c1ab'],
          checks: ['build'],
        },
        { settings: { method: 'merge' }, try: null, timeoutMinutes },
      ),
    );

    expect({ result, calls: github.calls, nowMs: ctx.clock.now() }).toStrictEqual({
      result: {
        outcome: 'merged',
        value: { commit: 'merge-of-9f2c1ab' },
        touched: ['github:pull_request:7001'],
      },
      calls: ['readPullRequest', 'readPullRequest', 'readPullRequest', 'merge'],
      nowMs: 1_060_000,
    });
  },
);

test('it answers stalled with the check still pending a minute before the timeout, and merges nothing', async () => {
  const ctx = setupTest();

  const github = ctx.createGithub({
    pullRequests: {
      'acme/widgets#412': {
        kind: 'read',
        githubID: 7001,
        title: 'Add the widget polish',
        head: '9f2c1ab',
        state: 'open',
        mergeable: 'clean',
        checks: { build: 'pending', lint: 'success' },
        baseRequired: ['lint'],
      },
    },
    refusal: null,
    tryWork: [],
  });

  const result = await ctx.runClockToEnd(
    ctx.runMergeJob(
      github,
      { pullRequest: { repo: 'acme/widgets', number: 412 }, heads: ['9f2c1ab'], checks: ['build'] },
      { settings: { method: 'merge' }, try: null, timeoutMinutes: 3 },
    ),
  );

  expect({ result, calls: github.calls, nowMs: ctx.clock.now() }).toStrictEqual({
    result: {
      outcome: 'stalled',
      value: { pending: ['build'] },
      touched: ['github:pull_request:7001'],
    },
    calls: [
      'readPullRequest',
      'readPullRequest',
      'readPullRequest',
      'readPullRequest',
      'readPullRequest',
    ],
    nowMs: 1_120_000,
  });
});

test('it starts a reading every 30 seconds from its start when each read takes 5 seconds', async () => {
  const ctx = setupTest();

  const github = ctx.createGithub({
    pullRequests: {
      'acme/widgets#412': {
        kind: 'read',
        githubID: 7001,
        title: 'Add the widget polish',
        head: '9f2c1ab',
        state: 'open',
        mergeable: 'clean',
        checks: { build: 'pending' },
        baseRequired: [],
      },
    },
    refusal: null,
    tryWork: [],
  });

  const readingStartsMs: number[] = [];

  const slow: FakeGithubPort = {
    ...github,
    port: {
      ...github.port,
      readPullRequest: async (ref, heads, checks) => {
        readingStartsMs.push(ctx.clock.now());

        await ctx.clock.sleep(5000);

        return github.port.readPullRequest(ref, heads, checks);
      },
    },
  };

  const result = await ctx.runClockToEnd(
    ctx.runMergeJob(
      slow,
      { pullRequest: { repo: 'acme/widgets', number: 412 }, heads: ['9f2c1ab'], checks: ['build'] },
      { settings: { method: 'merge' }, try: null, timeoutMinutes: 2 },
    ),
  );

  expect({ result, readingStartsMs }).toStrictEqual({
    result: {
      outcome: 'stalled',
      value: { pending: ['build'] },
      touched: ['github:pull_request:7001'],
    },
    readingStartsMs: [1_000_000, 1_030_000, 1_060_000],
  });
});

test('it answers stale at the first reading of a new head during the wait', async () => {
  const ctx = setupTest();

  const github = ctx.createGithub({
    pullRequests: {
      'acme/widgets#412': {
        kind: 'read',
        githubID: 7001,
        title: 'Add the widget polish',
        head: '9f2c1ab',
        state: 'open',
        mergeable: 'clean',
        checks: { build: 'pending' },
        baseRequired: [],
      },
    },
    laterReadings: {
      'acme/widgets#412': [
        {
          kind: 'read',
          githubID: 7001,
          title: 'Add the widget polish',
          head: '1e0d3f4',
          state: 'open',
          mergeable: 'clean',
          checks: { build: 'pending' },
          baseRequired: [],
        },
      ],
    },
    refusal: null,
    tryWork: [],
  });

  const result = await ctx.runClockToEnd(
    ctx.runMergeJob(
      github,
      { pullRequest: { repo: 'acme/widgets', number: 412 }, heads: ['9f2c1ab'], checks: ['build'] },
      { settings: { method: 'merge' }, try: null, timeoutMinutes: 30 },
    ),
  );

  expect({ result, calls: github.calls, nowMs: ctx.clock.now() }).toStrictEqual({
    result: {
      outcome: 'stale',
      value: { head: '1e0d3f4' },
      touched: ['github:pull_request:7001'],
    },
    calls: ['readPullRequest', 'readPullRequest'],
    nowMs: 1_030_000,
  });
});

test('it answers repair at the first reading of a red check during the wait', async () => {
  const ctx = setupTest();

  const github = ctx.createGithub({
    pullRequests: {
      'acme/widgets#412': {
        kind: 'read',
        githubID: 7001,
        title: 'Add the widget polish',
        head: '9f2c1ab',
        state: 'open',
        mergeable: 'clean',
        checks: { build: 'pending', lint: 'pending' },
        baseRequired: ['lint'],
      },
    },
    laterReadings: {
      'acme/widgets#412': [
        {
          kind: 'read',
          githubID: 7001,
          title: 'Add the widget polish',
          head: '9f2c1ab',
          state: 'open',
          mergeable: 'clean',
          checks: { build: 'failure', lint: 'pending' },
          baseRequired: ['lint'],
        },
      ],
    },
    refusal: null,
    tryWork: [],
  });

  const result = await ctx.runClockToEnd(
    ctx.runMergeJob(
      github,
      { pullRequest: { repo: 'acme/widgets', number: 412 }, heads: ['9f2c1ab'], checks: ['build'] },
      { settings: { method: 'merge' }, try: null, timeoutMinutes: 30 },
    ),
  );

  expect({ result, calls: github.calls, nowMs: ctx.clock.now() }).toStrictEqual({
    result: {
      outcome: 'repair',
      value: { cause: 'checks-red', failed: ['build'] },
      touched: ['github:pull_request:7001'],
    },
    calls: ['readPullRequest', 'readPullRequest'],
    nowMs: 1_030_000,
  });
});

test('it sends no merge when the attempt stops during the wait', async () => {
  const ctx = setupTest();

  const github = ctx.createGithub({
    pullRequests: {
      'acme/widgets#412': {
        kind: 'read',
        githubID: 7001,
        title: 'Add the widget polish',
        head: '9f2c1ab',
        state: 'open',
        mergeable: 'clean',
        checks: { build: 'pending' },
        baseRequired: [],
      },
    },
    laterReadings: {
      'acme/widgets#412': [
        {
          kind: 'read',
          githubID: 7001,
          title: 'Add the widget polish',
          head: '9f2c1ab',
          state: 'open',
          mergeable: 'clean',
          checks: { build: 'success' },
          baseRequired: [],
        },
      ],
    },
    refusal: null,
    tryWork: [],
  });

  const run = ctx.runMergeJob(
    github,
    { pullRequest: { repo: 'acme/widgets', number: 412 }, heads: ['9f2c1ab'], checks: ['build'] },
    { settings: { method: 'merge' }, try: null, timeoutMinutes: 30 },
  );

  await waitFor(() => {
    expect(ctx.clock.countPending()).toBe(1);
  });

  ctx.stop();

  await expect(run).toReject();

  expect(github.calls).toStrictEqual(['readPullRequest']);
});

test('it answers blocked on a try and calls GitHub for nothing', async () => {
  const ctx = setupTest();

  const github = ctx.createGithub({
    pullRequests: {
      'acme/widgets#412': {
        kind: 'read',
        githubID: 7001,
        title: 'Add the widget polish',
        head: '9f2c1ab',
        state: 'open',
        mergeable: 'clean',
        checks: {},
        baseRequired: [],
      },
    },
    refusal: null,
    tryWork: [],
  });

  const result = await ctx.runMergeJob(
    github,
    { pullRequest: { repo: 'acme/widgets', number: 412 }, heads: ['9f2c1ab'], checks: [] },
    { settings: { method: 'merge' }, try: { id: 'try_3' }, timeoutMinutes: 30 },
  );

  expect({ result, calls: github.calls }).toStrictEqual({
    result: { outcome: 'blocked', value: { reason: 'try' } },
    calls: [],
  });
});

test('it answers blocked for a repo outside its repos and calls GitHub for nothing', async () => {
  const ctx = setupTest();

  const github = ctx.createGithub({
    pullRequests: {
      'acme/gadgets#7': {
        kind: 'read',
        githubID: 7002,
        title: 'Tune the gadget',
        head: '9f2c1ab',
        state: 'open',
        mergeable: 'clean',
        checks: {},
        baseRequired: [],
      },
    },
    refusal: null,
    tryWork: [],
  });

  const result = await ctx.runMergeJob(
    github,
    { pullRequest: { repo: 'acme/gadgets', number: 7 }, heads: ['9f2c1ab'], checks: [] },
    { settings: { method: 'merge' }, try: null, timeoutMinutes: 30 },
  );

  expect({ result, calls: github.calls }).toStrictEqual({
    result: {
      outcome: 'blocked',
      value: { reason: 'the merge job may not write to the repo acme/gadgets' },
    },
    calls: [],
  });
});

test('it answers refused with the reason GitHub gives for refusing a clean green head', async () => {
  const ctx = setupTest();

  const github = ctx.createGithub({
    pullRequests: {
      'acme/widgets#412': {
        kind: 'read',
        githubID: 7001,
        title: 'Add the widget polish',
        head: '9f2c1ab',
        state: 'open',
        mergeable: 'clean',
        checks: {},
        baseRequired: [],
      },
    },
    refusal: 'Pull Request is not mergeable',
    tryWork: [],
  });

  const result = await ctx.runMergeJob(
    github,
    { pullRequest: { repo: 'acme/widgets', number: 412 }, heads: ['9f2c1ab'], checks: [] },
    { settings: { method: 'rebase' }, try: null, timeoutMinutes: 30 },
  );

  expect(result).toStrictEqual({
    outcome: 'refused',
    value: { reason: 'Pull Request is not mergeable' },
    touched: ['github:pull_request:7001'],
  });
});

test('it answers repair for a refused merge whose head GitHub then reads as a conflict', async () => {
  const ctx = setupTest();

  const github = ctx.createGithub({
    pullRequests: {
      'acme/widgets#412': {
        kind: 'read',
        githubID: 7001,
        title: 'Add the widget polish',
        head: '9f2c1ab',
        state: 'open',
        mergeable: 'unknown',
        checks: {},
        baseRequired: [],
      },
    },
    readingsAfterMerge: {
      'acme/widgets#412': {
        kind: 'read',
        githubID: 7001,
        title: 'Add the widget polish',
        head: '9f2c1ab',
        state: 'open',
        mergeable: 'conflict',
        checks: {},
        baseRequired: [],
      },
    },
    refusal: 'Pull Request is not mergeable',
    tryWork: [],
  });

  const result = await ctx.runMergeJob(
    github,
    { pullRequest: { repo: 'acme/widgets', number: 412 }, heads: ['9f2c1ab'], checks: [] },
    { settings: { method: 'merge' }, try: null, timeoutMinutes: 30 },
  );

  expect({ result, calls: github.calls }).toStrictEqual({
    result: {
      outcome: 'repair',
      value: { cause: 'conflict', failed: [] },
      touched: ['github:pull_request:7001'],
    },
    calls: ['readPullRequest', 'merge', 'readPullRequest'],
  });
});

test('it answers merged with no second merge for a pull request already merged at the head', async () => {
  const ctx = setupTest();

  const github = ctx.createGithub({
    pullRequests: {
      'acme/widgets#412': {
        kind: 'read',
        githubID: 7001,
        title: 'Add the widget polish',
        head: '9f2c1ab',
        state: 'merged',
        mergeCommit: 'c0ffee1',
      },
    },
    refusal: null,
    tryWork: [],
  });

  const result = await ctx.runMergeJob(
    github,
    { pullRequest: { repo: 'acme/widgets', number: 412 }, heads: ['9f2c1ab'], checks: [] },
    { settings: { method: 'merge' }, try: null, timeoutMinutes: 30 },
  );

  expect({ result, calls: github.calls }).toStrictEqual({
    result: {
      outcome: 'merged',
      value: { commit: 'c0ffee1' },
      touched: ['github:pull_request:7001'],
    },
    calls: ['readPullRequest'],
  });
});

test('it sends no merge when the attempt stops while its read is pending', async () => {
  const ctx = setupTest();

  const github = ctx.createGithub({
    pullRequests: {
      'acme/widgets#412': {
        kind: 'read',
        githubID: 7001,
        title: 'Add the widget polish',
        head: '9f2c1ab',
        state: 'open',
        mergeable: 'clean',
        checks: { build: 'success' },
        baseRequired: [],
      },
    },
    refusal: null,
    tryWork: [],
  });

  const stopping: FakeGithubPort = {
    ...github,
    port: {
      ...github.port,
      readPullRequest: async (ref, heads, checks) => {
        const reading = await github.port.readPullRequest(ref, heads, checks);

        ctx.stop();

        return reading;
      },
    },
  };

  const run = ctx.runMergeJob(
    stopping,
    { pullRequest: { repo: 'acme/widgets', number: 412 }, heads: ['9f2c1ab'], checks: ['build'] },
    { settings: { method: 'squash' }, try: null, timeoutMinutes: 30 },
  );

  await expect(run).toReject();

  expect(github.calls).toStrictEqual(['readPullRequest']);
});

test('it answers merged when another merge lands between its read and its merge', async () => {
  const ctx = setupTest();

  const github = ctx.createGithub({
    pullRequests: {
      'acme/widgets#412': {
        kind: 'read',
        githubID: 7001,
        title: 'Add the widget polish',
        head: '9f2c1ab',
        state: 'open',
        mergeable: 'clean',
        checks: {},
        baseRequired: [],
      },
    },
    readingsAfterMerge: {
      'acme/widgets#412': {
        kind: 'read',
        githubID: 7001,
        title: 'Add the widget polish',
        head: '9f2c1ab',
        state: 'merged',
        mergeCommit: 'c0ffee1',
      },
    },
    refusal: 'Pull Request is not mergeable',
    tryWork: [],
  });

  const result = await ctx.runMergeJob(
    github,
    { pullRequest: { repo: 'acme/widgets', number: 412 }, heads: ['9f2c1ab'], checks: [] },
    { settings: { method: 'merge' }, try: null, timeoutMinutes: 30 },
  );

  expect(result).toStrictEqual({
    outcome: 'merged',
    value: { commit: 'c0ffee1' },
    touched: ['github:pull_request:7001'],
  });
});
