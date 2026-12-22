import { expect, test } from 'bun:test';
import { generateKeyPairSync } from 'node:crypto';
import { HttpResponse, http } from 'msw';
import { createFakeGithub } from '../../test-utils/create-fake-github.ts';
import type { FakeGithubState } from '../../test-utils/create-fake-github.ts';
import { mockNetwork } from '../../test-utils/mock-network.ts';
import { createGithubPort } from './create-github-port.ts';

function setupTest() {
  const keys = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });

  const port = createGithubPort({
    app: { id: 1234, privateKey: keys.privateKey },
    repos: ['acme/widgets', 'acme/gadgets'],
    fetch: globalThis.fetch,
    nowMs: () => Date.parse('2026-12-10T09:00:00Z'),
  });

  return {
    port,
    toTryPullRequest: (branch: string) => ({
      repo: 'acme/widgets',
      number: 413,
      id: 7002,
      title: 'Try the polish',
      state: 'open' as const,
      head: '9f2c1ab',
      branch,
      base: 'main',
      labels: ['try'],
      mergeable: true,
      mergeCommit: null,
    }),
    failBranchDeletes: (status: number, message: string) => {
      mockNetwork.use(
        http.delete('https://api.github.com/repos/:owner/:name/git/refs/heads/*', () =>
          HttpResponse.json({ message }, { status }),
        ),
      );
    },
    startGithub: (state: Omit<FakeGithubState, 'publicKey'>) => {
      const fake = createFakeGithub({ ...state, publicKey: keys.publicKey });

      mockNetwork.use(...fake.handlers);

      return fake;
    },
  };
}

test('it lists the open pull requests labelled try from the branches of the try, in each installed repo', async () => {
  const ctx = setupTest();

  ctx.startGithub({
    installations: { 'acme/widgets': 55 },
    pullRequests: [
      {
        repo: 'acme/widgets',
        number: 413,
        id: 7002,
        title: 'Try the polish',
        state: 'open',
        head: '9f2c1ab',
        branch: 'try/try_3/polish',
        base: 'main',
        labels: ['try'],
        mergeable: true,
        mergeCommit: null,
      },
      {
        repo: 'acme/widgets',
        number: 414,
        id: 7003,
        title: 'Polish by hand',
        state: 'open',
        head: '1e0d3f4',
        branch: 'try/try_3/by-hand',
        base: 'main',
        labels: [],
        mergeable: true,
        mergeCommit: null,
      },
      {
        repo: 'acme/widgets',
        number: 415,
        id: 7004,
        title: 'Try another polish',
        state: 'open',
        head: '5a6b7c8',
        branch: 'try/try_30/polish',
        base: 'main',
        labels: ['try'],
        mergeable: true,
        mergeCommit: null,
      },
    ],
    checkRuns: [],
    statuses: [],
    branches: [],
    mintStatus: 201,
    mergeRefusal: null,
    deletedBranches: [],
  });

  await expect(ctx.port.listTryWork('try_3')).resolves.toStrictEqual([
    { ref: { repo: 'acme/widgets', number: 413 }, branch: 'try/try_3/polish' },
  ]);
});

test('it closes the pull request and deletes its branch, and a second close changes nothing', async () => {
  const ctx = setupTest();

  const github: Omit<FakeGithubState, 'publicKey'> = {
    installations: { 'acme/widgets': 55 },
    pullRequests: [
      {
        repo: 'acme/widgets',
        number: 413,
        id: 7002,
        title: 'Try the polish',
        state: 'open',
        head: '9f2c1ab',
        branch: 'try/try_3/polish',
        base: 'main',
        labels: ['try'],
        mergeable: true,
        mergeCommit: null,
      },
    ],
    checkRuns: [],
    statuses: [],
    branches: [],
    mintStatus: 201,
    mergeRefusal: null,
    deletedBranches: [],
  };

  ctx.startGithub(github);

  const work = { ref: { repo: 'acme/widgets', number: 413 }, branch: 'try/try_3/polish' };

  await ctx.port.closeTryWork(work);
  await ctx.port.closeTryWork(work);

  expect({
    state: github.pullRequests[0]?.state,
    deleted: github.deletedBranches,
  }).toStrictEqual({ state: 'closed', deleted: ['acme/widgets:try/try_3/polish'] });
});

test('it lists each branch of the try, with or without a pull request, in each installed repo', async () => {
  const ctx = setupTest();

  ctx.startGithub({
    installations: { 'acme/widgets': 55 },
    pullRequests: [ctx.toTryPullRequest('try/try_3/polish')],
    checkRuns: [],
    statuses: [],
    branches: [
      { repo: 'acme/widgets', name: 'try/try_3/upload', ruleChecks: [], classicChecks: null },
      { repo: 'acme/widgets', name: 'try/try_30/upload', ruleChecks: [], classicChecks: null },
      { repo: 'acme/widgets', name: 'main', ruleChecks: [], classicChecks: null },
    ],
    mintStatus: 201,
    mergeRefusal: null,
    deletedBranches: [],
  });

  await expect(ctx.port.listTryBranches('try_3')).resolves.toStrictEqual([
    { repo: 'acme/widgets', branch: 'try/try_3/upload' },
    { repo: 'acme/widgets', branch: 'try/try_3/polish' },
  ]);
});

test('it lists the branches of the try in each repo when another installed repo has no commits', async () => {
  const ctx = setupTest();

  ctx.startGithub({
    installations: { 'acme/widgets': 55, 'acme/gadgets': 56 },
    pullRequests: [],
    checkRuns: [],
    statuses: [],
    branches: [
      { repo: 'acme/widgets', name: 'try/try_3/upload', ruleChecks: [], classicChecks: null },
    ],
    mintStatus: 201,
    mergeRefusal: null,
    deletedBranches: [],
  });

  mockNetwork.use(
    http.get('https://api.github.com/repos/acme/gadgets/git/matching-refs/heads/*', () =>
      HttpResponse.json({ message: 'Git Repository is empty.' }, { status: 409 }),
    ),
  );

  await expect(ctx.port.listTryBranches('try_3')).resolves.toStrictEqual([
    { repo: 'acme/widgets', branch: 'try/try_3/upload' },
  ]);
});

test('it deletes a branch of the try, and a second delete of it changes nothing', async () => {
  const ctx = setupTest();

  const github: Omit<FakeGithubState, 'publicKey'> = {
    installations: { 'acme/widgets': 55 },
    pullRequests: [],
    checkRuns: [],
    statuses: [],
    branches: [
      { repo: 'acme/widgets', name: 'try/try_3/upload', ruleChecks: [], classicChecks: null },
    ],
    mintStatus: 201,
    mergeRefusal: null,
    deletedBranches: [],
  };

  ctx.startGithub(github);

  const branch = { repo: 'acme/widgets', branch: 'try/try_3/upload' };

  await ctx.port.removeTryBranch(branch);
  await ctx.port.removeTryBranch(branch);

  expect(github.deletedBranches).toStrictEqual(['acme/widgets:try/try_3/upload']);
});

test('it lists no pull request whose head branch lives in a fork', async () => {
  const ctx = setupTest();

  ctx.startGithub({
    installations: { 'acme/widgets': 55 },
    pullRequests: [{ ...ctx.toTryPullRequest('try/try_3/polish'), fork: 'stranger/widgets' }],
    checkRuns: [],
    statuses: [],
    branches: [],
    mintStatus: 201,
    mergeRefusal: null,
    deletedBranches: [],
  });

  await expect(ctx.port.listTryWork('try_3')).resolves.toStrictEqual([]);
});

test('it deletes a branch whose name holds a character a URL reserves', async () => {
  const ctx = setupTest();

  const github: Omit<FakeGithubState, 'publicKey'> = {
    installations: { 'acme/widgets': 55 },
    pullRequests: [ctx.toTryPullRequest('try/try_3/part#two')],
    checkRuns: [],
    statuses: [],
    branches: [],
    mintStatus: 201,
    mergeRefusal: null,
    deletedBranches: [],
  };

  ctx.startGithub(github);

  await ctx.port.closeTryWork({
    ref: { repo: 'acme/widgets', number: 413 },
    branch: 'try/try_3/part#two',
  });

  expect(github.deletedBranches).toStrictEqual(['acme/widgets:try/try_3/part#two']);
});

test('it throws when GitHub refuses the delete of a branch that still exists', async () => {
  const ctx = setupTest();

  ctx.startGithub({
    installations: { 'acme/widgets': 55 },
    pullRequests: [ctx.toTryPullRequest('try/try_3/polish')],
    checkRuns: [],
    statuses: [],
    branches: [],
    mintStatus: 201,
    mergeRefusal: null,
    deletedBranches: [],
  });

  ctx.failBranchDeletes(422, 'Cannot delete this protected branch');

  const work = { ref: { repo: 'acme/widgets', number: 413 }, branch: 'try/try_3/polish' };

  await expect(ctx.port.closeTryWork(work)).rejects.toThrow(
    'GitHub answered 422 to DELETE /repos/acme/widgets/git/refs/heads/try/try_3/polish',
  );
});

test('it still lists the work after its branch delete fails, so a second close can finish it', async () => {
  const ctx = setupTest();

  ctx.startGithub({
    installations: { 'acme/widgets': 55 },
    pullRequests: [ctx.toTryPullRequest('try/try_3/polish')],
    checkRuns: [],
    statuses: [],
    branches: [],
    mintStatus: 201,
    mergeRefusal: null,
    deletedBranches: [],
  });

  ctx.failBranchDeletes(500, 'Server Error');

  const work = { ref: { repo: 'acme/widgets', number: 413 }, branch: 'try/try_3/polish' };

  const settled = await Promise.allSettled([ctx.port.closeTryWork(work)]);

  expect({
    close: settled[0]?.status,
    listed: await ctx.port.listTryWork('try_3'),
  }).toStrictEqual({ close: 'rejected', listed: [work] });
});
