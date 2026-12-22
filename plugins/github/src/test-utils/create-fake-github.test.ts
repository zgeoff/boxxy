import { expect, test } from 'bun:test';
import { generateKeyPairSync } from 'node:crypto';
import { z } from 'zod';
import { createGithubClient } from '../server/github-port/create-github-client.ts';
import { createFakeGithub } from './create-fake-github.ts';
import { mockNetwork } from './mock-network.ts';

function setupTest() {
  const keys = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });

  const fake = createFakeGithub({
    publicKey: keys.publicKey,
    installations: { 'acme/widgets': 55 },
    pullRequests: [],
    checkRuns: [],
    statuses: [],
    branches: [],
    mintStatus: 201,
    mergeRefusal: null,
    deletedBranches: [],
  });

  mockNetwork.use(...fake.handlers);

  return {
    fake,
    readAs: (token: string, path: string) =>
      createGithubClient({ fetch: globalThis.fetch, token }).readJson(path, z.unknown()),
  };
}

test('it refuses an App call whose JWT the public key does not verify, and records the call', async () => {
  const ctx = setupTest();

  const read = await Promise.allSettled([
    ctx.readAs('aaa.bbb.ccc', '/repos/acme/widgets/installation'),
  ]);

  expect({ read, requests: ctx.fake.requests }).toStrictEqual({
    read: [{ status: 'rejected', reason: expect.objectContaining({ status: 401 }) }],
    requests: ['GET /repos/acme/widgets/installation'],
  });
});

test('it refuses a repo call that holds no installation token of the repo', async () => {
  const ctx = setupTest();

  await expect(
    ctx.readAs('ghs_installation_99', '/repos/acme/widgets/pulls/412'),
  ).rejects.toMatchObject({
    status: 401,
  });
});
