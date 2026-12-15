import { expect, onTestFinished, spyOn, test } from 'bun:test';
import { generateKeyPairSync } from 'node:crypto';
import { createFakeClock } from '@zgeoff/testing/clock';
import { HttpResponse, http } from 'msw';
import invariant from 'tiny-invariant';
import { z } from 'zod';
import { createFakeGithub } from '../test-utils/create-fake-github.ts';
import type { FakeGithubState } from '../test-utils/create-fake-github.ts';
import { mockNetwork } from '../test-utils/mock-network.ts';
import { githubLimits } from './github-port/constants.ts';
import { github } from './github.ts';

// An App key made for the test, so no key sits in the repo and the JWT is really signed.
function setupTest() {
  const keys = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });

  // the `iat` and `exp` of each App JWT the plug-in sent, which an installation token never has
  const jwtTimes: { iat: number; exp: number; iss: string }[] = [];
  const clock = createFakeClock({ startMs: 1_700_000_000_000 });

  const plugin = github(
    {
      app: { id: 1234, privateKey: keys.privateKey },
      repos: ['acme/widgets'],
      fetch: globalThis.fetch,
    },
    { clock },
  );

  const mergeJob = plugin.functions['merge-job'];

  invariant(mergeJob !== undefined, 'the plug-in hosts merge-job');

  // the second line of the key's PEM, which any copy of the key holds
  const [, keyLine] = keys.privateKey.split('\n');

  invariant(keyLine !== undefined, 'the PEM has a body');

  return {
    keyLine,
    plugin,
    readJwtTimes: () => jwtTimes,
    toOpenPullRequest: (head: string) => ({
      repo: 'acme/widgets',
      number: 412,
      id: 7001,
      title: 'Add the widget polish',
      state: 'open' as const,
      head,
      branch: 'polish',
      base: 'main',
      labels: [],
      mergeable: true,
      mergeCommit: null,
    }),
    startGithub: (state: Omit<FakeGithubState, 'publicKey'>) => {
      const fake = createFakeGithub({ ...state, publicKey: keys.publicKey });

      mockNetwork.use(...fake.handlers);

      // first in line, and it answers nothing, so the fake still does
      mockNetwork.use(
        http.all('*', (info) => {
          const [, payload] = (info.request.headers.get('authorization') ?? '').split('.');

          if (payload !== undefined) {
            const decoded = Buffer.from(payload, 'base64url').toString();
            const times = z.object({ iat: z.number(), exp: z.number(), iss: z.string() });

            jwtTimes.push(times.parse(JSON.parse(decoded)));
          }
        }),
      );

      return fake;
    },
    runMergeJob: (input: unknown) =>
      mergeJob.run(input, {
        settings: { method: 'squash' },
        signal: new AbortController().signal,
        attemptId: 'at_1',

        // a minute's timeout leaves no time to wait for a check
        timeoutMinutes: 1,
        try: null,
      }),
  };
}

test('it declares the merge step and its function, and hosts the function', () => {
  const ctx = setupTest();

  expect({
    name: ctx.plugin.plugin.name,
    steps: ctx.plugin.plugin.steps?.map((step) => step.name),
    functions: ctx.plugin.plugin.functions?.map((handle) => handle.name),
    hosted: Object.keys(ctx.plugin.functions),
    hosts: ctx.plugin.hosts,
  }).toStrictEqual({
    name: 'github',
    steps: ['merge'],
    functions: ['merge-job'],
    hosted: ['merge-job'],
    hosts: {},
  });
});

test('it merges as the App at the head and reports the pull request by its GitHub id', async () => {
  const ctx = setupTest();

  const fake = ctx.startGithub({
    installations: { 'acme/widgets': 55 },
    pullRequests: [
      {
        repo: 'acme/widgets',
        number: 412,
        id: 7001,
        title: 'Add the widget polish',
        state: 'open',
        head: '9f2c1ab',
        branch: 'polish',
        base: 'main',
        labels: [],
        mergeable: true,
        mergeCommit: null,
      },
    ],
    checkRuns: [
      {
        repo: 'acme/widgets',
        head: '9f2c1ab',
        id: 1,
        name: 'build',
        status: 'completed',
        conclusion: 'success',
      },
    ],
    statuses: [{ repo: 'acme/widgets', head: '9f2c1ab', context: 'lint', state: 'success' }],
    branches: [
      { repo: 'acme/widgets', name: 'main', ruleChecks: ['build'], classicChecks: ['lint'] },
    ],
    mintStatus: 201,
    mergeRefusal: null,
    deletedBranches: [],
  });

  const result = await ctx.runMergeJob({
    pullRequest: { repo: 'acme/widgets', number: 412 },
    heads: ['9f2c1ab'],
    checks: [],
  });

  expect({ result, merges: fake.requests.filter((line) => line.startsWith('PUT')) }).toStrictEqual({
    result: {
      outcome: 'merged',
      value: { commit: 'squash-of-9f2c1ab' },
      touched: ['github:pull_request:7001'],
    },
    merges: ['PUT /repos/acme/widgets/pulls/412/merge'],
  });
});

test('it answers stalled under a one-minute timeout when a check the base branch requires has no run', async () => {
  const ctx = setupTest();

  ctx.startGithub({
    installations: { 'acme/widgets': 55 },
    pullRequests: [
      {
        repo: 'acme/widgets',
        number: 412,
        id: 7001,
        title: 'Add the widget polish',
        state: 'open',
        head: '9f2c1ab',
        branch: 'polish',
        base: 'main',
        labels: [],
        mergeable: true,
        mergeCommit: null,
      },
    ],
    checkRuns: [],
    statuses: [],
    branches: [{ repo: 'acme/widgets', name: 'main', ruleChecks: ['build'], classicChecks: null }],
    mintStatus: 201,
    mergeRefusal: null,
    deletedBranches: [],
  });

  const result = await ctx.runMergeJob({
    pullRequest: { repo: 'acme/widgets', number: 412 },
    heads: ['9f2c1ab'],
    checks: [],
  });

  expect(result).toStrictEqual({
    outcome: 'stalled',
    value: { pending: ['build'] },
    touched: ['github:pull_request:7001'],
  });
});

test('it answers blocked for a repo the App is not installed on', async () => {
  const ctx = setupTest();

  ctx.startGithub({
    installations: {},
    pullRequests: [],
    checkRuns: [],
    statuses: [],
    branches: [],
    mintStatus: 201,
    mergeRefusal: null,
    deletedBranches: [],
  });

  const result = await ctx.runMergeJob({
    pullRequest: { repo: 'acme/widgets', number: 412 },
    heads: ['9f2c1ab'],
    checks: [],
  });

  expect(result).toStrictEqual({
    outcome: 'blocked',
    value: { reason: 'the GitHub App is not installed on the repo acme/widgets' },
  });
});

test('it keeps the App key out of the result and stderr of a merge', async () => {
  const stderr = spyOn(process.stderr, 'write').mockImplementation(() => true);

  onTestFinished(() => {
    stderr.mockRestore();
  });

  const ctx = setupTest();

  ctx.startGithub({
    installations: { 'acme/widgets': 55 },
    pullRequests: [
      {
        repo: 'acme/widgets',
        number: 412,
        id: 7001,
        title: 'Add the widget polish',
        state: 'open',
        head: '9f2c1ab',
        branch: 'polish',
        base: 'main',
        labels: [],
        mergeable: true,
        mergeCommit: null,
      },
    ],
    checkRuns: [],
    statuses: [],
    branches: [{ repo: 'acme/widgets', name: 'main', ruleChecks: [], classicChecks: null }],
    mintStatus: 201,
    mergeRefusal: null,
    deletedBranches: [],
  });

  const result = await ctx.runMergeJob({
    pullRequest: { repo: 'acme/widgets', number: 412 },
    heads: ['9f2c1ab'],
    checks: [],
  });

  const seen = JSON.stringify({ result, stderr: stderr.mock.calls });

  expect({ outcome: result.outcome, holdsKey: seen.includes(ctx.keyLine) }).toStrictEqual({
    outcome: 'merged',
    holdsKey: false,
  });
});

test('it keeps the App key out of the error and stderr of a merge whose token mint fails', async () => {
  const stderr = spyOn(process.stderr, 'write').mockImplementation(() => true);

  onTestFinished(() => {
    stderr.mockRestore();
  });

  const ctx = setupTest();

  ctx.startGithub({
    installations: { 'acme/widgets': 55 },
    pullRequests: [],
    checkRuns: [],
    statuses: [],
    branches: [],
    mintStatus: 500,
    mergeRefusal: null,
    deletedBranches: [],
  });

  const settled = await Promise.allSettled([
    ctx.runMergeJob({
      pullRequest: { repo: 'acme/widgets', number: 412 },
      heads: ['9f2c1ab'],
      checks: [],
    }),
  ]);

  const [failure] = settled;

  invariant(failure?.status === 'rejected', 'the merge job resolved');
  invariant(Error.isError(failure.reason), 'the merge job threw a non-error');

  const seen = JSON.stringify({ stack: failure.reason.stack, stderr: stderr.mock.calls });

  expect({ message: failure.reason.message, holdsKey: seen.includes(ctx.keyLine) }).toStrictEqual({
    message: 'GitHub answered 500 to POST /app/installations/55/access_tokens',
    holdsKey: false,
  });
});

test("it answers refused with GitHub's message when GitHub forbids the App the merge", async () => {
  const ctx = setupTest();

  ctx.startGithub({
    installations: { 'acme/widgets': 55 },
    pullRequests: [ctx.toOpenPullRequest('9f2c1ab')],
    checkRuns: [],
    statuses: [],
    branches: [{ repo: 'acme/widgets', name: 'main', ruleChecks: [], classicChecks: null }],
    mintStatus: 201,
    mergeRefusal: { status: 403, message: 'Resource not accessible by integration' },
    deletedBranches: [],
  });

  const result = await ctx.runMergeJob({
    pullRequest: { repo: 'acme/widgets', number: 412 },
    heads: ['9f2c1ab'],
    checks: [],
  });

  expect(result).toStrictEqual({
    outcome: 'refused',
    value: { reason: 'Resource not accessible by integration' },
    touched: ['github:pull_request:7001'],
  });
});

test('it answers stale at a moved head without reading the checks there', async () => {
  const ctx = setupTest();

  const fake = ctx.startGithub({
    installations: { 'acme/widgets': 55 },
    pullRequests: [ctx.toOpenPullRequest('1e0d3f4')],
    checkRuns: [],
    statuses: [],
    branches: [{ repo: 'acme/widgets', name: 'main', ruleChecks: [], classicChecks: null }],
    mintStatus: 201,
    mergeRefusal: null,
    deletedBranches: [],
  });

  mockNetwork.use(
    http.get('https://api.github.com/repos/:owner/:name/commits/:head/check-runs', () =>
      HttpResponse.json({ message: 'Server Error' }, { status: 500 }),
    ),
  );

  const result = await ctx.runMergeJob({
    pullRequest: { repo: 'acme/widgets', number: 412 },
    heads: ['9f2c1ab'],
    checks: [],
  });

  expect({
    result,
    checkReads: fake.requests.filter((line) => line.includes('/commits/')),
  }).toStrictEqual({
    result: { outcome: 'stale', value: { head: '1e0d3f4' }, touched: ['github:pull_request:7001'] },
    checkReads: [],
  });
});

test("it answers repair when one App's run of a required check is red and another App's newer run is green", async () => {
  const ctx = setupTest();

  ctx.startGithub({
    installations: { 'acme/widgets': 55 },
    pullRequests: [ctx.toOpenPullRequest('9f2c1ab')],
    checkRuns: [
      {
        repo: 'acme/widgets',
        head: '9f2c1ab',
        id: 4,
        appID: 15_368,
        name: 'build',
        status: 'completed',
        conclusion: 'failure',
      },
      {
        repo: 'acme/widgets',
        head: '9f2c1ab',
        id: 8,
        appID: 90_210,
        name: 'build',
        status: 'completed',
        conclusion: 'success',
      },
    ],
    statuses: [],
    branches: [{ repo: 'acme/widgets', name: 'main', ruleChecks: ['build'], classicChecks: null }],
    mintStatus: 201,
    mergeRefusal: null,
    deletedBranches: [],
  });

  const result = await ctx.runMergeJob({
    pullRequest: { repo: 'acme/widgets', number: 412 },
    heads: ['9f2c1ab'],
    checks: [],
  });

  expect(result).toStrictEqual({
    outcome: 'repair',
    value: { cause: 'checks-red', failed: ['build'] },
    touched: ['github:pull_request:7001'],
  });
});

test('it throws and sends no merge when the head has more check runs than it reads', async () => {
  const ctx = setupTest();

  const fake = ctx.startGithub({
    installations: { 'acme/widgets': 55 },
    pullRequests: [ctx.toOpenPullRequest('9f2c1ab')],
    checkRuns: [],
    statuses: [],
    branches: [{ repo: 'acme/widgets', name: 'main', ruleChecks: [], classicChecks: null }],
    mintStatus: 201,
    mergeRefusal: null,
    deletedBranches: [],
  });

  mockNetwork.use(
    http.get('https://api.github.com/repos/:owner/:name/commits/:head/check-runs', (info) => {
      const page = Number(new URL(info.request.url).searchParams.get('page'));

      const runs = Array.from({ length: 100 }, (_, index) => ({
        id: page * 100 + index,
        app: { id: 15_368 },
        name: `shard ${page * 100 + index}`,
        status: 'completed',
        conclusion: 'success',
      }));

      return HttpResponse.json({ total_count: 301, check_runs: runs });
    }),
  );

  const settled = await Promise.allSettled([
    ctx.runMergeJob({
      pullRequest: { repo: 'acme/widgets', number: 412 },
      heads: ['9f2c1ab'],
      checks: [],
    }),
  ]);

  const [failure] = settled;

  invariant(failure?.status === 'rejected', 'the merge job resolved');
  invariant(Error.isError(failure.reason), 'the merge job threw a non-error');

  expect({
    message: failure.reason.message,
    merges: fake.requests.filter((line) => line.startsWith('PUT')),
  }).toStrictEqual({
    message:
      'GitHub gave more than 300 check runs for GET /repos/acme/widgets/commits/9f2c1ab/check-runs',
    merges: [],
  });
});

test('it signs the App JWT at the time of the clock it is given', async () => {
  const ctx = setupTest();

  ctx.startGithub({
    installations: {},
    pullRequests: [],
    checkRuns: [],
    statuses: [],
    branches: [],
    mintStatus: 201,
    mergeRefusal: null,
    deletedBranches: [],
  });

  await ctx.runMergeJob({
    pullRequest: { repo: 'acme/widgets', number: 412 },
    heads: ['9f2c1ab'],
    checks: [],
  });

  expect(ctx.readJwtTimes()).toStrictEqual([
    {
      iat: 1_700_000_000 - githubLimits.jwtStartEarlySeconds,
      exp: 1_700_000_000 + githubLimits.jwtLifetimeSeconds,
      iss: '1234',
    },
  ]);
});
