import { expect, test } from 'bun:test';
import { generateKeyPairSync } from 'node:crypto';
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
    startGithub: (state: Omit<FakeGithubState, 'publicKey'>) => {
      const fake = createFakeGithub({ ...state, publicKey: keys.publicKey });

      mockNetwork.use(...fake.handlers);

      return fake;
    },
  };
}

test('it lists the open pull requests labelled try from the branches of the try, in each installed repo', () => {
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

  expect(ctx.port.listTryWork('try_3')).resolves.toStrictEqual([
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
