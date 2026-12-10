import { expect, onTestFinished, spyOn, test } from 'bun:test';
import { generateKeyPairSync } from 'node:crypto';
import invariant from 'tiny-invariant';
import { createFakeGithub } from '../test-utils/create-fake-github.ts';
import type { FakeGithubState } from '../test-utils/create-fake-github.ts';
import { mockNetwork } from '../test-utils/mock-network.ts';
import { github } from './github.ts';

// An App key made for the test, so no key sits in the repo and the JWT is really signed.
function setupTest() {
  const keys = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });

  const plugin = github({
    app: { id: 1234, privateKey: keys.privateKey },
    repos: ['acme/widgets'],
    fetch: globalThis.fetch,
  });

  const mergeJob = plugin.functions['merge-job'];

  invariant(mergeJob !== undefined, 'the plug-in hosts merge-job');

  // the second line of the key's PEM, which any copy of the key holds
  const [, keyLine] = keys.privateKey.split('\n');

  invariant(keyLine !== undefined, 'the PEM has a body');

  return {
    keyLine,
    plugin,
    startGithub: (state: Omit<FakeGithubState, 'publicKey'>) => {
      const fake = createFakeGithub({ ...state, publicKey: keys.publicKey });

      mockNetwork.use(...fake.handlers);

      return fake;
    },
    runMergeJob: (input: unknown) =>
      mergeJob.run(input, {
        settings: { method: 'squash' },
        signal: new AbortController().signal,
        attemptId: 'at_1',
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

test('it answers stalled when a check the base branch requires has no run at the head', async () => {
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

  expect({ outcome: result.outcome, seen }).toStrictEqual({
    outcome: 'merged',
    seen: expect.not.stringContaining(ctx.keyLine),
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

  expect({
    message: failure.reason.message,
    stack: failure.reason.stack,
    stderr: JSON.stringify(stderr.mock.calls),
  }).toStrictEqual({
    message: 'GitHub answered 500 to POST /app/installations/55/access_tokens',
    stack: expect.not.stringContaining(ctx.keyLine),
    stderr: expect.not.stringContaining(ctx.keyLine),
  });
});
